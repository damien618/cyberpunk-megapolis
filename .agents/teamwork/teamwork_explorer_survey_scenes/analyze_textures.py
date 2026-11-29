import os
import struct

def get_image_size(filepath):
    try:
        with open(filepath, 'rb') as f:
            head = f.read(64)
            size = os.path.getsize(filepath)
            if head.startswith(b'\x89PNG\r\n\x1a\n'):
                w, h = struct.unpack('>II', head[16:24])
                return w, h, 'png', size
            elif head.startswith(b'GIF87a') or head.startswith(b'GIF89a'):
                w, h = struct.unpack('<HH', head[6:10])
                return w, h, 'gif', size
            elif head.startswith(b'RIFF') and head[8:12] == b'WEBP':
                chunk = head[12:16]
                if chunk == b'VP8 ':
                    f.seek(23)
                    tag = f.read(3)
                    if tag == b'\x9d\x01\x2a':
                        w_raw, h_raw = struct.unpack('<HH', f.read(4))
                        return (w_raw & 0x3fff), (h_raw & 0x3fff), 'webp', size
                elif chunk == b'VP8L':
                    f.seek(20)
                    b = f.read(5)
                    if b[0] == 0x2f:
                        val = struct.unpack('<I', b[1:5])[0]
                        w = (val & 0x3fff) + 1
                        h = ((val >> 14) & 0x3fff) + 1
                        return w, h, 'webp', size
                elif chunk == b'VP8X':
                    f.seek(24)
                    w_bytes = f.read(3) + b'\x00'
                    h_bytes = f.read(3) + b'\x00'
                    w = struct.unpack('<I', w_bytes)[0] + 1
                    h = struct.unpack('<I', h_bytes)[0] + 1
                    return w, h, 'webp', size
            elif head.startswith(b'\xff\xd8'):
                f.seek(2)
                while True:
                    marker_bytes = f.read(2)
                    if not marker_bytes or len(marker_bytes) < 2:
                        break
                    while marker_bytes[0] != 0xff:
                        marker_bytes = marker_bytes[1:] + f.read(1)
                    marker = marker_bytes[1]
                    if marker in [0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf]:
                        length = struct.unpack('>H', f.read(2))[0]
                        f.read(1) # precision
                        h, w = struct.unpack('>HH', f.read(4))
                        return w, h, 'jpeg', size
                    elif marker in [0xd8, 0xd9]:
                        continue
                    else:
                        length_bytes = f.read(2)
                        if len(length_bytes) < 2:
                            break
                        length = struct.unpack('>H', length_bytes)[0]
                        f.seek(length - 2, os.SEEK_CUR)
    except Exception as e:
        pass
    return None

if __name__ == '__main__':
    images = []
    for root, dirs, files in os.walk('.'):
        if any(p in root for p in ['.git', '.venv', '.agents']):
            continue
        for file in files:
            ext = os.path.splitext(file)[1].lower()
            if ext in ['.png', '.jpg', '.jpeg', '.webp']:
                path = os.path.join(root, file)
                res = get_image_size(path)
                if res:
                    w, h, fmt, sz = res
                    # VRAM = w * h * 4 * 1.33333333333
                    vram = w * h * 4 * 1.3333333333333333
                    images.append((path, w, h, fmt, sz, vram))
                else:
                    print(f"Failed to parse {path}")

    print(f"Total parsed images: {len(images)}")
    total_disk = sum(x[4] for x in images)
    total_vram = sum(x[5] for x in images)
    print(f"Total disk size: {total_disk / (1024*1024):.2f} MB")
    print(f"Total estimated uncompressed GPU VRAM: {total_vram / (1024*1024):.2f} MB")
