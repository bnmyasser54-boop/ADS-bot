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

    const REGION_ERROR: i32 = 0;
    const RGN_COPY: i32 = 3;
    const REDRAW: i32 = 1;

    const HWND_TOP: Hwnd = 0;
    const HWND_TOPMOST: Hwnd = -1;
    const HWND_NOTOPMOST: Hwnd = -2;

    #[link(name = "user32")]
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
        fn ScreenToClient(window: Hwnd, point: *mut Point) -> i32;
        fn MapWindowPoints(from: Hwnd, to: Hwnd, points: *mut Point, count: u32) -> i32;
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
        fn GetWindowDpiAwarenessContext(window: Hwnd) -> isize;
        fn GetThreadDpiAwarenessContext() -> isize;
        fn GetAwarenessFromDpiAwarenessContext(context: isize) -> i32;
        fn GetClientRect(window: Hwnd, rect: *mut Rect) -> i32;
        fn IsIconic(window: Hwnd) -> i32;
        fn IsZoomed(window: Hwnd) -> i32;
    }

    #[link(name = "user32")]
    extern "system" {
        fn SetWindowRgn(window: Hwnd, region: Hwnd, redraw: i32) -> i32;
        fn GetWindowRgn(window: Hwnd, region: Hwnd) -> i32;
    }

    #[link(name = "gdi32")]
    extern "system" {
        fn CreateRectRgn(left: i32, top: i32, right: i32, bottom: i32) -> Hwnd;
        fn CombineRgn(destination: Hwnd, source1: Hwnd, source2: Hwnd, mode: i32) -> i32;
        fn DeleteObject(object: Hwnd) -> i32;
    }

    #[derive(Clone, Copy)]
    struct Original {
        parent: Hwnd,
        style: u32,
        exstyle: u32,
        rect: Rect,
        visible: bool,
        dpi_context: isize,
        /// An owned copy of the game's original window region, or zero for none.
        region: Hwnd,
    }

    #[derive(Clone, Copy)]
    struct Layout {
        panel: Rect,
        game: Rect,
        /// Hub-client intersection to display; None means no crop region.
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

    fn delete_region(region: Hwnd) {
        if region != 0 {
            unsafe {
                DeleteObject(region);
            }
        }
    }

    fn region_failure(what: &str, region: Hwnd) -> String {
        let error = std::io::Error::last_os_error().to_string();
        delete_region(region);
        format!("{what}: {error}")
    }

    /// Keep an unattached copy so applying or clearing a crop never destroys
    /// the game's original region. SetWindowRgn takes ownership of the copy we
    /// pass to it; the saved copy remains ours until restore.
    fn copy_region(source: Hwnd) -> Result<Hwnd, String> {
        let copy = unsafe { CreateRectRgn(0, 0, 0, 0) };
        if copy == 0 {
            return Err(failure("Couldn't allocate a game window region"));
        }
        if source != 0 {
            let result = unsafe { CombineRgn(copy, source, 0, RGN_COPY) };
            if result == REGION_ERROR {
                return Err(region_failure("Couldn't copy the game window region", copy));
            }
        }
        Ok(copy)
    }

    fn saved_region(window: Hwnd) -> Result<Hwnd, String> {
        let region = unsafe { CreateRectRgn(0, 0, 0, 0) };
        if region == 0 {
            return Err(failure("Couldn't read the game window region"));
        }
        // GetWindowRgn returns zero when the window has no region. In that
        // case the temporary region is ours and can be deleted.
        if unsafe { GetWindowRgn(window, region) } == REGION_ERROR {
            delete_region(region);
            Ok(0)
        } else {
            Ok(region)
        }
    }

    fn set_region(window: Hwnd, region: Hwnd) -> Result<(), String> {
        if unsafe { SetWindowRgn(window, region, REDRAW) } == 0 {
            return Err(region_failure("Couldn't clip the game window", region));
        }
        // On success Windows owns region; do not DeleteObject it here.
        Ok(())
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

    fn window_dpi_context(window: Hwnd) -> String {
        dpi_context_text(unsafe { GetWindowDpiAwarenessContext(window) })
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
            "hwnd=0x{:x} class={} parent=0x{:x} owner=0x{:x} pid={} thread={} mode={} rect={} client={} dpi={} dpi-context={} visible={} style-visible={} style=0x{:08x} exstyle=0x{:08x}",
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
            window_dpi_context(window),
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

    /// DOM rectangles are relative to the WebView2 viewport. Map that viewport's
    /// origin into the native parent's client coordinates before doing layout.
    /// A zero origin is the usual full-window WebView2 case.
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
        let _ = writeln!(
            output,
            "calling thread DPI context: {}",
            dpi_context_text(unsafe { GetThreadDpiAwarenessContext() })
        );
        let _ = writeln!(output, "hub scale factor: {scale}");
        let origin = webview_origin(host);
        let _ = writeln!(output, "WebView2 origin in Hub client: ({},{})", origin.x, origin.y);
        let _ = writeln!(output, "host: {}", describe_window(host));
        let _ = writeln!(output, "game: {}", describe_window(client));
        if let Some(embedded) = lock().get(&client).copied() {
            let _ = writeln!(
                output,
                "saved pre-embed game DPI context: {}",
                dpi_context_text(embedded.original.dpi_context)
            );
            let _ = writeln!(
                output,
                "saved pre-embed game region: {}",
                if embedded.original.region != 0 { "present" } else { "none" }
            );
            let _ = writeln!(
                output,
                "saved Hub-client view: panel={} requested-game={} clip={} show={}",
                rect_text(embedded.layout.panel),
                rect_text(embedded.layout.game),
                embedded.layout.clip.map(rect_text).unwrap_or_else(|| "none".into()),
                embedded.layout.show,
            );
        }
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
            dpi_context: unsafe { GetWindowDpiAwarenessContext(client) },
            region: saved_region(client)?,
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
    ) -> Result<Rect, String> {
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

    /// Calculate in Hub-client device pixels. Native mode changes only the
    /// embedded frame's size and visibility; it does not call any Silkroad
    /// resolution API.
    fn make_layout(
        x: f64,
        y: f64,
        width: f64,
        height: f64,
        scale: f64,
        origin: Point,
        native_view: bool,
        native_width: f64,
        native_height: f64,
    ) -> Result<Layout, String> {
        let mut panel = scaled_rect(x, y, width, height, scale)?;
        panel.left += origin.x;
        panel.top += origin.y;
        panel.right += origin.x;
        panel.bottom += origin.y;
        let game = if native_view {
            let size = scaled_rect(0.0, 0.0, native_width, native_height, scale)?;
            let panel_width = panel.right - panel.left;
            let panel_height = panel.bottom - panel.top;
            let game_width = size.right - size.left;
            let game_height = size.bottom - size.top;
            let left = panel.left + (panel_width - game_width) / 2;
            let top = panel.top + (panel_height - game_height) / 2;
            Rect {
                left,
                top,
                right: left + game_width,
                bottom: top + game_height,
            }
        } else {
            panel
        };
        let visible = intersection(panel, game);
        // A region is needed only when part of the native frame is outside the
        // panel. Letterboxing needs no region; the Hub's black panel shows through.
        let clip = if native_view && visible != Some(game) {
            visible
        } else {
            None
        };
        Ok(Layout {
            panel,
            game,
            clip,
            show: visible.is_some(),
        })
    }

    fn set_rect(client: Hwnd, rect: Rect, show: bool) -> Result<(), String> {
        // SetWindowPos uses parent-client coordinates for a child window.
        // make_layout has already mapped the WebView2 viewport origin into that
        // coordinate space; no screen-coordinate or visual offset is needed here.
        let width = rect
            .right
            .checked_sub(rect.left)
            .ok_or_else(|| "The game area is outside the window's coordinate range.".to_string())?;
        let height = rect
            .bottom
            .checked_sub(rect.top)
            .ok_or_else(|| "The game area is outside the window's coordinate range.".to_string())?;
        if width < 1 || height < 1 {
            return Err("The game area is too small.".into());
        }
        // SetWindowPos ignores the geometry when SWP_SHOWWINDOW or
        // SWP_HIDEWINDOW is present. Apply the rectangle first, then change
        // visibility without activating the game behind the Hub's UI.
        let flags = SWP_NOACTIVATE | SWP_FRAMECHANGED;
        if unsafe {
            SetWindowPos(
                client,
                HWND_TOP,
                rect.left,
                rect.top,
                width,
                height,
                flags,
            )
        } == 0
        {
            return Err(failure("Couldn't place the game window"));
        }
        unsafe {
            ShowWindow(client, if show { SW_SHOWNOACTIVATE } else { SW_HIDE });
        }
        Ok(())
    }

    fn update_clip(host: Hwnd, client: Hwnd, embedded: Embedded, layout: Layout) -> Result<(), String> {
        if embedded.layout.clip == layout.clip && embedded.layout.game == layout.game {
            return Ok(());
        }
        if let Some(clip) = layout.clip {
            let mut screen = Rect::default();
            if unsafe { GetWindowRect(client, &mut screen) } == 0 {
                return Err(failure("Couldn't read the placed game window"));
            }
            // GetWindowRect is screen-relative. Convert the placed rectangle to
            // the same Hub-client space used by make_layout before computing the
            // region relative to the game window's upper-left corner.
            let mut top_left = Point {
                x: screen.left,
                y: screen.top,
            };
            let mut bottom_right = Point {
                x: screen.right,
                y: screen.bottom,
            };
            if unsafe { ScreenToClient(host, &mut top_left) } == 0
                || unsafe { ScreenToClient(host, &mut bottom_right) } == 0
            {
                return Err(failure("Couldn't convert the placed game window to Hub coordinates"));
            }
            let actual = Rect {
                left: top_left.x,
                top: top_left.y,
                right: bottom_right.x,
                bottom: bottom_right.y,
            };
            let region = unsafe {
                CreateRectRgn(
                    clip.left - actual.left,
                    clip.top - actual.top,
                    clip.right - actual.left,
                    clip.bottom - actual.top,
                )
            };
            if region == 0 {
                return Err(failure("Couldn't allocate the game crop region"));
            }
            set_region(client, region)
        } else {
            // Restore the saved original region when leaving crop mode. If the
            // game originally had none, pass NULL rather than an empty region.
            let region = if embedded.original.region != 0 {
                copy_region(embedded.original.region)?
            } else {
                0
            };
            set_region(client, region)
        }
    }

    fn restore_one(client: Hwnd, embedded: Embedded) {
        if unsafe { IsWindow(client) } == 0 {
            delete_region(embedded.original.region);
            return;
        }
        let original = embedded.original;
        if embedded.layout.clip.is_some() {
            // The crop replaced the window's region. Put a fresh copy of the
            // saved original back before returning the game to the desktop.
            let restored = if original.region != 0 {
                copy_region(original.region)
            } else {
                Ok(0)
            };
            if let Ok(region) = restored {
                let _ = set_region(client, region);
            }
        }
        delete_region(original.region);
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
        native_view: bool,
        native_width: f64,
        native_height: f64,
    ) -> Result<(), String> {
        validate(host, client, process_id)?;
        let layout = make_layout(
            x,
            y,
            width,
            height,
            scale,
            webview_origin(host),
            native_view,
            native_width,
            native_height,
        )?;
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
                    // The saved region is still the original one until the
                    // first crop is successfully applied below.
                    layout: Layout { clip: None, ..layout },
                },
            );
        }
        let embedded = map.get(&client).copied().expect("the window was just saved");

        let result = make_child(client, host)
            .and_then(|()| ensure_clip_styles(host))
            .and_then(|()| set_rect(client, layout.game, layout.show))
            .and_then(|()| update_clip(host, client, embedded, layout));
        if let Err(error) = result {
            restore_one(client, embedded);
            map.remove(&client);
            return Err(error);
        }
        if let Some(entry) = map.get_mut(&client) {
            entry.layout = layout;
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
        let layout = make_layout(
            x,
            y,
            width,
            height,
            scale,
            webview_origin(embedded.host),
            native_view,
            native_width,
            native_height,
        )?;
        let result = ensure_clip_styles(embedded.host)
            .and_then(|()| set_rect(client, layout.game, layout.show))
            .and_then(|()| update_clip(embedded.host, client, embedded, layout));
        if result.is_ok() {
            if let Some(entry) = lock().get_mut(&client) {
                entry.layout = layout;
            }
        }
        result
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
        _scale: f64,
        _native_view: bool,
        _native_width: f64,
        _native_height: f64,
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
        scale,
        native_view,
        native_width,
        native_height,
    )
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
