//! Native Hub audio playback.
//!
//! The web view is not a reliable audio output device in every elevated
//! WebView2 installation. On Windows the Hub therefore hands the selected
//! bytes to a native WASAPI output stream instead of relying on
//! HTMLAudioElement. Browser builds keep using their existing HTML audio path.

#[cfg(windows)]
mod imp {
    use base64::{engine::general_purpose::STANDARD, Engine as _};
    use rodio::{Decoder, OutputStream, OutputStreamHandle, Sink};
    use std::{
        collections::HashMap,
        io::Cursor,
        sync::{
            mpsc::{self, Receiver, RecvTimeoutError, Sender},
            Mutex, OnceLock,
        },
        thread,
        time::Duration,
    };

    type Reply = Sender<Result<(), String>>;

    enum Command {
        Play {
            playback_id: String,
            audio_data: String,
            volume: u32,
            reply: Reply,
        },
        Stop {
            playback_id: String,
            reply: Reply,
        },
        SetVolume {
            playback_id: String,
            volume: u32,
            reply: Reply,
        },
    }

    struct Engine {
        // OutputStream must stay alive for as long as its sinks are playing.
        _stream: OutputStream,
        handle: OutputStreamHandle,
        active: HashMap<String, Sink>,
    }

    fn decode_audio(audio_data: &str) -> Result<Vec<u8>, String> {
        let bytes = STANDARD
            .decode(audio_data)
            .map_err(|error| format!("The selected sound could not be read: {error}"))?;
        if bytes.is_empty() {
            return Err("The selected sound is empty".to_string());
        }
        Ok(bytes)
    }

    fn stop_in_engine(engine: &mut Option<Engine>, playback_id: &str) {
        if let Some(engine) = engine {
            if let Some(sink) = engine.active.remove(playback_id) {
                sink.stop();
            }
        }
    }

    fn play_in_engine(
        engine: &mut Option<Engine>,
        playback_id: String,
        audio_data: String,
        volume: u32,
    ) -> Result<(), String> {
        if volume == 0 {
            stop_in_engine(engine, &playback_id);
            return Ok(());
        }

        let bytes = decode_audio(&audio_data)?;
        if engine.is_none() {
            let (stream, handle) = OutputStream::try_default().map_err(|error| {
                format!("Windows could not open an audio output device: {error}")
            })?;
            *engine = Some(Engine {
                _stream: stream,
                handle,
                active: HashMap::new(),
            });
        }
        let engine = engine.as_mut().expect("audio engine was initialized");

        // Decode before replacing an existing sound so a bad new selection
        // does not unnecessarily stop a sound that is already playing.
        let decoder = Decoder::new(Cursor::new(bytes))
            .map_err(|error| format!("The selected sound could not be decoded: {error}"))?;
        let sink = Sink::try_new(&engine.handle)
            .map_err(|error| format!("Windows could not start the selected sound: {error}"))?;
        sink.set_volume(volume.min(100) as f32 / 100.0);
        if let Some(previous) = engine.active.remove(&playback_id) {
            previous.stop();
        }
        sink.append(decoder);
        engine.active.insert(playback_id, sink);
        Ok(())
    }

    fn set_volume_in_engine(
        engine: &mut Option<Engine>,
        playback_id: &str,
        volume: u32,
    ) -> Result<(), String> {
        if let Some(engine) = engine {
            if let Some(sink) = engine.active.get(playback_id) {
                sink.set_volume(volume.min(100) as f32 / 100.0);
            }
        }
        Ok(())
    }

    fn engine_main(receiver: Receiver<Command>) {
        let mut engine: Option<Engine> = None;
        loop {
            // Rodio sinks report when their last source has ended. Pruning on
            // the engine thread avoids retaining completed alert sounds.
            if let Some(engine) = &mut engine {
                engine.active.retain(|_, sink| !sink.empty());
            }

            match receiver.recv_timeout(Duration::from_millis(50)) {
                Ok(command) => {
                    let (reply, result) = match command {
                        Command::Play {
                            playback_id,
                            audio_data,
                            volume,
                            reply,
                        } => (
                            reply,
                            play_in_engine(&mut engine, playback_id, audio_data, volume),
                        ),
                        Command::Stop { playback_id, reply } => {
                            stop_in_engine(&mut engine, &playback_id);
                            (reply, Ok(()))
                        }
                        Command::SetVolume {
                            playback_id,
                            volume,
                            reply,
                        } => (
                            reply,
                            set_volume_in_engine(&mut engine, &playback_id, volume),
                        ),
                    };
                    let _ = reply.send(result);
                }
                Err(RecvTimeoutError::Timeout) => {}
                Err(RecvTimeoutError::Disconnected) => break,
            }
        }
    }

    fn sender() -> Result<Sender<Command>, String> {
        static ENGINE: OnceLock<Result<Mutex<Sender<Command>>, String>> = OnceLock::new();
        let result = ENGINE.get_or_init(|| {
            let (sender, receiver) = mpsc::channel();
            match thread::Builder::new()
                .name("oasisbot-hub-audio".to_string())
                .spawn(move || engine_main(receiver))
            {
                Ok(_) => Ok(Mutex::new(sender)),
                Err(error) => Err(format!("Could not start Windows audio: {error}")),
            }
        });
        match result {
            Ok(sender) => Ok(sender
                .lock()
                .unwrap_or_else(|poisoned| poisoned.into_inner())
                .clone()),
            Err(error) => Err(error.clone()),
        }
    }

    fn request(make_command: impl FnOnce(Reply) -> Command) -> Result<(), String> {
        let (reply, receiver) = mpsc::channel();
        sender()?
            .send(make_command(reply))
            .map_err(|_| "The Windows audio engine stopped".to_string())?;
        receiver
            .recv()
            .map_err(|_| "The Windows audio engine stopped".to_string())?
    }

    pub fn play(
        audio_data: String,
        _file_name: String,
        _mime_type: String,
        volume: u32,
        playback_id: String,
    ) -> Result<(), String> {
        request(|reply| Command::Play {
            playback_id,
            audio_data,
            volume,
            reply,
        })
    }

    pub fn stop(playback_id: &str) {
        let _ = request(|reply| Command::Stop {
            playback_id: playback_id.to_string(),
            reply,
        });
    }

    pub fn set_volume(playback_id: &str, volume: u32) -> Result<(), String> {
        request(|reply| Command::SetVolume {
            playback_id: playback_id.to_string(),
            volume,
            reply,
        })
    }

    #[cfg(test)]
    mod tests {
        use super::{decode_audio, Cursor, Decoder, STANDARD};
        use base64::Engine as _;

        fn pcm_wav() -> Vec<u8> {
            let mut bytes = Vec::new();
            bytes.extend_from_slice(b"RIFF");
            bytes.extend_from_slice(&38u32.to_le_bytes());
            bytes.extend_from_slice(b"WAVE");
            bytes.extend_from_slice(b"fmt ");
            bytes.extend_from_slice(&16u32.to_le_bytes());
            bytes.extend_from_slice(&1u16.to_le_bytes());
            bytes.extend_from_slice(&1u16.to_le_bytes());
            bytes.extend_from_slice(&8_000u32.to_le_bytes());
            bytes.extend_from_slice(&16_000u32.to_le_bytes());
            bytes.extend_from_slice(&2u16.to_le_bytes());
            bytes.extend_from_slice(&16u16.to_le_bytes());
            bytes.extend_from_slice(b"data");
            bytes.extend_from_slice(&2u32.to_le_bytes());
            bytes.extend_from_slice(&1_000i16.to_le_bytes());
            bytes
        }

        #[test]
        fn decodes_selected_pcm_wav() {
            let encoded = STANDARD.encode(pcm_wav());
            let bytes = decode_audio(&encoded).unwrap();
            assert!(Decoder::new(Cursor::new(bytes)).is_ok());
        }

        #[test]
        fn rejects_invalid_audio_data() {
            assert!(decode_audio("not base64").is_err());
            assert!(decode_audio("").is_err());
        }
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
    imp::stop(playback_id)
}

pub fn set_volume(playback_id: &str, volume: u32) -> Result<(), String> {
    imp::set_volume(playback_id, volume)
}
