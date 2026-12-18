#!/usr/bin/env python3
"""生成桌宠默认图标（纯标准库，无第三方依赖）。"""
import zlib
import struct
import math

S = 1024


def make_png(path: str) -> None:
    head_c = S * 0.5
    head_y = S * 0.55
    head_r = S * 0.38

    def in_circle(x, y, cx, cy, r):
        return (x - cx) ** 2 + (y - cy) ** 2 <= r * r

    def pixel(x, y):
        if not in_circle(x, y, head_c, head_y, head_r):
            return (0, 0, 0, 0)
        # 头部：暖橙色 + 轻微径向渐变
        d = math.hypot(x - head_c, y - head_y) / head_r
        base = (int(255 - 45 * d), int(176 - 40 * d), int(77 - 25 * d), 255)
        # 眼睛
        eye_y = head_y - head_r * 0.12
        for ex in (head_c - head_r * 0.38, head_c + head_r * 0.38):
            if in_circle(x, y, ex, eye_y, head_r * 0.11):
                return (45, 42, 52, 255)
        # 眼睛高光
        for ex in (head_c - head_r * 0.42, head_c + head_r * 0.34):
            if in_circle(x, y, ex, eye_y - head_r * 0.05, head_r * 0.03):
                return (240, 240, 245, 255)
        # 腮红
        for bx in (head_c - head_r * 0.62, head_c + head_r * 0.62):
            if in_circle(x, y, bx, head_y + head_r * 0.08, head_r * 0.09):
                return (255, 138, 118, 200)
        # 嘴（下半圆 = 微笑）
        mouth_y = head_y + head_r * 0.28
        if in_circle(x, y, head_c, mouth_y, head_r * 0.14) and y >= mouth_y:
            return (122, 62, 58, 255)
        return base

    raw = bytearray()
    for y in range(S):
        raw.append(0)  # PNG filter type: None
        for x in range(S):
            raw.extend(pixel(x, y))

    def chunk(tag, data):
        c = tag + data
        return struct.pack('>I', len(data)) + c + struct.pack('>I', zlib.crc32(c) & 0xFFFFFFFF)

    png = (
        b'\x89PNG\r\n\x1a\n'
        + chunk(b'IHDR', struct.pack('>IIBBBBB', S, S, 8, 6, 0, 0, 0))
        + chunk(b'IDAT', zlib.compress(bytes(raw), 9))
        + chunk(b'IEND', b'')
    )
    with open(path, 'wb') as f:
        f.write(png)
    print(f'{path} written ({S}x{S})')


if __name__ == '__main__':
    make_png('icon-src.png')
