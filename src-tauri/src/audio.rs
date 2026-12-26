//! Native Hub audio playback.
//!
//! The web view is not a reliable audio output device in every elevated
//! WebView2 installation. On Windows the Hub therefore hands the selected
//! bytes to the Windows multimedia API instead of relying on HTMLAudioElement.
//! Browser builds keep using their existing HTML audio path.

#[cfg(windows)]
mod imp {
    use base64::{engine::general_purpose::STANDARD, Engine as _};
    use std::{
        collections::HashMap,
        ffi::{c_void, OsStr},
        fs,
        path::{Path, PathBuf},
        sync::{
            atomic::{AtomicU64, Ordering},
            Mutex, OnceLock,
        },
        thread,
        time::Duration,
    };

    #[link(name = "winmm")]
    extern "system" {
        fn mciSendStringW(
            command: *const u16,
            return_string: *mut u16,
            return_length: u32,
            callback: *mut c_void,
        ) -> u32;
        fn mciGetErrorStringW(error: u32, string: *mut u16, length: u32) -> i32;
    }

    struct ActiveSound {
        alias: String,
        path: PathBuf,
    }

    fn active() -> &'static Mutex<HashMap<String, ActiveSound>> {
        static ACTIVE: OnceLock<Mutex<HashMap<String, ActiveSound>>> = OnceLock::new();
        ACTIVE.get_or_init(|| Mutex::new(HashMap::new()))
    }

    fn next_id() -> u64 {
        static NEXT: AtomicU64 = AtomicU64::new(1);
        NEXT.fetch_add(1, Ordering::Relaxed)
    }

    fn wide(value: &str) -> Vec<u16> {
        value.encode_utf16().chain(std::iter::once(0)).collect()
    }

    fn error_text(error: u32) -> String {
        let mut buffer = [0u16; 512];
        let ok = unsafe {
            mciGetErrorStringW(error, buffer.as_mut_ptr(), buffer.len() as u32)
        };
        if ok == 0 {
            return format!("Windows audio error {error}");
        }
        let length = buffer.iter().position(|character| *character == 0).unwrap_or(buffer.len());
        String::from_utf16_lossy(&buffer[..length])
    }

    /// Sends one MCI command. Output is only requested for status commands.
    fn mci(command: &str, output: bool) -> Result<String, String> {
        let command = wide(command);
        let mut buffer = [0u16; 512];
        let (return_string, return_length) = if output {
            (buffer.as_mut_ptr(), buffer.len() as u32)
        } else {
            (std::ptr::null_mut(), 0)
        };
        let result = unsafe {
            mciSendStringW(
                command.as_ptr(),
                return_string,
                return_length,
                std::ptr::null_mut(),
            )
        };
        if result != 0 {
            return Err(error_text(result));
        }
        if !output {
            return Ok(String::new());
        }
        let length = buffer.iter().position(|character| *character == 0).unwrap_or(buffer.len());
        Ok(String::from_utf16_lossy(&buffer[..length]).trim().to_string())
    }

    fn close_parts(alias: &str, path: &Path) {
        let _ = mci(&format!("stop {alias}"), false);
        let _ = mci(&format!("close {alias}"), false);
        let _ = fs::remove_file(path);
    }

    fn extension(file_name: &str, mime_type: &str) -> String {
        let from_name = Path::new(file_name)
            .extension()
            .and_then(OsStr::to_str)
            .unwrap_or("");
        let source = if from_name.is_empty() { mime_type } else { from_name };
        let source = source.to_ascii_lowercase();
        let candidate = match source.as_str() {
            "audio/mpeg" | "audio/mp3" => "mp3",
            "audio/wav" | "audio/x-wav" | "audio/wave" => "wav",
            "audio/ogg" => "ogg",
            "audio/mp4" | "audio/x-m4a" => "m4a",
            "audio/aac" => "aac",
            "audio/flac" => "flac",
            _ => source.rsplit('.').next().unwrap_or("wav"),
        };
        let extension: String = candidate
            .chars()
            .filter(|character| character.is_ascii_alphanumeric())
            .collect();
        if extension.is_empty() || extension.len() > 10 {
            "wav".to_string()
        } else {
            extension
        }
    }

    fn open(alias: &str, path: &Path, extension: &str) -> Result<(), String> {
        let quoted = format!("\"{}\"", path.to_string_lossy());
        let mut result = mci(&format!("open {quoted} alias {alias}"), false);
        if result.is_err() {
            let device = match extension {
                "wav" => Some("waveaudio"),
                "mp3" => Some("mpegvideo"),
                _ => None,
            };
            if let Some(device) = device {
                let _ = mci(&format!("close {alias}"), false);
                result = mci(
                    &format!("open {quoted} type {device} alias {alias}"),
                    false,
                );
            }
        }
        result.map(|_| ()).map_err(|error| {
            close_parts(alias, path);
            format!("Windows could not open the selected sound: {error}")
        })
    }

    pub fn play(
        audio_data: String,
        file_name: String,
        mime_type: String,
        volume: u32,
        playback_id: String,
    ) -> Result<(), String> {
        // A repeated Test replaces its previous native playback instead of
        // leaving two sounds fighting over the same output device.
        stop(&playback_id);

        let bytes = STANDARD
            .decode(audio_data)
            .map_err(|error| format!("The selected sound could not be read: {error}"))?;
        if bytes.is_empty() {
            return Err("The selected sound is empty".to_string());
        }

        let id = next_id();
        let extension = extension(&file_name, &mime_type);
        let path = std::env::temp_dir().join(format!(
            "oasisbot-hub-{}-{id}.{extension}",
            std::process::id()
        ));
        fs::write(&path, bytes)
            .map_err(|error| format!("Could not prepare the selected sound: {error}"))?;
        let alias = format!("oasis_hub_{id}");

        if let Err(error) = open(&alias, &path, &extension) {
            let _ = fs::remove_file(&path);
            return Err(error);
        }
        // MCI volume is 0..1000, while the Hub slider is 0..100.
        if let Err(error) = mci(
            &format!("setaudio {alias} volume to {}", volume.min(100) * 10),
            false,
        ) {
            close_parts(&alias, &path);
            return Err(format!("Windows could not set the sound volume: {error}"));
        }
        if let Err(error) = mci(&format!("play {alias}"), false) {
            close_parts(&alias, &path);
            return Err(format!("Windows could not play the selected sound: {error}"));
        }

        active()
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
            .insert(
                playback_id.clone(),
                ActiveSound {
                    alias: alias.clone(),
                    path: path.clone(),
                },
            );

        // MCI play is asynchronous. Poll its mode and release the temporary
        // file and device alias when the sound finishes or is stopped.
        thread::spawn(move || {
            thread::sleep(Duration::from_millis(100));
            loop {
                let mode = mci(&format!("status {alias} mode"), true).unwrap_or_default();
                if mode != "playing" && mode != "paused" {
                    break;
                }
                thread::sleep(Duration::from_millis(100));
            }
            close_parts(&alias, &path);
            let mut sounds = active()
                .lock()
                .unwrap_or_else(|poisoned| poisoned.into_inner());
            if sounds.get(&playback_id).map(|sound| &sound.alias) == Some(&alias) {
                sounds.remove(&playback_id);
            }
        });
        Ok(())
    }

    pub fn stop(playback_id: &str) {
        let sound = active()
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
            .remove(playback_id);
        if let Some(sound) = sound {
            close_parts(&sound.alias, &sound.path);
        }
    }

    pub fn set_volume(playback_id: &str, volume: u32) -> Result<(), String> {
        let alias = active()
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
            .get(playback_id)
            .map(|sound| sound.alias.clone());
        if let Some(alias) = alias {
            mci(
                &format!("setaudio {alias} volume to {}", volume.min(100) * 10),
                false,
            )?;
        }
        Ok(())
    }
}

#[cfg(not(windows))]
mod imp {
    pub fn play(
        _audio_data: String,
        _file_name: String,
        _mime_type: String,
        _volume: u32,
        _playback_id: String,
    ) -> Result<(), String> {
        Err("Native Hub audio is only available on Windows".to_string())
    }

    pub fn stop(_playback_id: &str) {}

    pub fn set_volume(_playback_id: &str, _volume: u32) -> Result<(), String> {
        Ok(())
    }
}

pub fn play(
    audio_data: String,
    file_name: String,
    mime_type: String,
    volume: u32,
    playback_id: String,
) -> Result<(), String> {
    imp::play(audio_data, file_name, mime_type, volume, playback_id)
}

pub fn stop(playback_id: &str) {
    imp::stop(playback_id);
}

pub fn set_volume(playback_id: &str, volume: u32) -> Result<(), String> {
    imp::set_volume(playback_id, volume)
}
