"""Our small model file: about a third of the size of plain numbers.

    corners, indices, extra (2 = picture position, 3 = color, 5 = both), how many units one step is
    positions (16 bit), picture positions (16 bit), indices (16 bit), normals (8 bit), colors (8 bit)
"""
import struct

def pack(path, corners, faces):
    """corners: (position, normal, uv or color or uv + color or nothing), with y up."""
    extra = len(corners[0][2])
    step = max(abs(c) for v in corners for c in v[0]) / 32767
    flat = lambda part, by, start=0, end=None: [round(c * by) for v in corners for c in v[part][start:end]]
    if len(corners) > 65535:
        raise ValueError(f"{path}: too many corners")
    with open(path, "wb") as f:
        f.write(struct.pack("<IIIf", len(corners), len(faces), extra, step))
        f.write(struct.pack(f"<{len(corners) * 3}h", *flat(0, 1 / step)))
        if extra in (2, 5):
            f.write(struct.pack(f"<{len(corners) * 2}H", *[min(65535, max(0, c)) for c in flat(2, 65535, 0, 2)]))
        f.write(struct.pack(f"<{len(faces)}H", *faces))
        f.write(struct.pack(f"<{len(corners) * 3}b", *[min(127, max(-127, c)) for c in flat(1, 127)]))
        if extra in (3, 5):
            f.write(struct.pack(f"<{len(corners) * 3}B", *flat(2, 255, extra - 3)))
