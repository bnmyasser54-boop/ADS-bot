use tauri::{AppHandle, Manager};

/// The game is a native Windows window. Keeping all of the Win32 code here
/// leaves the web UI independent of it, and the browser build has a small stub.
///
/// The game is never made a child of the Hub. Windows (and the game's own sound
/// engine) only let the foreground window make a sound, and a child window can
/// never be the foreground window: it would stay silent inside the Hub. So the
/// game window stays a window of its own, borderless and owned by the Hub,
/// placed exactly over the game area of the page. It follows the page, sits in
/// front of it, and clicking it gives it the focus — and its sound.
#[cfg(windows)]
mod imp {
    #![allow(non_snake_case)]

    use std::collections::HashMap;
    use std::fmt::Write as _;
    use std::sync::{Mutex, MutexGuard, OnceLock};
    use std::time::Duration;

    type Hwnd = isize;
    type WindowEnumCallback = unsafe extern "system" fn(Hwnd, isize) -> i32;

    #[repr(C)]
    #[derive(Clone, Copy, Default, PartialEq, Eq)]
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
    const GWLP_HWNDPARENT: i32 = -8;

    const WS_POPUP: u32 = 0x8000_0000;
    const WS_CHILD: u32 = 0x4000_0000;
    const WS_CAPTION: u32 = 0x00c0_0000;
    const WS_THICKFRAME: u32 = 0x0004_0000;
    const WS_SYSMENU: u32 = 0x0008_0000;
    const WS_MINIMIZEBOX: u32 = 0x0002_0000;
    const WS_MAXIMIZEBOX: u32 = 0x0001_0000;

    const WS_EX_TOPMOST: u32 = 0x0000_0008;
    const WS_EX_TOOLWINDOW: u32 = 0x0000_0080;
    const WS_EX_APPWINDOW: u32 = 0x0004_0000;
    const WS_EX_NOACTIVATE: u32 = 0x0800_0000;

    const GW_OWNER: u32 = 4;
    const GW_HWNDNEXT: u32 = 2;
    const GW_CHILD: u32 = 5;
    const GA_ROOT: u32 = 2;

    const SW_HIDE: i32 = 0;
    const SW_SHOWNOACTIVATE: i32 = 4;
    const SW_SHOW: i32 = 5;
    const SWP_NOZORDER: u32 = 0x0004;
    const SWP_NOACTIVATE: u32 = 0x0010;
    const SWP_FRAMECHANGED: u32 = 0x0020;

    const WM_ACTIVATE: u32 = 0x0006;
    const WM_ACTIVATEAPP: u32 = 0x001C;
    const WM_NCACTIVATE: u32 = 0x0086;
    const WA_ACTIVE: usize = 1;
    /// How often the game is told it is still the active window.
    const ACTIVATE_EVERY: Duration = Duration::from_millis(1500);

    const HWND_TOPMOST: Hwnd = -1;
    const HWND_NOTOPMOST: Hwnd = -2;

    #[link(name = "user32")]
    extern "system" {
        fn GetWindowLongPtrW(window: Hwnd, index: i32) -> isize;
        fn SetWindowLongPtrW(window: Hwnd, index: i32, value: isize) -> isize;
        fn GetParent(window: Hwnd) -> Hwnd;
        fn GetWindow(window: Hwnd, command: u32) -> Hwnd;
        fn GetAncestor(window: Hwnd, flags: u32) -> Hwnd;
        fn IsWindow(window: Hwnd) -> i32;
        fn IsWindowVisible(window: Hwnd) -> i32;
        fn GetWindowThreadProcessId(window: Hwnd, process_id: *mut u32) -> u32;
        fn GetWindowRect(window: Hwnd, rect: *mut Rect) -> i32;
        fn GetClientRect(window: Hwnd, rect: *mut Rect) -> i32;
        fn MapWindowPoints(from: Hwnd, to: Hwnd, points: *mut Point, count: u32) -> i32;
        fn ClientToScreen(window: Hwnd, point: *mut Point) -> i32;
        fn ScreenToClient(window: Hwnd, point: *mut Point) -> i32;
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
        fn GetForegroundWindow() -> Hwnd;
        fn SetFocus(window: Hwnd) -> Hwnd;
        fn GetFocus() -> Hwnd;
        fn GetClassNameW(window: Hwnd, class_name: *mut u16, max_count: i32) -> i32;
        fn PostMessageW(window: Hwnd, message: u32, wparam: usize, lparam: isize) -> i32;
        fn GetCurrentThreadId() -> u32;
        fn GetDpiForWindow(window: Hwnd) -> u32;
        fn GetWindowDpiAwarenessContext(window: Hwnd) -> isize;
        fn GetThreadDpiAwarenessContext() -> isize;
        fn GetAwarenessFromDpiAwarenessContext(context: isize) -> i32;
        fn GetWindowDpiHostingBehavior(window: Hwnd) -> i32;
        fn IsIconic(window: Hwnd) -> i32;
        fn IsZoomed(window: Hwnd) -> i32;
        fn EnumWindows(callback: WindowEnumCallback, data: isize) -> i32;
        fn EnumChildWindows(parent: Hwnd, callback: WindowEnumCallback, data: isize) -> i32;
    }

    #[link(name = "gdi32")]
    extern "system" {
        fn CreateRectRgn(left: i32, top: i32, right: i32, bottom: i32) -> Hwnd;
        fn SetWindowRgn(window: Hwnd, region: Hwnd, redraw: i32) -> i32;
    }

    /// What the game window looked like before the Hub touched it.
    #[derive(Clone, Copy)]
    struct Original {
        owner: Hwnd,
        style: u32,
        exstyle: u32,
        rect: Rect,
        visible: bool,
        dpi_context: isize,
    }

    #[derive(Clone, Copy)]
    struct Layout {
        /// The game window's rectangle on screen, in device pixels.
        game: Rect,
        /// The part of that rectangle the page's viewport shows. Null hides it.
        clip: Option<Rect>,
        show: bool,
    }

    #[derive(Clone, Copy)]
    struct Embedded {
        host: Hwnd,
        process_id: u32,
        original: Original,
        layout: Layout,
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

    fn owner(window: Hwnd) -> Hwnd {
        unsafe { GetWindow(window, GW_OWNER) }
    }

    fn awareness_name(awareness: i32) -> &'static str {
        match awareness {
            0 => "unaware",
            1 => "system-aware",
            2 => "per-monitor",
            3 => "per-monitor-v2",
            4 => "unaware-gdi-scaled",
            _ => "invalid/unknown",
        }
    }

    fn dpi_context_text(context: isize) -> String {
        let awareness = unsafe { GetAwarenessFromDpiAwarenessContext(context) };
        format!(
            "handle={} awareness={} ({})",
            context,
            awareness,
            awareness_name(awareness)
        )
    }

    fn hosting_name(behavior: i32) -> &'static str {
        match behavior {
            0 => "default",
            1 => "mixed",
            _ => "invalid/unknown",
        }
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
            "hwnd=0x{:x} class={} parent=0x{:x} owner=0x{:x} root=0x{:x} pid={} thread={} mode={} rect={} dpi={} dpi-context={} dpi-hosting={} visible={} style-visible={} style=0x{:08x} exstyle=0x{:08x}",
            window as usize,
            class_name(window),
            unsafe { GetParent(window) } as usize,
            owner(window) as usize,
            unsafe { GetAncestor(window, GA_ROOT) } as usize,
            process_id,
            thread_id,
            mode,
            window_rect(window),
            unsafe { GetDpiForWindow(window) },
            dpi_context_text(unsafe { GetWindowDpiAwarenessContext(window) }),
            hosting_name(unsafe { GetWindowDpiHostingBehavior(window) }),
            unsafe { IsWindowVisible(window) } != 0,
            style & 0x1000_0000 != 0,
            style,
            exstyle,
        )
    }

    fn child_z_order(host: Hwnd) -> Vec<Hwnd> {
        let mut result = Vec::new();
        let mut current = unsafe { GetWindow(host, GW_CHILD) };
        while current != 0 && result.len() < 64 {
            result.push(current);
            current = unsafe { GetWindow(current, GW_HWNDNEXT) };
        }
        result
    }

    /// DOM rectangles are relative to the WebView2 viewport. Map that viewport's
    /// origin into the native parent's client coordinates before doing layout.
    fn webview_origin(host: Hwnd) -> Point {
        let webview = if class_name(host) == "WRY_WEBVIEW" {
            host
        } else {
            child_z_order(host)
                .into_iter()
                .find(|child| class_name(*child) == "WRY_WEBVIEW")
                .unwrap_or(0)
        };
        if webview == 0 {
            return Point::default();
        }
        let mut origin = Point::default();
        unsafe {
            MapWindowPoints(webview, host, &mut origin, 1);
        }
        origin
    }

    /// The screen position of the Hub's client area, which is where every DOM
    /// rectangle is measured from.
    fn client_origin(host: Hwnd) -> Point {
        let mut origin = Point::default();
        unsafe {
            ClientToScreen(host, &mut origin);
        }
        origin
    }

    fn shifted(rect: Rect, by: Point) -> Rect {
        Rect {
            left: rect.left + by.x,
            top: rect.top + by.y,
            right: rect.right + by.x,
            bottom: rect.bottom + by.y,
        }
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
            owner: owner(client),
            style: unsafe { GetWindowLongPtrW(client, GWL_STYLE) } as u32,
            exstyle: unsafe { GetWindowLongPtrW(client, GWL_EXSTYLE) } as u32,
            rect,
            visible: unsafe { IsWindowVisible(client) } != 0,
            dpi_context: unsafe { GetWindowDpiAwarenessContext(client) },
        })
    }

    fn scaled_rect(x: f64, y: f64, width: f64, height: f64, scale: f64) -> Result<Rect, String> {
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
        let right = x
            .checked_add(width)
            .ok_or_else(|| "The game area is outside the window's coordinate range.".to_string())?;
        let bottom = y
            .checked_add(height)
            .ok_or_else(|| "The game area is outside the window's coordinate range.".to_string())?;
        Ok(Rect {
            left: x,
            top: y,
            right,
            bottom,
        })
    }

    fn intersection(first: Rect, second: Rect) -> Option<Rect> {
        let left = first.left.max(second.left);
        let top = first.top.max(second.top);
        let right = first.right.min(second.right);
        let bottom = first.bottom.min(second.bottom);
        (right > left && bottom > top).then_some(Rect {
            left,
            top,
            right,
            bottom,
        })
    }

    fn host_client_rect(host: Hwnd) -> Result<Rect, String> {
        let mut rect = Rect::default();
        if unsafe { GetClientRect(host, &mut rect) } == 0 {
            Err(failure("Couldn't read the Hub client area"))
        } else {
            Ok(rect)
        }
    }

    /// Where the game window goes, in the Hub's client pixels first: the game
    /// fills the visible viewport, unless the user asked for the game's own size
    /// (which is centred in the frame and may scroll). The clip is the part of
    /// the game the page still shows, and an empty clip hides the window.
    fn make_layout(
        x: f64,
        y: f64,
        width: f64,
        height: f64,
        viewport_x: f64,
        viewport_y: f64,
        viewport_width: f64,
        viewport_height: f64,
        scale: f64,
        origin: Point,
        host_client: Rect,
        native_view: bool,
        native_width: f64,
        native_height: f64,
    ) -> Result<Layout, String> {
        let mut frame = scaled_rect(x, y, width, height, scale)?;
        frame.left += origin.x;
        frame.top += origin.y;
        frame.right += origin.x;
        frame.bottom += origin.y;
        let mut viewport =
            scaled_rect(viewport_x, viewport_y, viewport_width, viewport_height, scale)?;
        viewport.left += origin.x;
        viewport.top += origin.y;
        viewport.right += origin.x;
        viewport.bottom += origin.y;

        let Some(visible) = intersection(viewport, host_client) else {
            return Ok(Layout {
                game: frame,
                clip: None,
                show: false,
            });
        };

        let game = if native_view {
            let size = scaled_rect(0.0, 0.0, native_width, native_height, scale)?;
            let game_width = size.right - size.left;
            let game_height = size.bottom - size.top;
            Rect {
                left: frame.left,
                top: frame.top,
                right: frame.left + game_width,
                bottom: frame.top + game_height,
            }
        } else {
            visible
        };
        let clip = intersection(game, visible);
        Ok(Layout {
            game,
            clip,
            show: clip.is_some(),
        })
    }

    /// Turns a window into a borderless window of its own, owned by the Hub: it
    /// stays in front of the Hub, hides and minimises with it, has no taskbar
    /// button, and can still be clicked to become the foreground window.
    fn make_overlay(client: Hwnd, host: Hwnd) -> Result<(), String> {
        let style = unsafe { GetWindowLongPtrW(client, GWL_STYLE) } as u32;
        let exstyle = unsafe { GetWindowLongPtrW(client, GWL_EXSTYLE) } as u32;
        let overlay_style = (style
            & !(WS_CHILD | WS_CAPTION | WS_THICKFRAME | WS_SYSMENU | WS_MINIMIZEBOX | WS_MAXIMIZEBOX))
            | WS_POPUP;
        let overlay_exstyle =
            (exstyle & !(WS_EX_APPWINDOW | WS_EX_TOPMOST | WS_EX_NOACTIVATE)) | WS_EX_TOOLWINDOW;
        unsafe {
            SetWindowLongPtrW(client, GWL_STYLE, overlay_style as isize);
            SetWindowLongPtrW(client, GWL_EXSTYLE, overlay_exstyle as isize);
            SetWindowLongPtrW(client, GWLP_HWNDPARENT, host);
        }
        let actual = unsafe { GetWindowLongPtrW(client, GWL_STYLE) } as u32;
        if actual & WS_POPUP == 0 || actual & WS_CAPTION != 0 {
            return Err(failure("Windows refused to make the game a borderless window"));
        }
        Ok(())
    }

    /// Cuts the game window down to the part of it the page still shows. A
    /// region is only set when something is hidden: normally the window is
    /// exactly the viewport.
    fn set_clip(client: Hwnd, game: Rect, clip: Option<Rect>) {
        let Some(clip) = clip else {
            return;
        };
        if clip == game {
            unsafe {
                SetWindowRgn(client, 0, 1);
            }
            return;
        }
        let mut first = Point {
            x: clip.left,
            y: clip.top,
        };
        let mut second = Point {
            x: clip.right,
            y: clip.bottom,
        };
        unsafe {
            if ScreenToClient(client, &mut first) == 0 || ScreenToClient(client, &mut second) == 0 {
                return;
            }
            let region = CreateRectRgn(first.x, first.y, second.x, second.y);
            if region == 0 {
                return;
            }
            if SetWindowRgn(client, region, 1) == 0 {
                // The system only owns the region when the call worked.
                return;
            }
        }
    }

    fn place_window(client: Hwnd, layout: Layout, activate: bool) -> Result<(), String> {
        if !layout.show {
            unsafe {
                ShowWindow(client, SW_HIDE);
            }
            return Ok(());
        }
        let game = layout.game;
        let width = game.right - game.left;
        let height = game.bottom - game.top;
        if width < 1 || height < 1 {
            return Err("The game area is too small.".into());
        }
        // The window is owned by the Hub, so Windows keeps it in front of the
        // Hub by itself; the z-order is left alone so it never floats over the
        // other programs the user has open.
        if unsafe {
            SetWindowPos(
                client,
                0,
                game.left,
                game.top,
                width,
                height,
                SWP_NOZORDER | SWP_NOACTIVATE | SWP_FRAMECHANGED,
            )
        } == 0
        {
            return Err(failure("Couldn't place the game window"));
        }
        set_clip(client, game, layout.clip);
        unsafe {
            ShowWindow(client, if activate { SW_SHOW } else { SW_SHOWNOACTIVATE });
        }
        Ok(())
    }

    /// Silkroad decides whether it is the active window from WM_ACTIVATE, and
    /// stops rendering while it thinks it is in the background. While the user
    /// works in the Hub's own menus the game window is not the foreground
    /// window, so the Hub tells it that it is still active and it keeps drawing.
    ///
    /// A game that does have the foreground window is left alone: Windows sends
    /// it the real activation, with the window that lost the focus in lParam, and
    /// a made-up message on top of that is what stops its sound.
    fn keep_active(client: Hwnd) {
        if unsafe { GetForegroundWindow() } == client {
            return;
        }
        unsafe {
            PostMessageW(client, WM_ACTIVATEAPP, 1, 0);
            PostMessageW(client, WM_NCACTIVATE, 1, 0);
            PostMessageW(client, WM_ACTIVATE, WA_ACTIVE, 0);
        }
    }

    static ACTIVATOR: OnceLock<()> = OnceLock::new();

    fn ensure_activator() {
        ACTIVATOR.get_or_init(|| {
            let _ = std::thread::Builder::new()
                .name("game-activation".into())
                .spawn(|| loop {
                    std::thread::sleep(ACTIVATE_EVERY);
                    let clients: Vec<Hwnd> = lock()
                        .iter()
                        .filter(|(client, _)| unsafe { IsWindowVisible(**client) } != 0)
                        .map(|(client, _)| *client)
                        .collect();
                    for client in clients {
                        keep_active(client);
                    }
                });
        });
    }

    /// Gives the game window back everything the Hub changed.
    fn restore_one(client: Hwnd, embedded: Embedded) {
        if unsafe { IsWindow(client) } == 0 {
            return;
        }
        let original = embedded.original;
        unsafe {
            SetWindowRgn(client, 0, 1);
            SetWindowLongPtrW(client, GWLP_HWNDPARENT, original.owner);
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
        viewport_x: f64,
        viewport_y: f64,
        viewport_width: f64,
        viewport_height: f64,
        scale: f64,
        native_view: bool,
        native_width: f64,
        native_height: f64,
    ) -> Result<(), String> {
        validate(host, client, process_id)?;
        let host_client = host_client_rect(host)?;
        let layout = make_layout(
            x,
            y,
            width,
            height,
            viewport_x,
            viewport_y,
            viewport_width,
            viewport_height,
            scale,
            webview_origin(host),
            host_client,
            native_view,
            native_width,
            native_height,
        )?;
        let layout = Layout {
            game: shifted(layout.game, client_origin(host)),
            clip: layout.clip.map(|clip| shifted(clip, client_origin(host))),
            show: layout.show,
        };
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
            if let Err(error) = make_overlay(client, host) {
                map.remove(&client);
                restore_one(
                    client,
                    Embedded {
                        host,
                        process_id,
                        original: saved,
                        layout,
                    },
                );
                return Err(error);
            }
            map.insert(
                client,
                Embedded {
                    host,
                    process_id,
                    original: saved,
                    layout,
                },
            );
        }
        let embedded = map.get(&client).copied().expect("the window was just saved");
        if let Err(error) = place_window(client, layout, true) {
            map.remove(&client);
            restore_one(client, embedded);
            return Err(error);
        }
        if let Some(entry) = map.get_mut(&client) {
            entry.layout = layout;
        }
        if layout.show {
            keep_active(client);
            ensure_activator();
        }

        // Only the active account's game stays over the hub. The others keep
        // their saved state and are hidden, not destroyed or left on the desktop.
        let others: Vec<Hwnd> = map.keys().copied().filter(|other| *other != client).collect();
        for other in others {
            if unsafe { IsWindow(other) } != 0 {
                unsafe {
                    ShowWindow(other, SW_HIDE);
                }
            }
            if let Some(entry) = map.get_mut(&other) {
                entry.layout.show = false;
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
        viewport_x: f64,
        viewport_y: f64,
        viewport_width: f64,
        viewport_height: f64,
        scale: f64,
        native_view: bool,
        native_width: f64,
        native_height: f64,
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
        let host_client = host_client_rect(embedded.host)?;
        let layout = make_layout(
            x,
            y,
            width,
            height,
            viewport_x,
            viewport_y,
            viewport_width,
            viewport_height,
            scale,
            webview_origin(embedded.host),
            host_client,
            native_view,
            native_width,
            native_height,
        )?;
        let layout = Layout {
            game: shifted(layout.game, client_origin(embedded.host)),
            clip: layout.clip.map(|clip| shifted(clip, client_origin(embedded.host))),
            show: layout.show,
        };
        let result = place_window(client, layout, false);
        if result.is_ok() {
            if let Some(entry) = lock().get_mut(&client) {
                entry.layout = layout;
            }
        }
        result
    }

    /// Takes the game back out of the Hub: a normal window again, hidden unless
    /// `show` asks for it on the desktop. Every change the Hub made is undone.
    pub fn restore(client: Hwnd, process_id: u32, show: bool) {
        let embedded = lock().get(&client).copied();
        let Some(embedded) = embedded else {
            return;
        };
        if embedded.process_id != process_id {
            return;
        }
        lock().remove(&client);
        restore_one(client, embedded);
        if unsafe { IsWindow(client) } != 0 {
            unsafe {
                ShowWindow(client, if show { SW_SHOW } else { SW_HIDE });
            }
        }
    }

    /// Hides the game of the page that isn't in front. It stays the Hub's own
    /// borderless window, so coming back to the page shows it again as it was.
    pub fn hide(client: Hwnd, process_id: u32) {
        let embedded = lock().get(&client).copied();
        if let Some(entry) = embedded {
            if entry.process_id != process_id {
                return;
            }
        }
        if unsafe { IsWindow(client) } == 0 {
            return;
        }
        let mut owner = 0;
        unsafe {
            GetWindowThreadProcessId(client, &mut owner);
        }
        // A stale HWND can be reused by another process. Never hide an unrelated
        // window just because the bridge sent its handle.
        if owner != process_id {
            return;
        }
        unsafe {
            ShowWindow(client, SW_HIDE);
        }
        if embedded.is_some() {
            if let Some(entry) = lock().get_mut(&client) {
                entry.layout.show = false;
            }
        }
    }

    pub fn focus(client: Hwnd) -> Result<(), String> {
        let embedded = lock().get(&client).copied();
        if embedded.is_none() {
            return Err("The game isn't embedded in this page.".into());
        }
        if unsafe { IsWindow(client) } == 0 {
            return Err("The game window isn't open anymore.".into());
        }
        if unsafe { SetForegroundWindow(client) } == 0 {
            return Err(failure("Couldn't bring the game to the front"));
        }
        unsafe {
            SetFocus(client);
        }
        if unsafe { GetFocus() } != client {
            return Err(failure("Couldn't give the game keyboard focus"));
        }
        keep_active(client);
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
        let _ = writeln!(
            output,
            "calling thread DPI context: {}",
            dpi_context_text(unsafe { GetThreadDpiAwarenessContext() })
        );
        let _ = writeln!(output, "hub scale factor: {scale}");
        let _ = writeln!(
            output,
            "foreground window: 0x{:x}",
            unsafe { GetForegroundWindow() } as usize
        );
        let origin = webview_origin(host);
        let _ = writeln!(
            output,
            "WebView2 origin in Hub client: ({},{})",
            origin.x, origin.y
        );
        let _ = writeln!(output, "host: {}", describe_window(host));
        let _ = writeln!(output, "game: {}", describe_window(client));
        match lock().get(&client).copied() {
            Some(embedded) => {
                let _ = writeln!(
                    output,
                    "saved pre-embed game DPI context: {}",
                    dpi_context_text(embedded.original.dpi_context)
                );
                let _ = writeln!(
                    output,
                    "overlay: game-screen={} clip={} show={} saved-owner=0x{:x}",
                    rect_text(embedded.layout.game),
                    embedded
                        .layout
                        .clip
                        .map(rect_text)
                        .unwrap_or_else(|| "none".to_string()),
                    embedded.layout.show,
                    embedded.original.owner as usize,
                );
            }
            None => {
                let _ = writeln!(output, "not embedded in the hub");
            }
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
            let role = if window == client { " GAME" } else { "" };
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
        _viewport_x: f64,
        _viewport_y: f64,
        _viewport_width: f64,
        _viewport_height: f64,
        _scale: f64,
        _native_view: bool,
        _native_width: f64,
        _native_height: f64,
    ) -> Result<(), String> {
        Err("Embedding the game works only in the Windows desktop app.".into())
    }
    pub fn place(
        _client: isize,
        _x: f64,
        _y: f64,
        _width: f64,
        _height: f64,
        _viewport_x: f64,
        _viewport_y: f64,
        _viewport_width: f64,
        _viewport_height: f64,
        _scale: f64,
        _native_view: bool,
        _native_width: f64,
        _native_height: f64,
    ) -> Result<(), String> {
        Ok(())
    }
    pub fn restore(_client: isize, _process_id: u32, _show: bool) {}
    pub fn hide(_client: isize, _process_id: u32) {}
    pub fn focus(_client: isize) -> Result<(), String> {
        Err("Embedding the game works only in the Windows desktop app.".into())
    }
    pub fn restore_all() {}
    pub fn diagnostics(_host: isize, _client: isize, _scale: f64) -> Result<String, String> {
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
    viewport_x: f64,
    viewport_y: f64,
    viewport_width: f64,
    viewport_height: f64,
    native_view: bool,
    native_width: f64,
    native_height: f64,
) -> Result<(), String> {
    let (host, scale) = host(&app)?;
    imp::embed(
        host,
        parse_window(&window)?,
        process_id,
        x,
        y,
        width,
        height,
        viewport_x,
        viewport_y,
        viewport_width,
        viewport_height,
        scale,
        native_view,
        native_width,
        native_height,
    )
}

#[tauri::command]
pub fn move_game_window(
    app: AppHandle,
    window: String,
    x: f64,
    y: f64,
    width: f64,
    height: f64,
    viewport_x: f64,
    viewport_y: f64,
    viewport_width: f64,
    viewport_height: f64,
    native_view: bool,
    native_width: f64,
    native_height: f64,
) -> Result<(), String> {
    let (_, scale) = host(&app)?;
    imp::place(
        parse_window(&window)?,
        x,
        y,
        width,
        height,
        viewport_x,
        viewport_y,
        viewport_width,
        viewport_height,
        scale,
        native_view,
        native_width,
        native_height,
    )
}

#[tauri::command]
pub fn hide_game_window(window: String, process_id: u32) -> Result<(), String> {
    imp::hide(parse_window(&window)?, process_id);
    Ok(())
}

/// Takes the game out of the Hub and back to a normal window. `show` leaves it
/// visible on the desktop; the page leaving Actions only hides it.
#[tauri::command]
pub fn restore_game_window(window: String, process_id: u32, show: bool) -> Result<(), String> {
    imp::restore(parse_window(&window)?, process_id, show);
    Ok(())
}

#[tauri::command]
pub fn focus_game_window(window: String) -> Result<(), String> {
    imp::focus(parse_window(&window)?)
}

/// Called before the tray quit or the event loop exits, so the game window is
/// put back the way it was.
pub fn restore_all() {
    imp::restore_all();
}
