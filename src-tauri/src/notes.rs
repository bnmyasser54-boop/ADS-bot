//! The assistant's notes in a small always-on-top window of their own, so they
//! stay visible over the embedded game window too. It loads the Hub page with
//! the window label "notes" and draws only the notes.

use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindowBuilder};

const NOTES: &str = "notes";
const NOTES_WIDTH: f64 = 420.0;

/// Opens the notes window, or closes it. Called when the setting changes.
///
/// Async, so building the webview window runs off the main thread.
#[tauri::command]
pub async fn set_notes_window(app: AppHandle, open: bool) -> Result<(), String> {
    if let Some(window) = app.get_webview_window(NOTES) {
        if !open {
            // Destroy, not close: the tray plugin turns a close into a hide.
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
    // correct state", so the notes window uses exactly the Hub's arguments.
    let browser_args = app
        .config()
        .app
        .windows
        .iter()
        .find(|window| window.label == "main")
        .and_then(|window| window.additional_browser_args.clone());

    let mut builder = WebviewWindowBuilder::new(&app, NOTES, WebviewUrl::App("index.html".into()))
        .title("OasisBot Notes")
        .inner_size(NOTES_WIDTH, 120.0)
        .decorations(false)
        .transparent(true)
        .always_on_top(true)
        .skip_taskbar(true)
        .resizable(false)
        .shadow(false);
    if let Some(args) = browser_args {
        builder = builder.additional_browser_args(&args);
    }
    let window = builder
        .build()
        .map_err(|error| format!("The notes window couldn't open: {error}"))?;

    // Just under the Hub window's top-right corner, where a notification belongs.
    if let Some(hub) = app.get_webview_window("main") {
        if let (Ok(position), Ok(size)) = (hub.outer_position(), hub.inner_size()) {
            let scale = hub.scale_factor().unwrap_or(1.0);
            let scale = if scale > 0.0 { scale } else { 1.0 };
            let x = position.x as f64 / scale + size.width as f64 / scale - NOTES_WIDTH - 16.0;
            let y = position.y as f64 / scale + 64.0;
            let _ = window.set_position(tauri::LogicalPosition::new(x.max(0.0), y.max(0.0)));
        }
    }
    let _ = window.hide();
    Ok(())
}

/// Sizes the notes window to the notes it shows; hides it while there are none.
#[tauri::command]
pub fn resize_notes_window(app: AppHandle, width: f64, height: f64) -> Result<(), String> {
    if let Some(window) = app.get_webview_window(NOTES) {
        if height < 24.0 {
            let _ = window.hide();
        } else {
            let _ = window.set_size(tauri::LogicalSize::new(width.max(160.0), height));
            let _ = window.show();
        }
    }
    Ok(())
}
