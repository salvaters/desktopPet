#!/usr/bin/env python3
"""移动 macOS 鼠标指针（CGEvent 注入）。用法: mouse.py X Y"""
import ctypes
import sys


class CGPoint(ctypes.Structure):
    _fields_ = [("x", ctypes.c_double), ("y", ctypes.c_double)]


def main() -> None:
    x, y = float(sys.argv[1]), float(sys.argv[2])
    cg = ctypes.cdll.LoadLibrary(
        "/System/Library/Frameworks/CoreGraphics.framework/CoreGraphics"
    )
    cg.CGEventCreateMouseEvent.restype = ctypes.c_void_p
    cg.CGEventCreateMouseEvent.argtypes = [
        ctypes.c_void_p,
        ctypes.c_uint32,
        CGPoint,
        ctypes.c_uint32,
    ]
    cg.CGEventPost.argtypes = [ctypes.c_uint32, ctypes.c_void_p]
    ev = cg.CGEventCreateMouseEvent(None, 5, CGPoint(x, y), 0)  # kCGEventMouseMoved
    cg.CGEventPost(0, ev)  # kCGHIDEventTap
    print(f"mouse -> {x},{y}")


if __name__ == "__main__":
    main()
