//! A tiny HTTP/1.1 client for the local bot bridge.
//!
//! The bridge is a plain-HTTP server on the same machine, so a full HTTP stack
//! would be a lot of weight for GET/POST/PATCH against 127.0.0.1. Keeping this
//! dependency-free also keeps the installer small.

use std::io::{ErrorKind, Read, Write};
use std::net::{TcpStream, ToSocketAddrs};
use std::time::Duration;

/// Replies larger than this are treated as a broken bridge, not buffered.
const MAX_REPLY: usize = 8 * 1024 * 1024;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Reply {
    pub status: u16,
    pub body: String,
}

struct Target {
    host: String,
    port: u16,
    base: String,
}

impl Target {
    fn parse(url: &str) -> Result<Self, String> {
        let rest = url.trim().strip_prefix("http://").ok_or(
            "Only http:// bridge addresses work. The bot's bridge serves plain HTTP on 127.0.0.1.",
        )?;
        let (authority, base) = match rest.find('/') {
            Some(at) => (&rest[..at], rest[at..].trim_end_matches('/').to_string()),
            None => (rest, String::new()),
        };
        if authority.is_empty() {
            return Err("The bridge address is missing a host.".into());
        }
        if authority.starts_with('[') {
            return Err("IPv6 addresses aren't supported. Use http://127.0.0.1:PORT instead.".into());
        }
        let (host, port) = match authority.rsplit_once(':') {
            Some((host, port)) => (
                host.to_string(),
                port.parse::<u16>()
                    .map_err(|_| format!("'{port}' isn't a valid port."))?,
            ),
            None => (authority.to_string(), 80),
        };
        if host.is_empty() {
            return Err("The bridge address is missing a host.".into());
        }
        Ok(Self { host, port, base })
    }

    fn label(&self) -> String {
        format!("{}:{}", self.host, self.port)
    }

    fn socket(&self) -> Result<std::net::SocketAddr, String> {
        (self.host.as_str(), self.port)
            .to_socket_addrs()
            .map_err(|_| format!("Couldn't resolve the host '{}'.", self.host))?
            .next()
            .ok_or_else(|| format!("Couldn't resolve the host '{}'.", self.host))
    }
}

/// Sends one request. `url` is the bridge root (for example `http://127.0.0.1:7710`),
/// `path` starts with `/`. Network failures come back as `Err`; any HTTP answer,
/// including 4xx and 5xx, comes back as `Ok(Reply)` so the caller can read it.
pub fn request(
    url: &str,
    path: &str,
    method: &str,
    headers: &[(&str, &str)],
    body: Option<&str>,
    timeout: Duration,
) -> Result<Reply, String> {
    if path.contains(['\r', '\n']) || url.contains(['\r', '\n']) {
        return Err("The request contains line breaks.".into());
    }
    let target = Target::parse(url)?;
    let address = target.socket()?;
    let where_to = target.label();

    let mut stream = TcpStream::connect_timeout(&address, timeout)
        .map_err(|e| format!("No bridge answered at {where_to} ({e})."))?;
    stream.set_read_timeout(Some(timeout)).ok();
    stream.set_write_timeout(Some(timeout)).ok();
    let _ = stream.set_nodelay(true);

    let path = if path.starts_with('/') {
        format!("{}{}", target.base, path)
    } else {
        format!("{}/{}", target.base, path)
    };
    let body = body.unwrap_or("");
    let method = method.to_ascii_uppercase();

    let mut head = format!("{method} {path} HTTP/1.1\r\n");
    head.push_str(&format!("Host: {where_to}\r\n"));
    head.push_str("Accept: application/json\r\nConnection: close\r\nCache-Control: no-store\r\n");
    for (name, value) in headers {
        if value.is_empty() {
            continue;
        }
        if name.contains(['\r', '\n', ':']) || value.contains(['\r', '\n']) {
            return Err("A request header contains invalid characters.".into());
        }
        head.push_str(&format!("{name}: {value}\r\n"));
    }
    if !body.is_empty() {
        head.push_str("Content-Type: application/json\r\n");
    }
    if !body.is_empty() || matches!(method.as_str(), "POST" | "PATCH" | "PUT") {
        head.push_str(&format!("Content-Length: {}\r\n", body.len()));
    }
    head.push_str("\r\n");

    stream
        .write_all(head.as_bytes())
        .and_then(|()| stream.write_all(body.as_bytes()))
        .and_then(|()| stream.flush())
        .map_err(|e| format!("Couldn't send the request to {where_to} ({e})."))?;

    let mut buffer: Vec<u8> = Vec::new();
    let mut chunk = [0u8; 8192];
    let mut head: Option<Head> = None;

    loop {
        match stream.read(&mut chunk) {
            // The bridge hung up. Fine when it never said how long the reply is.
            Ok(0) => break,
            Ok(read) => {
                buffer.extend_from_slice(&chunk[..read]);
                if buffer.len() > MAX_REPLY {
                    return Err("The bridge sent a reply that is too large.".into());
                }
                if head.is_none() {
                    head = Head::parse(&buffer)?;
                }
                if let Some(body) = head.as_ref().and_then(|head| head.body(&buffer)) {
                    return Ok(Reply { status: head.map_or(0, |head| head.status), body });
                }
            }
            Err(error) if error.kind() == ErrorKind::WouldBlock || error.kind() == ErrorKind::TimedOut => {
                return Err(match head {
                    None => format!("No answer from {where_to} in time. Is the bot running with its WebBridge plugin?"),
                    Some(_) => format!("The bridge at {where_to} stopped answering halfway through a reply."),
                });
            }
            Err(error) => return Err(format!("The connection to {where_to} dropped ({error}).")),
        }
    }

    match head {
        None => Err(format!("{where_to} closed the connection without answering. Is that the bridge's address?")),
        Some(head) if head.length.is_some() || head.chunked => {
            Err(format!("The bridge at {where_to} stopped answering halfway through a reply."))
        }
        Some(head) => Ok(Reply {
            status: head.status,
            body: String::from_utf8_lossy(&buffer[head.end..]).into_owned(),
        }),
    }
}

/// Everything before the body of a reply.
struct Head {
    status: u16,
    length: Option<usize>,
    chunked: bool,
    /// Where the body starts.
    end: usize,
}

impl Head {
    /// `None` until all of it has arrived.
    fn parse(buffer: &[u8]) -> Result<Option<Self>, String> {
        let Some(at) = find(buffer, b"\r\n\r\n") else {
            return Ok(None);
        };
        let text = String::from_utf8_lossy(&buffer[..at]);
        let mut lines = text.split("\r\n");
        let status = lines
            .next()
            .and_then(|line| line.split_whitespace().nth(1))
            .and_then(|code| code.parse::<u16>().ok())
            .filter(|code| (100..600).contains(code))
            .ok_or("The bridge sent an answer this hub doesn't understand.")?;

        let mut head = Self { status, length: None, chunked: false, end: at + 4 };
        for (name, value) in lines.filter_map(|line| line.split_once(':')) {
            if name.eq_ignore_ascii_case("content-length") {
                head.length = value.trim().parse().ok();
            } else if name.eq_ignore_ascii_case("transfer-encoding") {
                head.chunked = value.to_ascii_lowercase().contains("chunked");
            }
        }
        Ok(Some(head))
    }

    /// The body, once all of it is there. `None` too when only the end of the
    /// connection can tell.
    fn body(&self, buffer: &[u8]) -> Option<String> {
        let raw = &buffer[self.end..];
        let body = if self.chunked {
            decode_chunked(raw).ok()?
        } else {
            raw.get(..self.length?)?.to_vec()
        };
        Some(String::from_utf8_lossy(&body).into_owned())
    }
}

fn find(haystack: &[u8], needle: &[u8]) -> Option<usize> {
    if needle.is_empty() || haystack.len() < needle.len() {
        return None;
    }
    haystack.windows(needle.len()).position(|window| window == needle)
}

/// Decodes a chunked body. `Err` means it isn't complete yet.
fn decode_chunked(data: &[u8]) -> Result<Vec<u8>, String> {
    let mut out = Vec::new();
    let mut at = 0usize;
    loop {
        let line_end = find(&data[at..], b"\r\n").ok_or("incomplete chunked reply")? + at;
        let line = String::from_utf8_lossy(&data[at..line_end]);
        let size_text = line.split(';').next().unwrap_or("").trim();
        let size = usize::from_str_radix(size_text, 16).map_err(|_| "bad chunk size")?;
        at = line_end + 2;
        if size == 0 {
            return Ok(out);
        }
        if data.len() < at + size + 2 {
            return Err("incomplete chunked reply".into());
        }
        out.extend_from_slice(&data[at..at + size]);
        at += size + 2;
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::net::TcpListener;
    use std::thread;

    /// One-shot HTTP server. The handler gets the request text and returns the raw reply.
    fn serve(reply: fn(&str) -> Vec<u8>) -> String {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let port = listener.local_addr().unwrap().port();
        thread::spawn(move || {
            let (mut socket, _) = listener.accept().unwrap();
            socket.set_read_timeout(Some(Duration::from_secs(2))).ok();
            let mut seen = Vec::new();
            let mut chunk = [0u8; 4096];
            loop {
                let read = socket.read(&mut chunk).unwrap_or(0);
                if read == 0 {
                    break;
                }
                seen.extend_from_slice(&chunk[..read]);
                if let Some(end) = find(&seen, b"\r\n\r\n") {
                    // The headers can arrive before the body: wait for the whole
                    // Content-Length too, or the handler sees half a request.
                    let head = String::from_utf8_lossy(&seen[..end]).to_lowercase();
                    let length = head
                        .lines()
                        .find_map(|line| line.strip_prefix("content-length:"))
                        .and_then(|value| value.trim().parse::<usize>().ok())
                        .unwrap_or(0);
                    if seen.len() >= end + 4 + length {
                        break;
                    }
                }
            }
            let text = String::from_utf8_lossy(&seen).to_string();
            let _ = socket.write_all(&reply(&text));
        });
        format!("http://127.0.0.1:{port}")
    }

    #[test]
    fn sends_headers_and_reads_a_json_reply() {
        let url = serve(|request| {
            assert!(request.starts_with("GET /status?x=1 HTTP/1.1\r\n"), "{request}");
            assert!(request.contains("\r\nAuthorization: Bearer s3cret\r\n"), "{request}");
            assert!(request.contains("\r\nX-Oasis-Instance-Id: oasis-1\r\n"), "{request}");
            let body = r#"{"ok":true,"name":"Kervan"}"#;
            format!("HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\n\r\n{}", body.len(), body).into_bytes()
        });
        let reply = request(
            &url,
            "/status?x=1",
            "GET",
            &[("Authorization", "Bearer s3cret"), ("X-Oasis-Instance-Id", "oasis-1")],
            None,
            Duration::from_secs(3),
        )
        .unwrap();
        assert_eq!(reply.status, 200);
        assert_eq!(reply.body, r#"{"ok":true,"name":"Kervan"}"#);
    }

    #[test]
    fn sends_a_body_with_the_method_and_content_type() {
        let url = serve(|request| {
            assert!(request.starts_with("PATCH /config HTTP/1.1\r\n"), "{request}");
            assert!(request.contains("\r\nContent-Type: application/json\r\n"), "{request}");
            assert!(request.contains(r#"{"general":{"startBot":true}}"#), "{request}");
            b"HTTP/1.1 200 OK\r\nContent-Length: 11\r\n\r\n{\"ok\":true}".to_vec()
        });
        let reply = request(&url, "/config", "PATCH", &[], Some(r#"{"general":{"startBot":true}}"#), Duration::from_secs(3)).unwrap();
        assert_eq!(reply.status, 200);
        assert_eq!(reply.body, r#"{"ok":true}"#);
    }

    #[test]
    fn an_error_status_is_an_answer_not_a_failure() {
        let url = serve(|_| b"HTTP/1.1 401 Unauthorized\r\nContent-Length: 24\r\n\r\n{\"error\":\"unauthorized\"}".to_vec());
        let reply = request(&url, "/status", "GET", &[], None, Duration::from_secs(3)).unwrap();
        assert_eq!(reply.status, 401);
        assert!(reply.body.contains("unauthorized"));
    }

    #[test]
    fn a_reply_ends_where_it_says_even_if_the_connection_stays_open() {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let port = listener.local_addr().unwrap().port();
        let (done, wait) = std::sync::mpsc::channel::<()>();
        thread::spawn(move || {
            let (mut socket, _) = listener.accept().unwrap();
            let mut seen = [0u8; 1024];
            let _ = socket.read(&mut seen);
            let _ = socket.write_all(b"HTTP/1.1 200 OK\r\nContent-Length: 11\r\n\r\n{\"ok\":true}");
            // Keeps the socket until the test is over.
            let _ = wait.recv();
        });
        let started = std::time::Instant::now();
        let reply = request(&format!("http://127.0.0.1:{port}"), "/status", "GET", &[], None, Duration::from_secs(5)).unwrap();
        assert_eq!(reply.body, r#"{"ok":true}"#);
        assert!(started.elapsed() < Duration::from_secs(2));
        drop(done);
    }

    #[test]
    fn a_reply_that_is_cut_short_is_an_error() {
        let url = serve(|_| b"HTTP/1.1 200 OK\r\nContent-Length: 50\r\n\r\n{\"ok\":".to_vec());
        let error = request(&url, "/data", "GET", &[], None, Duration::from_secs(3)).unwrap_err();
        assert!(error.contains("halfway"), "{error}");
    }

    #[test]
    fn decodes_chunked_replies() {
        let url = serve(|_| {
            b"HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\n\r\n7\r\n{\"ok\":t\r\n4\r\nrue}\r\n0\r\n\r\n".to_vec()
        });
        let reply = request(&url, "/data", "GET", &[], None, Duration::from_secs(3)).unwrap();
        assert_eq!(reply.body, r#"{"ok":true}"#);
    }

    #[test]
    fn a_closed_port_is_reported_with_the_address() {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let port = listener.local_addr().unwrap().port();
        drop(listener);
        let error = request(&format!("http://127.0.0.1:{port}"), "/status", "GET", &[], None, Duration::from_millis(500)).unwrap_err();
        assert!(error.contains(&port.to_string()), "{error}");
    }

    #[test]
    fn a_non_http_address_is_refused() {
        assert!(request("https://127.0.0.1:7710", "/status", "GET", &[], None, Duration::from_secs(1)).is_err());
        assert!(request("127.0.0.1:7710", "/status", "GET", &[], None, Duration::from_secs(1)).is_err());
    }

    #[test]
    fn paths_are_kept_under_the_bridge_root() {
        let url = serve(|request| {
            assert!(request.starts_with("POST /bot/commands/start HTTP/1.1\r\n"), "{request}");
            b"HTTP/1.1 200 OK\r\nContent-Length: 11\r\n\r\n{\"ok\":true}".to_vec()
        });
        let reply = request(&format!("{url}/bot"), "/commands/start", "POST", &[], None, Duration::from_secs(3)).unwrap();
        assert_eq!(reply.status, 200);
    }
}
