#!/usr/bin/env python3
import os, sys, struct, glob

sys.path.insert(0, '.agents/teamwork/teamwork_explorer_survey_scenes')
from analyze_textures import get_image_size

def analyze():
    textures_dir = 'textures'
    chars_dir = 'chars/textures' if os.path.exists('chars/textures') else 'chars'
    
    tex_list = []
    for root, dirs, files in os.walk('textures'):
        for f in files:
            if f.lower().endswith(('.webp', '.jpg', '.jpeg', '.png')):
                p = os.path.join(root, f)
                info = get_image_size(p)
                if info:
                    tex_list.append((p, info[0], info[1], info[2], info[3]))
                else:
                    print(f"Failed to parse size for {p}")

    char_list = []
    for root, dirs, files in os.walk('chars'):
        for f in files:
            if f.lower().endswith(('.webp', '.jpg', '.jpeg', '.png')):
                p = os.path.join(root, f)
                info = get_image_size(p)
                if info:
                    char_list.append((p, info[0], info[1], info[2], info[3]))

    print(f"Textures in textures/: {len(tex_list)}")
    print(f"Textures in chars/: {len(char_list)}")
    
    # Check dimensions for block compression (multiple of 4)
    non_mult_4_tex = [x for x in tex_list if x[1] % 4 != 0 or x[2] % 4 != 0]
    non_mult_4_char = [x for x in char_list if x[1] % 4 != 0 or x[2] % 4 != 0]
    print(f"Textures not multiple of 4 (textures/): {len(non_mult_4_tex)}")
    if non_mult_4_tex:
        for x in non_mult_4_tex[:10]:
            print(f"  {x[0]}: {x[1]}x{x[2]}")
            
    print(f"Textures not multiple of 4 (chars/): {len(non_mult_4_char)}")
    if non_mult_4_char:
        for x in non_mult_4_char[:10]:
            print(f"  {x[0]}: {x[1]}x{x[2]}")

    # Compute exact uncompressed VRAM
    # mipmap multiplier for square / power of two: 4/3 = 1.3333333333333333
    vram_tex_bytes = sum(x[1] * x[2] * 4 * (4.0 / 3.0) for x in tex_list)
    disk_tex_bytes = sum(x[4] for x in tex_list)
    print(f"textures/ Disk: {disk_tex_bytes / (1024*1024):.2f} MB | VRAM: {vram_tex_bytes / (1024*1024):.2f} MiB ({vram_tex_bytes / 1e6:.2f} MB decimal)")

    vram_char_bytes = sum(x[1] * x[2] * 4 * (4.0 / 3.0) for x in char_list)
    disk_char_bytes = sum(x[4] for x in char_list)
    print(f"chars/ Disk: {disk_char_bytes / (1024*1024):.2f} MB | VRAM: {vram_char_bytes / (1024*1024):.2f} MiB ({vram_char_bytes / 1e6:.2f} MB decimal)")

if __name__ == '__main__':
    analyze()
