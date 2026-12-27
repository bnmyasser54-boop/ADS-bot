//! The island's own window over the desktop: always on top, no frame, no
//! taskbar button. It loads the Hub page with `?island=1`, which draws only
//! the island. The Hub opens and closes it from its own settings.

use serde::Serialize;
use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindowBuilder};

const ISLAND: &str = "island";

/// Opens the island window, or closes it. Called when the setting changes.
///
/// Async, so it runs off the main thread: building a webview window on the
/// main thread would block the Hub window that is still opening.
#[tauri::command]
pub async fn set_island_window(app: AppHandle, open: bool) -> Result<(), String> {
    if let Some(window) = app.get_webview_window(ISLAND) {
        if !open {
            // Destroy, not close: the tray plugin turns a close into a hide,
            // and a hidden island window would never come back.
            let _ = window.destroy();
        } else {
            let _ = window.show();
        }
        return Ok(());
    }
    if !open {
        return Ok(());
    }
    // WebView2 keeps one environment per set of browser arguments. A window
    // built with different arguments than the Hub fails with "not in the
    // correct state", so the island uses exactly the Hub's arguments.
    let browser_args = app
        .config()
        .app
        .windows
        .iter()
        .find(|window| window.label == "main")
        .and_then(|window| window.additional_browser_args.clone());

    // The page tells the island apart by the window's label, not the URL.
    let mut builder = WebviewWindowBuilder::new(&app, ISLAND, WebviewUrl::App("index.html".into()))
        .title("OasisBot Island")
        .inner_size(440.0, 120.0)
        .decorations(false)
        .transparent(true)
        .always_on_top(true)
        .skip_taskbar(true)
        .resizable(false)
        .shadow(false);
    if let Some(args) = browser_args {
        builder = builder.additional_browser_args(&args);
    }
    builder
        .build()
        .map_err(|error| format!("The island window couldn't open: {error}"))?;
    Ok(())
}

/// Moves the island window while it is dragged on the desktop.
#[tauri::command]
pub fn move_island_window(app: AppHandle, x: f64, y: f64) -> Result<(), String> {
    if let Some(window) = app.get_webview_window(ISLAND) {
        window
            .set_position(tauri::LogicalPosition::new(x, y))
            .map_err(|error| error.to_string())?;
    }
    Ok(())
}

/// Sizes the island window to what the island draws, so the window never
/// covers the desktop with empty space.
#[tauri::command]
pub fn resize_island_window(app: AppHandle, width: f64, height: f64) -> Result<(), String> {
    if let Some(window) = app.get_webview_window(ISLAND) {
        window
            .set_size(tauri::LogicalSize::new(width.max(120.0), height.max(40.0)))
            .map_err(|error| error.to_string())?;
    }
    Ok(())
}

#[derive(Serialize)]
pub struct HubRect {
    x: f64,
    y: f64,
    width: f64,
    height: f64,
}

/// Where the Hub window is on screen, in the same units the page uses, so the
/// island can sit on it (top centre, a corner, or where it was dragged).
#[tauri::command]
pub fn hub_window_rect(app: AppHandle) -> Result<HubRect, String> {
    let window = app
        .get_webview_window("main")
        .ok_or_else(|| "The Hub window isn't open.".to_string())?;
    let scale = window.scale_factor().map_err(|error| error.to_string())?;
    let position = window.outer_position().map_err(|error| error.to_string())?;
    let size = window.inner_size().map_err(|error| error.to_string())?;
    let scale = if scale > 0.0 { scale } else { 1.0 };
    Ok(HubRect {
        x: position.x as f64 / scale,
        y: position.y as f64 / scale,
        width: size.width as f64 / scale,
        height: size.height as f64 / scale,
    })
}
