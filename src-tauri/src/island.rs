//! The island's own window over the desktop: always on top, no frame, no
//! taskbar button. It loads the Hub page with `?island=1`, which draws only
//! the island. The Hub opens and closes it from its own settings.

use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindowBuilder};

const ISLAND: &str = "island";

/// Opens the island window, or closes it. Called when the setting changes.
#[tauri::command]
pub fn set_island_window(app: AppHandle, open: bool) -> Result<(), String> {
    if let Some(window) = app.get_webview_window(ISLAND) {
        if !open {
            let _ = window.close();
        }
        return Ok(());
    }
    if !open {
        return Ok(());
    }
    WebviewWindowBuilder::new(&app, ISLAND, WebviewUrl::App("index.html?island=1".into()))
        .title("OasisBot Island")
        .inner_size(360.0, 96.0)
        .decorations(false)
        .transparent(true)
        .always_on_top(true)
        .skip_taskbar(true)
        .resizable(false)
        .shadow(false)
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
