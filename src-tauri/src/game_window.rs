use tauri::{AppHandle, Manager};

/// The game is a native Windows window. Keeping all of the Win32 code here
/// leaves the web UI independent of it, and the browser build has a small stub.
#[cfg(windows)]
mod imp {
    #![allow(non_snake_case)]

    use std::collections::HashMap;
    use std::fmt::Write as _;
    use std::sync::{Mutex, MutexGuard, OnceLock};

    type Hwnd = isize;
    type WindowEnumCallback = unsafe extern "system" fn(Hwnd, isize) -> i32;

    #[repr(C)]
    #[derive(Clone, Copy, Default)]
    struct Rect {
        left: i32,
        top: i32,
        right: i32,
        bottom: i32,
    }

    #[repr(C)]
    #[derive(Clone, Copy, Default)]
    struct Point {
        x: i32,
        y: i32,
    }

    const GWL_STYLE: i32 = -16;
    const GWL_EXSTYLE: i32 = -20;

    const WS_POPUP: u32 = 0x8000_0000;
    const WS_CHILD: u32 = 0x4000_0000;
    const WS_CAPTION: u32 = 0x00c0_0000;
    const WS_THICKFRAME: u32 = 0x0004_0000;
    const WS_SYSMENU: u32 = 0x0008_0000;
    const WS_MINIMIZEBOX: u32 = 0x0002_0000;
    const WS_MAXIMIZEBOX: u32 = 0x0001_0000;
    const WS_VISIBLE: u32 = 0x1000_0000;
    const WS_CLIPSIBLINGS: u32 = 0x0400_0000;
    const WS_CLIPCHILDREN: u32 = 0x0200_0000;

    const WS_EX_TOPMOST: u32 = 0x0000_0008;
    const WS_EX_TOOLWINDOW: u32 = 0x0000_0080;
    const WS_EX_APPWINDOW: u32 = 0x0004_0000;
    const WS_EX_NOACTIVATE: u32 = 0x0800_0000;
    const WS_EX_LAYERED: u32 = 0x0008_0000;
    const WS_EX_NOREDIRECTIONBITMAP: u32 = 0x0020_0000;

    const WM_MOVE: u32 = 0x0003;
    const WM_SIZE: u32 = 0x0005;
    const SIZE_RESTORED: usize = 0;

    const GW_OWNER: u32 = 4;
    const GW_HWNDNEXT: u32 = 2;
    const GW_CHILD: u32 = 5;
    const GA_ROOT: u32 = 2;

    const SW_HIDE: i32 = 0;
    const SW_SHOWNOACTIVATE: i32 = 4;
    const SW_SHOW: i32 = 5;
    const SWP_NOSIZE: u32 = 0x0001;
    const SWP_NOMOVE: u32 = 0x0002;
    const SWP_NOZORDER: u32 = 0x0004;
    const SWP_NOACTIVATE: u32 = 0x0010;
    const SWP_FRAMECHANGED: u32 = 0x0020;
    const HWND_TOP: Hwnd = 0;
    const HWND_TOPMOST: Hwnd = -1;
    const HWND_NOTOPMOST: Hwnd = -2;

    extern "system" {
        fn GetWindowLongPtrW(window: Hwnd, index: i32) -> isize;
        fn SetWindowLongPtrW(window: Hwnd, index: i32, value: isize) -> isize;
        fn GetParent(window: Hwnd) -> Hwnd;
        fn SetParent(window: Hwnd, parent: Hwnd) -> Hwnd;
        fn GetAncestor(window: Hwnd, flags: u32) -> Hwnd;
        fn WindowFromPoint(point: Point) -> Hwnd;
        fn IsWindow(window: Hwnd) -> i32;
        fn IsWindowVisible(window: Hwnd) -> i32;
        fn GetWindowThreadProcessId(window: Hwnd, process_id: *mut u32) -> u32;
        fn GetWindowRect(window: Hwnd, rect: *mut Rect) -> i32;
        fn SetWindowPos(
            window: Hwnd,
            after: Hwnd,
            x: i32,
            y: i32,
            width: i32,
            height: i32,
            flags: u32,
        ) -> i32;
        fn ShowWindow(window: Hwnd, command: i32) -> i32;
        fn SetForegroundWindow(window: Hwnd) -> i32;
        fn SetFocus(window: Hwnd) -> Hwnd;
        fn GetFocus() -> Hwnd;
        fn GetClassNameW(window: Hwnd, class_name: *mut u16, max_count: i32) -> i32;
        fn GetWindow(window: Hwnd, command: u32) -> Hwnd;
        fn EnumWindows(callback: WindowEnumCallback, data: isize) -> i32;
        fn EnumChildWindows(
            parent: Hwnd,
            callback: WindowEnumCallback,
            data: isize,
        ) -> i32;
        fn GetCurrentThreadId() -> u32;
        fn GetDpiForWindow(window: Hwnd) -> u32;
        fn GetClientRect(window: Hwnd, rect: *mut Rect) -> i32;
        fn ClientToScreen(window: Hwnd, point: *mut Point) -> i32;
        fn ScreenToClient(window: Hwnd, point: *mut Point) -> i32;
        fn PostMessageW(window: Hwnd, message: u32, wparam: usize, lparam: isize) -> i32;
        fn IsIconic(window: Hwnd) -> i32;
        fn IsZoomed(window: Hwnd) -> i32;
    }

    #[derive(Clone, Copy)]
    struct Original {
        parent: Hwnd,
        style: u32,
        exstyle: u32,
        rect: Rect,
        visible: bool,
    }

    #[derive(Clone, Copy)]
    struct Embedded {
        host: Hwnd,
        process_id: u32,
        original: Original,
    }

    static WINDOWS: OnceLock<Mutex<HashMap<Hwnd, Embedded>>> = OnceLock::new();

    fn windows() -> &'static Mutex<HashMap<Hwnd, Embedded>> {
        WINDOWS.get_or_init(|| Mutex::new(HashMap::new()))
    }

    fn lock() -> MutexGuard<'static, HashMap<Hwnd, Embedded>> {
        windows().lock().unwrap_or_else(|error| error.into_inner())
    }

    fn failure(what: &str) -> String {
        format!("{what}: {}", std::io::Error::last_os_error())
    }

    fn class_name(window: Hwnd) -> String {
        let mut buffer = [0u16; 256];
        let length = unsafe { GetClassNameW(window, buffer.as_mut_ptr(), buffer.len() as i32) };
        if length <= 0 {
            "<unknown>".to_string()
        } else {
            String::from_utf16_lossy(&buffer[..length as usize])
        }
    }

    fn rect_text(rect: Rect) -> String {
        format!(
            "({},{})..({},{})",
            rect.left, rect.top, rect.right, rect.bottom
        )
    }

    fn window_rect(window: Hwnd) -> String {
        let mut rect = Rect::default();
        if unsafe { GetWindowRect(window, &mut rect) } == 0 {
            "unavailable".to_string()
        } else {
            rect_text(rect)
        }
    }

    fn client_rect(window: Hwnd) -> String {
        let mut rect = Rect::default();
        if unsafe { GetClientRect(window, &mut rect) } == 0 {
            "unavailable".to_string()
        } else {
            rect_text(rect)
        }
    }

    #[derive(Clone, Copy, PartialEq)]
    struct Geometry {
        position: (i32, i32),
        size: (i32, i32),
    }

    fn geometry(client: Hwnd, host: Hwnd) -> Option<Geometry> {
        let mut client_bounds = Rect::default();
        if unsafe { GetClientRect(client, &mut client_bounds) } == 0 {
            return None;
        }
        let mut point = Point::default();
        unsafe {
            if ClientToScreen(client, &mut point) == 0 || ScreenToClient(host, &mut point) == 0 {
                return None;
            }
        }
        Some(Geometry {
            position: (point.x, point.y),
            size: (
                client_bounds.right - client_bounds.left,
                client_bounds.bottom - client_bounds.top,
            ),
        })
    }

    /// LPARAM uses two signed 16-bit words, low word first. This is the
    /// representation used by both WM_MOVE and WM_SIZE.
    fn word_pair(low: i32, high: i32) -> isize {
        ((((high as u16) as usize) << 16) | ((low as u16) as usize)) as isize
    }

    /// A custom Silkroad window procedure can handle WM_WINDOWPOSCHANGED
    /// without calling DefWindowProc, which suppresses WM_MOVE and WM_SIZE.
    /// Post the notifications instead of sending them: a busy game thread must
    /// not freeze Hub resizing. These messages describe the real client
    /// geometry; they do not attempt to change Silkroad's internal resolution.
    fn notify_geometry(client: Hwnd, geometry: Geometry) {
        let (x, y) = geometry.position;
        let (width, height) = geometry.size;
        unsafe {
            PostMessageW(client, WM_MOVE, 0, word_pair(x, y));
            if width > 0 && height > 0 && width <= u16::MAX as i32 && height <= u16::MAX as i32 {
                PostMessageW(client, WM_SIZE, SIZE_RESTORED, word_pair(width, height));
            }
        }
    }

    fn owner(window: Hwnd) -> Hwnd {
        unsafe { GetWindow(window, GW_OWNER) }
    }

    fn describe_window(window: Hwnd) -> String {
        let style = unsafe { GetWindowLongPtrW(window, GWL_STYLE) } as u32;
        let exstyle = unsafe { GetWindowLongPtrW(window, GWL_EXSTYLE) } as u32;
        let mut process_id = 0;
        let thread_id = unsafe { GetWindowThreadProcessId(window, &mut process_id) };
        let mode = if unsafe { IsIconic(window) } != 0 {
            "minimized"
        } else if unsafe { IsZoomed(window) } != 0 {
            "maximized"
        } else if style & WS_POPUP != 0 {
            "popup"
        } else if style & WS_CHILD != 0 {
            "child"
        } else {
            "top-level/other"
        };
        format!(
            "hwnd=0x{:x} class={} parent=0x{:x} owner=0x{:x} pid={} thread={} mode={} rect={} client={} dpi={} visible={} style-visible={} style=0x{:08x} exstyle=0x{:08x}",
            window as usize,
            class_name(window),
            unsafe { GetParent(window) } as usize,
            owner(window) as usize,
            process_id,
            thread_id,
            mode,
            window_rect(window),
            client_rect(window),
            unsafe { GetDpiForWindow(window) },
            unsafe { IsWindowVisible(window) } != 0,
            style & WS_VISIBLE != 0,
            style,
            exstyle,
        )
    }

    /// GetWindow walks direct children in their actual top-to-bottom z-order.
    /// The cap also protects diagnostics from a malformed window hierarchy.
    fn child_z_order(host: Hwnd) -> Vec<Hwnd> {
        let mut result = Vec::new();
        let mut current = unsafe { GetWindow(host, GW_CHILD) };
        while current != 0 && result.len() < 64 {
            result.push(current);
            current = unsafe { GetWindow(current, GW_HWNDNEXT) };
        }
        result
    }

    fn set_required_style(window: Hwnd, style: u32, required: u32, what: &str) -> Result<(), String> {
        unsafe {
            SetWindowLongPtrW(window, GWL_STYLE, style as isize);
            if SetWindowPos(
                window,
                0,
                0,
                0,
                0,
                0,
                SWP_NOMOVE | SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE | SWP_FRAMECHANGED,
            ) == 0
            {
                return Err(failure(what));
            }
        }
        let actual = unsafe { GetWindowLongPtrW(window, GWL_STYLE) } as u32;
        if actual & required != required {
            return Err(format!("{what} (actual style=0x{actual:08x})"));
        }
        Ok(())
    }

    /// wry creates WRY_WEBVIEW without WS_CLIPSIBLINGS. Without it, a
    /// full-window WebView2 paint can cover a native child even when the child
    /// is first in the Win32 z-order. The Hub host also needs WS_CLIPCHILDREN so
    /// its own erase/paint cannot cover either child. These calls deliberately
    /// preserve position, size, and z-order.
    fn ensure_clip_styles(host: Hwnd) -> Result<(), String> {
        let host_style = unsafe { GetWindowLongPtrW(host, GWL_STYLE) } as u32;
        if host_style & WS_CLIPCHILDREN == 0 {
            set_required_style(
                host,
                host_style | WS_CLIPCHILDREN,
                WS_CLIPCHILDREN,
                "Couldn't enable clipping for the Hub's children",
            )?;
        }
        for child in child_z_order(host) {
            if class_name(child) == "WRY_WEBVIEW" {
                let style = unsafe { GetWindowLongPtrW(child, GWL_STYLE) } as u32;
                if style & WS_CLIPSIBLINGS == 0 {
                    set_required_style(
                        child,
                        style | WS_CLIPSIBLINGS,
                        WS_CLIPSIBLINGS,
                        "Couldn't enable WebView2 sibling clipping",
                    )?;
                }
            }
        }
        Ok(())
    }

    struct ProcessWindowSearch {
        process_id: u32,
        windows: Vec<Hwnd>,
    }

    unsafe extern "system" fn collect_process_window(window: Hwnd, data: isize) -> i32 {
        let search = unsafe { &mut *(data as *mut ProcessWindowSearch) };
        let mut process_id = 0;
        unsafe { GetWindowThreadProcessId(window, &mut process_id) };
        if process_id == search.process_id {
            search.windows.push(window);
        }
        1
    }

    unsafe extern "system" fn collect_top_level_window(window: Hwnd, data: isize) -> i32 {
        unsafe {
            collect_process_window(window, data);
            // EnumChildWindows includes descendants, which is important when
            // Silkroad renders into a child rather than its main HWND.
            EnumChildWindows(window, collect_process_window, data);
        }
        1
    }

    pub fn diagnostics(host: Hwnd, client: Hwnd, scale: f64) -> Result<String, String> {
        if unsafe { IsWindow(host) } == 0 || unsafe { IsWindow(client) } == 0 {
            return Err("The hub or game window isn't open anymore.".into());
        }
        let mut output = String::new();
        let _ = writeln!(output, "calling thread: {}", unsafe { GetCurrentThreadId() });
        let _ = writeln!(output, "hub scale factor: {scale}");
        let _ = writeln!(output, "host: {}", describe_window(host));
        let _ = writeln!(output, "game: {}", describe_window(client));
        let order = child_z_order(host);
        let _ = writeln!(output, "host children (top first): {}", order.len());
        for (index, child) in order.iter().enumerate() {
            let class = class_name(*child);
            let role = if *child == client {
                " GAME"
            } else if class == "WRY_WEBVIEW" {
                " WEBVIEW2"
            } else {
                ""
            };
            let _ = writeln!(
                output,
                "  {index}: hwnd=0x{:x} class={} parent=0x{:x} visible={} rect={} style=0x{:08x} exstyle=0x{:08x}{}",
                *child as usize,
                class,
                unsafe { GetParent(*child) } as usize,
                unsafe { IsWindowVisible(*child) } != 0,
                window_rect(*child),
                unsafe { GetWindowLongPtrW(*child, GWL_STYLE) } as u32,
                unsafe { GetWindowLongPtrW(*child, GWL_EXSTYLE) } as u32,
                role,
            );
        }
        match order.iter().position(|child| *child == client) {
            Some(index) => {
                let _ = writeln!(output, "game z-index: {index} (0 is topmost)");
            }
            None => {
                let _ = writeln!(output, "game z-index: not a direct child of the host");
            }
        }
        let _ = writeln!(
            output,
            "flags: layered={} no-redirection-bitmap={}",
            unsafe { GetWindowLongPtrW(client, GWL_EXSTYLE) } as u32 & WS_EX_LAYERED != 0,
            unsafe { GetWindowLongPtrW(client, GWL_EXSTYLE) } as u32 & WS_EX_NOREDIRECTIONBITMAP != 0,
        );

        // A direct-child z-order does not describe WebView2's DirectComposition
        // surface. Record what Windows hit-tests at the game's center, plus all
        // top-level windows in the game process, so the next runtime report can
        // distinguish an occluder from Silkroad's own renderer.
        let mut game_rect = Rect::default();
        if unsafe { GetWindowRect(client, &mut game_rect) } != 0 {
            let center = Point {
                x: (game_rect.left + game_rect.right) / 2,
                y: (game_rect.top + game_rect.bottom) / 2,
            };
            let hit = unsafe { WindowFromPoint(center) };
            let _ = writeln!(
                output,
                "hit-test at game center ({},{}): hwnd=0x{:x} class={} pid={} game={} root=0x{:x}",
                center.x,
                center.y,
                hit as usize,
                class_name(hit),
                {
                    let mut pid = 0;
                    unsafe { GetWindowThreadProcessId(hit, &mut pid) };
                    pid
                },
                hit == client,
                unsafe { GetAncestor(hit, GA_ROOT) } as usize,
            );
        }

        let mut process_id = 0;
        unsafe { GetWindowThreadProcessId(client, &mut process_id) };
        let mut search = ProcessWindowSearch {
            process_id,
            windows: Vec::new(),
        };
        unsafe {
            EnumWindows(collect_top_level_window, &mut search as *mut _ as isize);
        }
        let mut process_windows = search.windows;
        process_windows.sort_unstable();
        process_windows.dedup();
        let _ = writeln!(
            output,
            "game process windows including descendants ({}):",
            process_windows.len()
        );
        for window in process_windows {
            let role = if window == client {
                " GAME"
            } else {
                ""
            };
            let _ = writeln!(
                output,
                "  hwnd=0x{:x} class={}{} {}",
                window as usize,
                class_name(window),
                role,
                describe_window(window),
            );
        }
        Ok(output)
    }

    fn validate(host: Hwnd, client: Hwnd, process_id: u32) -> Result<(), String> {
        if host == 0 || client == 0 || host == client {
            return Err("The hub and game windows weren't both supplied.".into());
        }
        if process_id == 0 {
            return Err("The bot hasn't reported a game process yet.".into());
        }
        if unsafe { IsWindow(host) } == 0 || unsafe { IsWindow(client) } == 0 {
            return Err("The game window isn't open anymore.".into());
        }
        let mut owner = 0;
        unsafe {
            GetWindowThreadProcessId(client, &mut owner);
        }
        if owner != process_id {
            return Err("The game window belongs to a different process.".into());
        }
        Ok(())
    }

    fn original(client: Hwnd) -> Result<Original, String> {
        let mut rect = Rect::default();
        if unsafe { GetWindowRect(client, &mut rect) } == 0 {
            return Err(failure("Couldn't read the game window's size"));
        }
        Ok(Original {
            parent: unsafe { GetParent(client) },
            style: unsafe { GetWindowLongPtrW(client, GWL_STYLE) } as u32,
            exstyle: unsafe { GetWindowLongPtrW(client, GWL_EXSTYLE) } as u32,
            rect,
            visible: unsafe { IsWindowVisible(client) } != 0,
        })
    }

    /// SetParent does not change these styles by itself. In particular, clear
    /// WS_POPUP and set WS_CHILD before changing a top-level window's parent.
    fn make_child(client: Hwnd, host: Hwnd) -> Result<(), String> {
        let style = unsafe { GetWindowLongPtrW(client, GWL_STYLE) } as u32;
        let exstyle = unsafe { GetWindowLongPtrW(client, GWL_EXSTYLE) } as u32;
        let child_style = (style
            & !(WS_POPUP | WS_CAPTION | WS_THICKFRAME | WS_SYSMENU | WS_MINIMIZEBOX | WS_MAXIMIZEBOX))
            | WS_CHILD
            | WS_CLIPSIBLINGS
            | WS_CLIPCHILDREN;
        let child_exstyle = exstyle & !(WS_EX_TOPMOST | WS_EX_TOOLWINDOW | WS_EX_APPWINDOW | WS_EX_NOACTIVATE);
        unsafe {
            SetWindowLongPtrW(client, GWL_STYLE, child_style as isize);
            SetWindowLongPtrW(client, GWL_EXSTYLE, child_exstyle as isize);
            SetParent(client, host);
        }
        let actual_style = unsafe { GetWindowLongPtrW(client, GWL_STYLE) } as u32;
        if unsafe { GetParent(client) } != host || actual_style & WS_CHILD == 0 || actual_style & WS_POPUP != 0 {
            return Err(failure("Windows refused to make the game a child window"));
        }
        Ok(())
    }

    fn scaled_rect(
        x: f64,
        y: f64,
        width: f64,
        height: f64,
        scale: f64,
    ) -> Result<(i32, i32, i32, i32), String> {
        if ![x, y, width, height, scale].iter().all(|value| value.is_finite())
            || scale <= 0.0
            || width <= 0.0
            || height <= 0.0
        {
            return Err("The game area has no usable size.".into());
        }
        let convert = |value: f64| -> Result<i32, String> {
            let scaled = (value * scale).round();
            if scaled < i32::MIN as f64 || scaled > i32::MAX as f64 {
                Err("The game area is outside the window's coordinate range.".into())
            } else {
                Ok(scaled as i32)
            }
        };
        let (x, y, width, height) = (convert(x)?, convert(y)?, convert(width)?, convert(height)?);
        if width < 1 || height < 1 {
            return Err("The game area is too small.".into());
        }
        Ok((x, y, width, height))
    }

    fn set_rect(
        client: Hwnd,
        host: Hwnd,
        rect: (i32, i32, i32, i32),
        show: bool,
        notify_always: bool,
    ) -> Result<(), String> {
        let (x, y, width, height) = rect;
        let previous = geometry(client, host);
        // SetWindowPos ignores the geometry when SWP_SHOWWINDOW or
        // SWP_HIDEWINDOW is present. Apply the rectangle first, then change
        // visibility without activating the game behind the Hub's UI.
        let flags = SWP_NOACTIVATE | SWP_FRAMECHANGED;
        if unsafe { SetWindowPos(client, HWND_TOP, x, y, width, height, flags) } == 0 {
            return Err(failure("Couldn't place the game window"));
        }
        unsafe {
            ShowWindow(client, if show { SW_SHOWNOACTIVATE } else { SW_HIDE });
        }
        let current = geometry(client, host);
        if notify_always || current != previous {
            if let Some(current) = current {
                notify_geometry(client, current);
            }
        }
        Ok(())
    }

    fn restore_one(client: Hwnd, embedded: Embedded) {
        if unsafe { IsWindow(client) } == 0 {
            return;
        }
        let original = embedded.original;
        unsafe {
            // When returning to the desktop, SetParent must happen before the
            // original popup style is put back.
            SetParent(client, original.parent);
            SetWindowLongPtrW(client, GWL_STYLE, original.style as isize);
            SetWindowLongPtrW(client, GWL_EXSTYLE, original.exstyle as isize);
            let after = if original.exstyle & WS_EX_TOPMOST != 0 {
                HWND_TOPMOST
            } else {
                HWND_NOTOPMOST
            };
            SetWindowPos(
                client,
                after,
                original.rect.left,
                original.rect.top,
                original.rect.right - original.rect.left,
                original.rect.bottom - original.rect.top,
                SWP_FRAMECHANGED | SWP_NOACTIVATE,
            );
            ShowWindow(client, if original.visible { SW_SHOW } else { SW_HIDE });
        }
    }

    pub fn embed(
        host: Hwnd,
        client: Hwnd,
        process_id: u32,
        x: f64,
        y: f64,
        width: f64,
        height: f64,
        scale: f64,
    ) -> Result<(), String> {
        validate(host, client, process_id)?;
        let rect = scaled_rect(x, y, width, height, scale)?;
        let mut map = lock();

        // A reused HWND must not inherit the old window's saved state.
        if let Some(old) = map.get(&client).copied() {
            if old.host != host || old.process_id != process_id {
                restore_one(client, old);
                map.remove(&client);
            }
        }
        if !map.contains_key(&client) {
            let saved = original(client)?;
            map.insert(
                client,
                Embedded {
                    host,
                    process_id,
                    original: saved,
                },
            );
        }
        let embedded = map.get(&client).copied().expect("the window was just saved");

        let result = make_child(client, host)
            .and_then(|()| ensure_clip_styles(host))
            .and_then(|()| set_rect(client, host, rect, true, true));
        if let Err(error) = result {
            restore_one(client, embedded);
            map.remove(&client);
            return Err(error);
        }

        // Only the active account's game stays inside the hub. The others keep
        // their saved state and are hidden, not destroyed or left on the desktop.
        let others: Vec<Hwnd> = map.keys().copied().filter(|other| *other != client).collect();
        for other in others {
            unsafe {
                ShowWindow(other, SW_HIDE);
            }
        }
        Ok(())
    }

    pub fn place(
        client: Hwnd,
        x: f64,
        y: f64,
        width: f64,
        height: f64,
        scale: f64,
    ) -> Result<(), String> {
        let embedded = lock().get(&client).copied();
        let Some(embedded) = embedded else {
            return Ok(());
        };
        if unsafe { IsWindow(client) } == 0 {
            lock().remove(&client);
            return Ok(());
        }
        let mut owner = 0;
        unsafe {
            GetWindowThreadProcessId(client, &mut owner);
        }
        if owner != embedded.process_id {
            lock().remove(&client);
            return Ok(());
        }
        let rect = scaled_rect(x, y, width, height, scale)?;
        ensure_clip_styles(embedded.host).and_then(|()| {
            set_rect(
                client,
                embedded.host,
                rect,
                unsafe { IsWindowVisible(client) } != 0,
                false,
            )
        })
    }

    pub fn hide(client: Hwnd) {
        // Don't hide a game whose embedding failed and which is still a normal
        // top-level window.
        if lock().contains_key(&client) && unsafe { IsWindow(client) } != 0 {
            unsafe {
                ShowWindow(client, SW_HIDE);
            }
        }
    }

    pub fn focus(client: Hwnd) -> Result<(), String> {
        let embedded = lock().get(&client).copied();
        let Some(embedded) = embedded else {
            return Err("The game isn't embedded in this page.".into());
        };
        if unsafe { IsWindow(client) } == 0 {
            return Err("The game window isn't open anymore.".into());
        }
        if unsafe { SetForegroundWindow(embedded.host) } == 0 {
            return Err(failure("Couldn't bring the hub to the front"));
        }
        unsafe {
            SetFocus(client);
        }
        if unsafe { GetFocus() } != client {
            return Err(failure("Couldn't give the game keyboard focus"));
        }
        Ok(())
    }

    pub fn restore_all() {
        let saved: Vec<(Hwnd, Embedded)> = {
            let mut map = lock();
            map.drain().collect()
        };
        for (client, embedded) in saved {
            restore_one(client, embedded);
        }
    }
}

#[cfg(not(windows))]
mod imp {
    pub fn embed(
        _host: isize,
        _client: isize,
        _process_id: u32,
        _x: f64,
        _y: f64,
        _width: f64,
        _height: f64,
        _scale: f64,
    ) -> Result<(), String> {
        Err("Embedding the game works only in the Windows desktop app.".into())
    }
    pub fn place(
        _client: isize,
        _x: f64,
        _y: f64,
        _width: f64,
        _height: f64,
        _scale: f64,
    ) -> Result<(), String> {
        Ok(())
    }
    pub fn hide(_client: isize) {}
    pub fn focus(_client: isize) -> Result<(), String> {
        Err("Embedding the game works only in the Windows desktop app.".into())
    }
    pub fn restore_all() {}
    pub fn diagnostics(
        _host: isize,
        _client: isize,
        _scale: f64,
    ) -> Result<String, String> {
        Err("Native game diagnostics work only in the Windows desktop app.".into())
    }
}

#[cfg(windows)]
fn host(app: &AppHandle) -> Result<(isize, f64), String> {
    let window = app
        .get_webview_window("main")
        .ok_or_else(|| "The hub's main window isn't open.".to_string())?;
    let hwnd = window
        .hwnd()
        .map_err(|error| format!("Couldn't read the hub's native window: {error}"))?;
    let scale = window.scale_factor().unwrap_or(1.0);
    Ok((hwnd.0 as isize, if scale.is_finite() && scale > 0.0 { scale } else { 1.0 }))
}

#[cfg(not(windows))]
fn host(_app: &AppHandle) -> Result<(isize, f64), String> {
    Err("Embedding the game works only in the Windows desktop app.".into())
}

fn parse_window(value: &str) -> Result<isize, String> {
    let handle = value
        .parse::<isize>()
        .map_err(|_| "The bot sent an invalid game window handle.".to_string())?;
    if handle == 0 {
        return Err("The bot sent an empty game window handle.".into());
    }
    Ok(handle)
}

#[tauri::command]
pub fn game_window_supported() -> bool {
    cfg!(windows)
}

#[tauri::command]
pub fn game_window_diagnostics(app: AppHandle, window: String) -> Result<String, String> {
    let (host, scale) = host(&app)?;
    imp::diagnostics(host, parse_window(&window)?, scale)
}

#[tauri::command]
pub fn embed_game_window(
    app: AppHandle,
    window: String,
    process_id: u32,
    x: f64,
    y: f64,
    width: f64,
    height: f64,
) -> Result<(), String> {
    let (host, scale) = host(&app)?;
    imp::embed(host, parse_window(&window)?, process_id, x, y, width, height, scale)
}

#[tauri::command]
pub fn move_game_window(
    app: AppHandle,
    window: String,
    x: f64,
    y: f64,
    width: f64,
    height: f64,
) -> Result<(), String> {
    let (_, scale) = host(&app)?;
    imp::place(parse_window(&window)?, x, y, width, height, scale)
}

#[tauri::command]
pub fn hide_game_window(window: String) -> Result<(), String> {
    imp::hide(parse_window(&window)?);
    Ok(())
}

#[tauri::command]
pub fn focus_game_window(window: String) -> Result<(), String> {
    imp::focus(parse_window(&window)?)
}

/// Called before the tray quit or the event loop exits, so a child window never
/// takes the game process down with the hub's window.
pub fn restore_all() {
    imp::restore_all();
}
