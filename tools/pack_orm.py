#!/usr/bin/env python3
"""
tools/pack_orm.py: Pre-bakes Unity MetallicSmoothness and AO maps into standard glTF 2.0 ORM maps.
Channel Layout:
  Red   (R) = Ambient Occlusion (from _AO.webp or 255 fallback)
  Green (G) = Roughness (255 - Smoothness from _MS Alpha channel)
  Blue  (B) = Metalness (from _MS Red channel)
  Alpha (A) = 255 (Opaque)
"""
import os
import glob
import time
from PIL import Image, ImageChops

def pack_orm(ms_path, ao_path, out_path):
    with Image.open(ms_path) as ms_raw:
        ms_img = ms_raw.convert('RGBA')
        width, height = ms_img.size

        # Extract channels: Red=Metallic, Alpha=Smoothness
        r_metal, _, _, a_smooth = ms_img.split()
        g_rough = ImageChops.invert(a_smooth)

        if ao_path and os.path.exists(ao_path):
            with Image.open(ao_path) as ao_raw:
                ao_img = ao_raw.convert('L')
                if ao_img.size != (width, height):
                    ao_img = ao_img.resize((width, height), Image.Resampling.LANCZOS)
                r_ao = ao_img
        else:
            r_ao = Image.new('L', (width, height), 255)

        a_opaque = Image.new('L', (width, height), 255)
        orm_img = Image.merge('RGBA', (r_ao, g_rough, r_metal, a_opaque))
        orm_img.save(out_path, format='PNG')

def main():
    start_time = time.time()
    count = 0

    # 1. Environment textures (textures/*_MS.webp)
    ms_files = sorted(glob.glob('textures/*_MS.webp'))
    for ms_file in ms_files:
        base = ms_file[:-8]  # Strip '_MS.webp'
        ao_file = f"{base}_AO.webp"
        out_png = f"{base}_ORM.png"
        pack_orm(ms_file, ao_file, out_png)
        count += 1
        print(f"[{count:02d}] Packed Env ORM: {out_png}")

    # 2. Character textures (chars/textures/*MetallicSmoothness.webp)
    char_ms_files = sorted(glob.glob('chars/textures/*MetallicSmoothness.webp'))
    for ms_file in char_ms_files:
        base = ms_file.replace('MetallicSmoothness.webp', '')
        ao_candidate = f"{base}AO.webp"
        ao_file = ao_candidate if os.path.exists(ao_candidate) else None
        out_png = f"{base}ORM.png"
        pack_orm(ms_file, ao_file, out_png)
        count += 1
        print(f"[{count:02d}] Packed Char ORM: {out_png}")

    elapsed = time.time() - start_time
    print(f"\n[SUCCESS] Successfully packed {count} ORM maps in {elapsed:.2f}s.")

if __name__ == '__main__':
    main()
