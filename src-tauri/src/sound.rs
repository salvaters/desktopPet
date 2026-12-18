//! 按键音效：独立音频线程（持有音频设备），输入线程通过 channel 投递事件。
//!
//! 音色为程序化合成的 click（scripts/make_sounds.py），随应用编译内嵌。

use rodio::OutputStreamBuilder;
use std::io::Cursor;
use std::sync::mpsc::{channel, Sender};
use tauri::{AppHandle, Manager};

const PRESS_WAV: &[u8] = include_bytes!("../resources/sounds/press.wav");
const RELEASE_WAV: &[u8] = include_bytes!("../resources/sounds/release.wav");

pub enum SoundMsg {
    Press,
    Release,
    SetEnabled(bool),
    SetVolume(f32),
}

pub struct SoundHandle(pub Sender<SoundMsg>);

pub fn init(app: &AppHandle) -> Result<(), String> {
    let (tx, rx) = channel::<SoundMsg>();
    std::thread::spawn(move || {
        let Ok(builder) = OutputStreamBuilder::from_default_device() else {
            eprintln!("[sound] 无可用音频设备，音效不可用");
            while rx.recv().is_ok() {} // 持续消费避免发送端阻塞
            return;
        };
        let Ok(mut stream) = builder.open_stream_or_fallback() else {
            eprintln!("[sound] 音频流打开失败，音效不可用");
            while rx.recv().is_ok() {}
            return;
        };
        stream.log_on_drop(false);
        let mut enabled = false;
        let mut volume = 0.6f32;
        while let Ok(msg) = rx.recv() {
            match msg {
                SoundMsg::SetEnabled(v) => enabled = v,
                SoundMsg::SetVolume(v) => volume = v.clamp(0.0, 1.0),
                SoundMsg::Press => play(&stream, PRESS_WAV, enabled, volume),
                SoundMsg::Release => play(&stream, RELEASE_WAV, enabled, volume),
            }
        }
    });
    app.manage(SoundHandle(tx));
    Ok(())
}

fn play(stream: &rodio::OutputStream, data: &'static [u8], enabled: bool, volume: f32) {
    if !enabled {
        return;
    }
    let Ok(sink) = rodio::play(stream.mixer(), Cursor::new(data)) else {
        return;
    };
    sink.set_volume(volume);
    sink.detach(); // 播完自动回收
}

/// 键盘按下（input.rs 的按键边沿调用；关闭时线程内直接丢弃，零开销）
pub fn press(app: &AppHandle) {
    if let Some(h) = app.try_state::<SoundHandle>() {
        let _ = h.0.send(SoundMsg::Press);
    }
}

pub fn release(app: &AppHandle) {
    if let Some(h) = app.try_state::<SoundHandle>() {
        let _ = h.0.send(SoundMsg::Release);
    }
}

pub fn set_enabled(app: &AppHandle, v: bool) {
    if let Some(h) = app.try_state::<SoundHandle>() {
        let _ = h.0.send(SoundMsg::SetEnabled(v));
    }
}

pub fn set_volume(app: &AppHandle, v: f64) {
    if let Some(h) = app.try_state::<SoundHandle>() {
        let _ = h.0.send(SoundMsg::SetVolume(v as f32));
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use rodio::Decoder;

    #[test]
    fn wav_assets_decode() {
        assert!(Decoder::new(Cursor::new(PRESS_WAV)).is_ok());
        assert!(Decoder::new(Cursor::new(RELEASE_WAV)).is_ok());
    }
}