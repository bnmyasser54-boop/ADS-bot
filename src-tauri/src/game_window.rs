use tauri::{AppHandle, Manager};

/// The game is a native Windows window. Keeping all of the Win32 code here
/// leaves the web UI independent of it, and the browser build has a small stub.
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

    #[repr(C)]
    struct WndClassEx {
        size: u32,
        style: u32,
        proc: Option<unsafe extern "system" fn(Hwnd, u32, usize, isize) -> isize>,
        class_extra: i32,
        window_extra: i32,
        instance: Hwnd,
        icon: Hwnd,
        cursor: Hwnd,
        background: Hwnd,
        menu_name: *const u16,
        class_name: *const u16,
        small_icon: Hwnd,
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

    const WM_ACTIVATE: u32 = 0x0006;
    const WM_ERASEBKGND: u32 = 0x0014;
    const WM_ACTIVATEAPP: u32 = 0x001C;
    const WM_NCACTIVATE: u32 = 0x0086;
    const WA_ACTIVE: usize = 1;
    /// How often the embedded game is told it is still the active window.
    const ACTIVATE_EVERY: Duration = Duration::from_millis(1500);

    const RDW_INVALIDATE: u32 = 0x0001;
    const RDW_ERASE: u32 = 0x0004;
    const RDW_ALLCHILDREN: u32 = 0x0080;
    const RDW_UPDATENOW: u32 = 0x0100;
    const RDW_FRAME: u32 = 0x0400;

    const DPI_HOSTING_BEHAVIOR_INVALID: i32 = -1;
    const DPI_HOSTING_BEHAVIOR_MIXED: i32 = 1;
    const BLACK_BRUSH: i32 = 4;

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
        fn DestroyWindow(window: Hwnd) -> i32;
        fn CreateWindowExW(
            exstyle: u32,
            class_name: *const u16,
            window_name: *const u16,
            style: u32,
            x: i32,
            y: i32,
            width: i32,
            height: i32,
            parent: Hwnd,
            menu: Hwnd,
            instance: Hwnd,
            param: *mut std::ffi::c_void,
        ) -> Hwnd;
        fn DefWindowProcW(window: Hwnd, message: u32, wparam: usize, lparam: isize) -> isize;
        fn RegisterClassExW(class: *const WndClassEx) -> u16;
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
        fn SetThreadDpiAwarenessContext(context: isize) -> isize;
        fn GetWindowDpiHostingBehavior(window: Hwnd) -> i32;
        fn SetThreadDpiHostingBehavior(behavior: i32) -> i32;
        fn GetAwarenessFromDpiAwarenessContext(context: isize) -> i32;
        fn GetClientRect(window: Hwnd, rect: *mut Rect) -> i32;
        fn FillRect(dc: Hwnd, rect: *const Rect, brush: Hwnd) -> i32;
        fn InvalidateRect(window: Hwnd, rect: *const Rect, erase: i32) -> i32;
        fn RedrawWindow(window: Hwnd, rect: *const Rect, region: Hwnd, flags: u32) -> i32;
        fn PostMessageW(window: Hwnd, message: u32, wparam: usize, lparam: isize) -> i32;
        fn IsIconic(window: Hwnd) -> i32;
        fn IsZoomed(window: Hwnd) -> i32;
    }

    #[link(name = "kernel32")]
    extern "system" {
        fn GetModuleHandleW(module_name: *const u16) -> Hwnd;
    }

    #[link(name = "gdi32")]
    extern "system" {
        fn GetStockObject(object: i32) -> Hwnd;
    }

    #[derive(Clone, Copy)]
    struct Original {
        parent: Hwnd,
        style: u32,
        exstyle: u32,
        rect: Rect,
        visible: bool,
        dpi_context: isize,
    }

    #[derive(Clone, Copy)]
    struct Layout {
        /// Rectangle of the native panel in Hub-client device pixels.
        panel: Rect,
        /// Game rectangle relative to the native panel's client area.
        game: Rect,
        /// Visible Hub viewport content rectangle used to clip the panel.
        viewport: Rect,
        show: bool,
    }

    #[derive(Clone, Copy)]
    struct Embedded {
        host: Hwnd,
        process_id: u32,
        original: Original,
        /// Mixed-DPI native panel; zero until the panel has been created.
        panel: Hwnd,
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

    fn wide(text: &str) -> Vec<u16> {
        let mut result: Vec<u16> = text.encode_utf16().collect();
        result.push(0);
        result
    }

    unsafe extern "system" fn panel_proc(
        window: Hwnd,
        message: u32,
        wparam: usize,
        lparam: isize,
    ) -> isize {
        // The Hub is a transparent WebView2 window. Do not rely on the HTML
        // background showing through the native panel: paint its uncovered
        // client area explicitly so letterbox/edge pixels stay opaque black.
        if message == WM_ERASEBKGND && wparam != 0 {
            let mut client = Rect::default();
            if unsafe { GetClientRect(window, &mut client) } != 0 {
                let brush = unsafe { GetStockObject(BLACK_BRUSH) };
                if brush != 0 {
                    unsafe {
                        FillRect(wparam as Hwnd, &client, brush);
                    }
                }
            }
            return 1;
        }
        unsafe { DefWindowProcW(window, message, wparam, lparam) }
    }

    static PANEL_CLASS: OnceLock<Result<(), String>> = OnceLock::new();

    fn register_panel_class() -> Result<(), String> {
        let class_name = wide("OasisBotGamePanel");
        let instance = unsafe { GetModuleHandleW(std::ptr::null()) };
        if instance == 0 {
            return Err(failure("Couldn't get the Hub module handle"));
        }
        let background = unsafe { GetStockObject(BLACK_BRUSH) };
        if background == 0 {
            return Err(failure("Couldn't get the panel background brush"));
        }
        let wnd_class = WndClassEx {
            size: std::mem::size_of::<WndClassEx>() as u32,
            style: 0,
            proc: Some(panel_proc),
            class_extra: 0,
            window_extra: 0,
            instance,
            icon: 0,
            cursor: 0,
            background,
            menu_name: std::ptr::null(),
            class_name: class_name.as_ptr(),
            small_icon: 0,
        };
        if unsafe { RegisterClassExW(&wnd_class) } == 0 {
            return Err(failure("Couldn't register the native game panel class"));
        }
        Ok(())
    }

    fn ensure_panel_class() -> Result<(), String> {
        match PANEL_CLASS.get_or_init(register_panel_class) {
            Ok(()) => Ok(()),
            Err(error) => Err(error.clone()),
        }
    }

    /// Create a per-monitor panel whose permanent hosting behavior permits a
    /// legacy DPI-unaware child. Both thread settings are restored immediately;
    /// the panel keeps its own mixed hosting behavior after creation.
    fn create_panel(host: Hwnd, rect: Rect) -> Result<Hwnd, String> {
        ensure_panel_class()?;
        let class_name = wide("OasisBotGamePanel");
        let instance = unsafe { GetModuleHandleW(std::ptr::null()) };
        if instance == 0 {
            return Err(failure("Couldn't get the Hub module handle"));
        }
        let host_context = unsafe { GetWindowDpiAwarenessContext(host) };
        if host_context == 0 {
            return Err(failure("Couldn't read the Hub DPI context"));
        }
        let previous_hosting = unsafe { SetThreadDpiHostingBehavior(DPI_HOSTING_BEHAVIOR_MIXED) };
        if previous_hosting == DPI_HOSTING_BEHAVIOR_INVALID {
            return Err(failure("Mixed DPI hosting isn't supported by this Windows version"));
        }
        let previous_context = unsafe { SetThreadDpiAwarenessContext(host_context) };
        if previous_context == 0 {
            unsafe {
                SetThreadDpiHostingBehavior(previous_hosting);
            }
            return Err(failure("Couldn't select the Hub DPI context for the panel"));
        }
        let panel = unsafe {
            CreateWindowExW(
                WS_EX_NOACTIVATE,
                class_name.as_ptr(),
                std::ptr::null(),
                WS_CHILD | WS_CLIPSIBLINGS | WS_CLIPCHILDREN,
                rect.left,
                rect.top,
                rect.right - rect.left,
                rect.bottom - rect.top,
                host,
                0,
                instance,
                std::ptr::null_mut(),
            )
        };
        unsafe {
            SetThreadDpiAwarenessContext(previous_context);
            SetThreadDpiHostingBehavior(previous_hosting);
        }
        if panel == 0 {
            return Err(failure("Couldn't create the native game panel"));
        }
        if unsafe { GetWindowDpiHostingBehavior(panel) } != DPI_HOSTING_BEHAVIOR_MIXED {
            unsafe {
                DestroyWindow(panel);
            }
            return Err("The native game panel didn't retain mixed DPI hosting.".into());
        }
        Ok(panel)
    }

    fn destroy_panel(panel: Hwnd) {
        if panel != 0 && unsafe { IsWindow(panel) } != 0 {
            unsafe {
                DestroyWindow(panel);
            }
        }
    }

    fn ensure_panel(host: Hwnd, panel: Hwnd, rect: Rect, show: bool) -> Result<Hwnd, String> {
        let (panel, created) = if panel != 0 && unsafe { IsWindow(panel) } != 0 {
            (panel, false)
        } else {
            (create_panel(host, rect)?, true)
        };
        if let Err(error) = set_rect(panel, rect, show) {
            if created {
                destroy_panel(panel);
            }
            return Err(error);
        }
        // SetWindowPos does not always invalidate the uncovered background
        // when only the panel changes size. Request an explicit black erase.
        unsafe {
            InvalidateRect(panel, std::ptr::null(), 1);
        }
        Ok(panel)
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
            "hwnd=0x{:x} class={} parent=0x{:x} owner=0x{:x} pid={} thread={} mode={} rect={} client={} dpi={} dpi-context={} dpi-hosting={} visible={} style-visible={} style=0x{:08x} exstyle=0x{:08x}",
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
            hosting_name(unsafe { GetWindowDpiHostingBehavior(window) }),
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
        let embedded = lock().get(&client).copied();
        if let Some(embedded) = embedded {
            let _ = writeln!(
                output,
                "saved pre-embed game DPI context: {}",
                dpi_context_text(embedded.original.dpi_context)
            );
            let _ = writeln!(
                output,
                "saved panel view: panel-hub={} game-panel={} viewport-hub={} show={} panel-hwnd=0x{:x}",
                rect_text(embedded.layout.panel),
                rect_text(embedded.layout.game),
                rect_text(embedded.layout.viewport),
                embedded.layout.show,
                embedded.panel as usize,
            );
            if embedded.panel != 0 {
                let _ = writeln!(output, "game panel: {}", describe_window(embedded.panel));
            }
        }
        let order = child_z_order(host);
        let _ = writeln!(output, "host children (top first): {}", order.len());
        for (index, child) in order.iter().enumerate() {
            let class = class_name(*child);
            let role = if embedded.map(|entry| entry.panel) == Some(*child) {
                " GAME PANEL"
            } else if *child == client {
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
        if let Some(entry) = embedded {
            if entry.panel != 0 {
                let panel_order = child_z_order(entry.panel);
                let _ = writeln!(
                    output,
                    "game panel children (top first): {}",
                    panel_order.len()
                );
                for (index, child) in panel_order.iter().enumerate() {
                    let _ = writeln!(
                        output,
                        "  {index}: hwnd=0x{:x} class={}{} rect={}",
                        *child as usize,
                        class_name(*child),
                        if *child == client { " GAME" } else { "" },
                        window_rect(*child),
                    );
                }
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

    fn host_client_rect(host: Hwnd) -> Result<Rect, String> {
        let mut rect = Rect::default();
        if unsafe { GetClientRect(host, &mut rect) } == 0 {
            Err(failure("Couldn't read the Hub client area"))
        } else {
            Ok(rect)
        }
    }

    /// Calculate a visible native panel and the game relative to it, all in
    /// Hub-client device pixels. The panel covers the visible viewport, not
    /// just the game frame: its black background therefore paints every
    /// letterbox and uncovered pixel instead of relying on transparent WebView2
    /// CSS. Native mode keeps the game at its entered size; Windows clips the
    /// game child to that panel, including when the viewport is scrolled.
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
        let mut viewport = scaled_rect(viewport_x, viewport_y, viewport_width, viewport_height, scale)?;
        viewport.left += origin.x;
        viewport.top += origin.y;
        viewport.right += origin.x;
        viewport.bottom += origin.y;

        // The black panel is the visible viewport, not the visible game frame.
        // If the frame is outside the viewport, the game is merely clipped by
        // this panel; the panel stays visible and opaque black. If the viewport
        // itself is outside the Hub client, both native windows are hidden.
        let visible_viewport = intersection(viewport, host_client);
        let panel = visible_viewport.unwrap_or(viewport);
        let panel_width = panel.right - panel.left;
        let panel_height = panel.bottom - panel.top;
        let panel_local = Rect {
            left: 0,
            top: 0,
            right: panel_width,
            bottom: panel_height,
        };
        let game = if native_view {
            let size = scaled_rect(0.0, 0.0, native_width, native_height, scale)?;
            let game_width = size.right - size.left;
            let game_height = size.bottom - size.top;
            let left = frame.left - panel.left;
            let top = frame.top - panel.top;
            let right = left
                .checked_add(game_width)
                .ok_or_else(|| "The game area is outside the window's coordinate range.".to_string())?;
            let bottom = top
                .checked_add(game_height)
                .ok_or_else(|| "The game area is outside the window's coordinate range.".to_string())?;
            Rect {
                left,
                top,
                right,
                bottom,
            }
        } else {
            panel_local
        };
        Ok(Layout {
            panel,
            game,
            viewport,
            show: visible_viewport.is_some(),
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

    fn restore_one(client: Hwnd, embedded: Embedded) {
        if unsafe { IsWindow(client) } == 0 {
            destroy_panel(embedded.panel);
            return;
        }
        let original = embedded.original;
        unsafe {
            // Reparent before destroying the mixed-DPI panel. When returning to
            // the desktop, SetParent must happen before the popup style is restored.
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
        if embedded.panel != original.parent {
            destroy_panel(embedded.panel);
        }
    }

    /// Silkroad decides whether it is the active window from WM_ACTIVATE. A
    /// child window never gets that message again once it is embedded, so the
    /// game kept the "inactive" state it got when the Hub took the foreground:
    /// its sound stopped and the renderer was throttled. Post the activation it
    /// would have got as a top-level window, so it keeps playing inside the Hub.
    fn keep_active(client: Hwnd) {
        unsafe {
            PostMessageW(client, WM_ACTIVATEAPP, 1, 0);
            PostMessageW(client, WM_NCACTIVATE, 1, 0);
            PostMessageW(client, WM_ACTIVATE, WA_ACTIVE, 0);
        }
    }

    static ACTIVATOR: OnceLock<()> = OnceLock::new();

    /// One activation is not always enough: a client that mutes itself again
    /// later (or that was busy when the first message came) would stay silent
    /// for as long as it lives in the Hub, because Windows never sends a child
    /// window another WM_ACTIVATE. A quiet thread repeats the activation for
    /// every embedded game that is on screen: three posted messages, and a
    /// hidden window is left alone.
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

    /// Ask the Hub and its WebView2 to paint again once the native child window
    /// that covered them is gone. Without it the WebView2 keeps the old frame
    /// for the uncovered rectangle, and the transparent Hub shows the desktop
    /// through it until the page happens to repaint by itself.
    fn redraw_host(host: Hwnd) {
        unsafe {
            RedrawWindow(
                host,
                std::ptr::null(),
                0,
                RDW_INVALIDATE | RDW_ERASE | RDW_ALLCHILDREN | RDW_UPDATENOW | RDW_FRAME,
            );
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
                    panel: 0,
                    layout,
                },
            );
        }
        let embedded = map.get(&client).copied().expect("the window was just saved");
        let panel = match ensure_panel(host, embedded.panel, layout.panel, layout.show) {
            Ok(panel) => panel,
            Err(error) => {
                restore_one(client, embedded);
                map.remove(&client);
                return Err(error);
            }
        };
        let embedded = Embedded { panel, ..embedded };

        let result = make_child(client, panel)
            .and_then(|()| ensure_clip_styles(host))
            .and_then(|()| ensure_clip_styles(panel))
            .and_then(|()| set_rect(client, layout.game, layout.show));
        if let Err(error) = result {
            restore_one(client, embedded);
            map.remove(&client);
            return Err(error);
        }
        if let Some(entry) = map.get_mut(&client) {
            entry.panel = panel;
            entry.layout = layout;
        }
        if layout.show {
            keep_active(client);
            ensure_activator();
        }

        // Only the active account's game stays inside the hub. The others keep
        // their saved state and are hidden, not destroyed or left on the desktop.
        let others: Vec<Hwnd> = map.keys().copied().filter(|other| *other != client).collect();
        for other in others {
            if let Some(other_embedded) = map.get(&other).copied() {
                unsafe {
                    ShowWindow(other, SW_HIDE);
                    if other_embedded.panel != 0 {
                        ShowWindow(other_embedded.panel, SW_HIDE);
                    }
                }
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
            if let Some(removed) = lock().remove(&client) {
                destroy_panel(removed.panel);
            }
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
        let panel = ensure_panel(embedded.host, embedded.panel, layout.panel, layout.show)?;
        let embedded = Embedded { panel, ..embedded };
        if unsafe { GetParent(client) } != panel {
            if let Err(error) = make_child(client, panel) {
                restore_one(client, embedded);
                lock().remove(&client);
                return Err(error);
            }
        }
        if let Some(entry) = lock().get_mut(&client) {
            entry.panel = panel;
        }
        let was_visible = unsafe { IsWindowVisible(client) } != 0;
        let result = ensure_clip_styles(embedded.host)
            .and_then(|()| ensure_clip_styles(panel))
            .and_then(|()| set_rect(client, layout.game, layout.show));
        if result.is_ok() {
            if let Some(entry) = lock().get_mut(&client) {
                entry.layout = layout;
            }
            if layout.show && !was_visible {
                keep_active(client);
            }
        }
        result
    }

    /// Takes the game back out of the Hub: it becomes a normal window again,
    /// then stays hidden unless `show` asks for it on the desktop. Every change
    /// the embed made is undone and the panel is destroyed, so the Hub's window
    /// tree is exactly what it was before the game was put in it.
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
        if unsafe { IsWindow(embedded.host) } != 0 {
            redraw_host(embedded.host);
        }
    }

    /// Hides the game of an account that isn't in front, without touching the
    /// saved state of the window that is embedded right now.
    pub fn hide(client: Hwnd, process_id: u32) {
        let embedded = lock().get(&client).copied();
        let panel = embedded.map(|entry| entry.panel).unwrap_or(0);
        let host = embedded.map(|entry| entry.host).unwrap_or(0);
        if let Some(entry) = embedded {
            if entry.process_id != process_id {
                return;
            }
        }
        if unsafe { IsWindow(client) } != 0 {
            let mut owner = 0;
            unsafe {
                GetWindowThreadProcessId(client, &mut owner);
            }
            // A stale HWND can be reused by another process. Never hide an
            // unrelated top-level window just because the bridge sent its handle.
            if owner != process_id {
                return;
            }
            unsafe {
                // This is also required after a failed embed removed the saved
                // state: never leave a top-level game over the Hub or desktop.
                ShowWindow(client, SW_HIDE);
                let parent = GetParent(client);
                if panel == 0 && parent != 0 && class_name(parent) == "OasisBotGamePanel" {
                    ShowWindow(parent, SW_HIDE);
                }
            }
        }
        // Hide the black panel even if the game HWND was already destroyed.
        if panel != 0 && unsafe { IsWindow(panel) } != 0 {
            unsafe {
                ShowWindow(panel, SW_HIDE);
            }
        }
        // The panel covered part of the WebView2; make the Hub paint that
        // rectangle again, or the transparent window shows the desktop there.
        if host != 0 && unsafe { IsWindow(host) } != 0 {
            redraw_host(host);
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

/// Called before the tray quit or the event loop exits, so a child window never
/// takes the game process down with the hub's window.
pub fn restore_all() {
    imp::restore_all();
}
