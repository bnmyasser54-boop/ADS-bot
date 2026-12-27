mod audio;
mod game_window;
mod island;
mod net;
mod plugins;

use serde::Serialize;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::time::Duration;
use tauri::{AppHandle, Manager, Runtime};

/// Brings the main window back, whether it is minimized or hidden in the tray.
pub(crate) fn show_main_window<R: Runtime>(app: &AppHandle<R>) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}

#[derive(Serialize)]
struct BridgeReply {
    status: u16,
    body: String,
}

fn parse_timeout(timeout_ms: Option<u64>) -> Duration {
    Duration::from_millis(timeout_ms.unwrap_or(5_000).clamp(250, 900_000))
}

/// One request to a local bot bridge. Runs on a blocking thread so a slow bot
/// never freezes the window. Any HTTP answer (even 401) comes back as data so
/// the hub can explain what the bridge said; only network trouble is an error.
#[tauri::command]
async fn bridge_request(
    url: String,
    instance_id: Option<String>,
    token: Option<String>,
    method: String,
    path: String,
    body: Option<String>,
    timeout_ms: Option<u64>,
) -> Result<BridgeReply, String> {
    let timeout = parse_timeout(timeout_ms);
    let instance_id = instance_id.unwrap_or_default();
    let token = token.unwrap_or_default();

    let reply = tauri::async_runtime::spawn_blocking(move || {
        let mut owned: Vec<(&str, String)> = Vec::new();
        if !token.is_empty() {
            owned.push(("Authorization", format!("Bearer {token}")));
        }
        if !instance_id.is_empty() {
            owned.push(("X-Oasis-Instance-Id", instance_id));
        }
        let headers: Vec<(&str, &str)> = owned.iter().map(|(name, value)| (*name, value.as_str())).collect();
        net::request(&url, &path, &method, &headers, body.as_deref(), timeout)
    })
    .await
    .map_err(|error| format!("The bridge request stopped unexpectedly ({error})."))??;

    Ok(BridgeReply {
        status: reply.status,
        body: reply.body,
    })
}

/// Is something already accepting connections on this loopback port?
fn port_in_use(port: u16) -> bool {
    let address = std::net::SocketAddr::from(([127, 0, 0, 1], port));
    std::net::TcpStream::connect_timeout(&address, Duration::from_millis(250)).is_ok()
}

/// Opens the bot's program with this account's bridge settings. The WebBridge
/// plugin reads these environment variables, so every bot gets its own port,
/// instance id and token without editing any file.
#[tauri::command]
fn launch_bot(
    exe_path: String,
    args: Vec<String>,
    working_dir: Option<String>,
    instance_id: String,
    token: String,
    port: u16,
    bind: Option<String>,
) -> Result<u32, String> {
    let exe = Path::new(&exe_path);
    if !exe.is_file() {
        return Err(format!("The bot program wasn't found: {exe_path}"));
    }
    if instance_id.trim().is_empty() || token.trim().is_empty() {
        return Err("This account doesn't have bridge credentials yet. Open its settings first.".into());
    }
    if port == 0 {
        return Err("The bridge address has no port.".into());
    }
    if port_in_use(port) {
        return Err(format!(
            "A bridge is already listening on port {port}. The bot may already be open, or another program is using that port."
        ));
    }

    let mut command = Command::new(exe);
    command
        .args(&args)
        .env("OASIS_BRIDGE_INSTANCE_ID", instance_id.trim())
        .env("OASIS_BRIDGE_TOKEN", token.trim())
        .env("OASIS_BRIDGE_PORT", port.to_string());

    if let Some(bind) = bind.filter(|value| !value.trim().is_empty()) {
        command.env("OASIS_BRIDGE_BIND", bind.trim());
    }

    let directory: Option<PathBuf> = working_dir
        .filter(|value| !value.trim().is_empty())
        .map(PathBuf::from)
        .or_else(|| exe.parent().map(Path::to_path_buf));
    if let Some(directory) = directory.filter(|path| path.is_dir()) {
        command.current_dir(directory);
    }

    // Let the bot outlive the hub and keep its own (hidden) console away from the hub's.
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const DETACHED_PROCESS: u32 = 0x0000_0008;
        const CREATE_NEW_PROCESS_GROUP: u32 = 0x0000_0200;
        command.creation_flags(DETACHED_PROCESS | CREATE_NEW_PROCESS_GROUP);
    }

    const ELEVATION_REQUIRED: i32 = 740;
    let child = command.spawn().map_err(|error| match error.raw_os_error() {
        Some(ELEVATION_REQUIRED) => {
            "Windows only opens this bot as administrator, and this hub isn't running as one. Closing the hub only \
             hides it, so quit it from its icon next to the clock first. Then open it as administrator."
                .to_string()
        }
        _ => format!("Couldn't open the bot: {error}"),
    })?;
    Ok(child.id())
}

/// Plays a Hub alert through Windows audio, independently of WebView2.
#[tauri::command]
fn play_hub_sound(
    audio_data: String,
    file_name: String,
    mime_type: String,
    volume: u32,
    playback_id: String,
) -> Result<(), String> {
    audio::play(audio_data, file_name, mime_type, volume, playback_id)
}

#[tauri::command]
fn stop_hub_sound(playback_id: String) -> Result<(), String> {
    audio::stop(&playback_id);
    Ok(())
}

#[tauri::command]
fn set_hub_sound_volume(playback_id: String, volume: u32) -> Result<(), String> {
    audio::set_volume(&playback_id, volume)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app = tauri::Builder::default()
        // A second launch focuses the window that is already open.
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            show_main_window(app)
        }))
        .plugin(plugins::system_tray::init())
        .invoke_handler(tauri::generate_handler![
            bridge_request,
            launch_bot,
            play_hub_sound,
            stop_hub_sound,
            set_hub_sound_volume,
            game_window::game_window_supported,
            game_window::game_window_diagnostics,
            game_window::embed_game_window,
            game_window::move_game_window,
            game_window::hide_game_window,
            game_window::restore_game_window,
            game_window::focus_game_window,
            island::set_island_window,
            island::move_island_window,
            island::resize_island_window,
            island::hub_window_rect
        ])
        .build(tauri::generate_context!())
        .expect("error while building OasisBot Hub");
    app.run(|_, event| {
        if matches!(event, tauri::RunEvent::ExitRequested { .. } | tauri::RunEvent::Exit) {
            // A child window belongs to the hub's window; put the game back
            // before Windows destroys that window during shutdown.
            game_window::restore_all();
        }
    });
}
