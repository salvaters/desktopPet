#!/usr/bin/env python3
"""合成按键音效 wav（无采样素材时的程序化替代：噪声瞬态 + 双频衰减）。"""
import math
import os
import random
import struct
import wave

SR = 44100


def synth(path: str, dur: float, freqs: list, noise_amp: float, decay: float, vol: float) -> None:
    n = int(SR * dur)
    frames = bytearray()
    for i in range(n):
        t = i / SR
        env = math.exp(-t / decay) * min(1.0, i / (SR * 0.001))  # 1ms 起音 + 指数衰减
        s = sum(math.sin(2 * math.pi * f * t) * a for f, a in freqs)
        s += (random.random() * 2 - 1) * noise_amp
        v = int(max(-1.0, min(1.0, s * env * vol)) * 32767)
        frames += struct.pack("<h", v)
    with wave.open(path, "w") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(bytes(frames))
    print(f"{path}: {dur}s {os.path.getsize(path)}B")


out = os.path.join(os.path.dirname(__file__), "..", "src-tauri", "resources", "sounds")
os.makedirs(out, exist_ok=True)
# 按下：清脆 click（2ms 噪声瞬态 + 1.8k/3.2k 双频 12ms 衰减）
synth(os.path.join(out, "press.wav"), 0.06, [(1800, 0.30), (3200, 0.15)], 0.5, 0.012, 0.9)
# 抬起：更轻更高
synth(os.path.join(out, "release.wav"), 0.04, [(2400, 0.20)], 0.25, 0.008, 0.5)
