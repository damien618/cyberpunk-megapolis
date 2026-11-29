#!/usr/bin/env python3
"""
tools/strip_glb_clips.py: Prunes unreferenced animation clips from a GLB container,
remaps all accessor indices, prunes unused accessors from the JSON chunk, and repacks
the binary buffer with proper 4-byte padding alignment.
"""

import sys
import os
import struct
import json
import argparse

JSON_CHUNK_TYPE = 0x4E4F534A
BIN_CHUNK_TYPE  = 0x004E4942

TYPE_COMPONENTS = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}
COMPONENT_BYTES = {5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4}

def strip_glb_animations(input_path, output_path, target_clip_names):
    if not os.path.isfile(input_path):
        raise FileNotFoundError(f"Input file not found: {input_path}")

    with open(input_path, 'rb') as f:
        data = f.read()

    magic, ver, total_len = struct.unpack_from('<III', data, 0)
    if magic != 0x46546C67 or ver != 2:
        raise ValueError(f"Invalid glTF 2.0 binary header in {input_path}")

    # Read Chunk 0 (JSON)
    clen0, ctype0 = struct.unpack_from('<II', data, 12)
    if ctype0 != JSON_CHUNK_TYPE:
        raise ValueError("First chunk must be JSON")
    json_bytes = data[20:20 + clen0]
    js = json.loads(json_bytes.decode('utf-8'))

    # Read Chunk 1 (BIN)
    bin_offset = 20 + clen0
    clen1, ctype1 = struct.unpack_from('<II', data, bin_offset)
    if ctype1 != BIN_CHUNK_TYPE:
        raise ValueError("Second chunk must be BIN")
    bin_data = data[bin_offset + 8:bin_offset + 8 + clen1]

    # 1. Filter animations
    orig_anims = js.get('animations', [])
    kept_anims = []
    for a in orig_anims:
        name = a.get('name', '')
        if any(name == t or name.endswith('|' + t) for t in target_clip_names):
            kept_anims.append(a)

    print(f"[{os.path.basename(input_path)}] Keeping {len(kept_anims)} of {len(orig_anims)} animation clips.")

    # 2. Discover all used accessors
    used_acc = set()
    for m in js.get('meshes', []):
        for prim in m.get('primitives', []):
            if 'indices' in prim:
                used_acc.add(prim['indices'])
            for a in prim.get('attributes', {}).values():
                used_acc.add(a)

    for s in js.get('skins', []):
        if 'inverseBindMatrices' in s:
            used_acc.add(s['inverseBindMatrices'])

    for a in kept_anims:
        for s in a.get('samplers', []):
            used_acc.add(s['input'])
            used_acc.add(s['output'])

    print(f"[{os.path.basename(input_path)}] Active accessors: {len(used_acc)} of {len(js.get('accessors', []))}")

    # 3. Create accessor remapping table
    sorted_used_acc = sorted(used_acc)
    old_to_new_acc = {old_idx: new_idx for new_idx, old_idx in enumerate(sorted_used_acc)}

    orig_bvs = js.get('bufferViews', [])
    orig_accessors = js.get('accessors', [])

    new_bin = bytearray()
    new_bvs = []
    new_accessors = []

    # 4. Extract binary slices and build new bufferViews
    for old_idx in sorted_used_acc:
        acc = dict(orig_accessors[old_idx])
        bv = orig_bvs[acc['bufferView']]
        comp_size = COMPONENT_BYTES[acc['componentType']]
        num_comp = TYPE_COMPONENTS[acc['type']]
        byte_length = acc['count'] * comp_size * num_comp
        src_offset = bv.get('byteOffset', 0) + acc.get('byteOffset', 0)
        chunk = bin_data[src_offset:src_offset + byte_length]

        # 4-byte padding alignment
        while len(new_bin) % 4 != 0:
            new_bin.append(0)

        new_bv_offset = len(new_bin)
        new_bin.extend(chunk)

        new_bv = {
            'buffer': 0,
            'byteOffset': new_bv_offset,
            'byteLength': byte_length
        }
        if 'target' in bv:
            new_bv['target'] = bv['target']

        new_bv_idx = len(new_bvs)
        new_bvs.append(new_bv)

        acc['bufferView'] = new_bv_idx
        acc['byteOffset'] = 0
        new_accessors.append(acc)

    # 5. Extract and re-index embedded images
    new_images = []
    for img in js.get('images', []):
        img_copy = dict(img)
        if 'bufferView' in img:
            bv = orig_bvs[img['bufferView']]
            chunk = bin_data[bv.get('byteOffset', 0):bv.get('byteOffset', 0) + bv['byteLength']]
            while len(new_bin) % 4 != 0:
                new_bin.append(0)
            new_bv_idx = len(new_bvs)
            new_bvs.append({
                'buffer': 0,
                'byteOffset': len(new_bin),
                'byteLength': len(chunk)
            })
            new_bin.extend(chunk)
            img_copy['bufferView'] = new_bv_idx
        new_images.append(img_copy)

    # 6. Remap accessor indices in meshes
    new_meshes = []
    for m in js.get('meshes', []):
        m_copy = dict(m)
        new_prims = []
        for prim in m.get('primitives', []):
            p_copy = dict(prim)
            if 'indices' in prim:
                p_copy['indices'] = old_to_new_acc[prim['indices']]
            new_attrs = {}
            for k, v in prim.get('attributes', {}).items():
                new_attrs[k] = old_to_new_acc[v]
            p_copy['attributes'] = new_attrs
            new_prims.append(p_copy)
        m_copy['primitives'] = new_prims
        new_meshes.append(m_copy)

    # 7. Remap accessor indices in skins
    new_skins = []
    for s in js.get('skins', []):
        s_copy = dict(s)
        if 'inverseBindMatrices' in s:
            s_copy['inverseBindMatrices'] = old_to_new_acc[s['inverseBindMatrices']]
        new_skins.append(s_copy)

    # 8. Remap accessor indices in kept animations
    remapped_anims = []
    for a in kept_anims:
        a_copy = dict(a)
        new_samplers = []
        for s in a.get('samplers', []):
            s_copy = dict(s)
            s_copy['input'] = old_to_new_acc[s['input']]
            s_copy['output'] = old_to_new_acc[s['output']]
            new_samplers.append(s_copy)
        a_copy['samplers'] = new_samplers
        remapped_anims.append(a_copy)

    # 9. Assemble new JSON container
    new_js = dict(js)
    new_js['accessors'] = new_accessors
    new_js['bufferViews'] = new_bvs
    new_js['buffers'] = [{'byteLength': len(new_bin)}]
    new_js['meshes'] = new_meshes
    new_js['skins'] = new_skins
    new_js['animations'] = remapped_anims
    new_js['images'] = new_images

    # 10. Reconstruct binary GLB container
    new_json_bytes = json.dumps(new_js, separators=(',', ':')).encode('utf-8')
    while len(new_json_bytes) % 4 != 0:
        new_json_bytes += b' '

    while len(new_bin) % 4 != 0:
        new_bin.append(0)

    final_total_len = 12 + 8 + len(new_json_bytes) + 8 + len(new_bin)

    with open(output_path, 'wb') as f:
        # Header
        f.write(struct.pack('<III', 0x46546C67, 2, final_total_len))
        # Chunk 0: JSON
        f.write(struct.pack('<II', len(new_json_bytes), JSON_CHUNK_TYPE))
        f.write(new_json_bytes)
        # Chunk 1: BIN
        f.write(struct.pack('<II', len(new_bin), BIN_CHUNK_TYPE))
        f.write(new_bin)

    print(f"[OK] Stripped GLB written: {output_path} ({final_total_len / 1024 / 1024:.2f} MB)")

def main():
    parser = argparse.ArgumentParser(description="Prune unreferenced GLB animations and repack buffer.")
    parser.add_argument('--input', required=True, help="Input GLB file path")
    parser.add_argument('--output', required=True, help="Output stripped GLB file path")
    parser.add_argument('--clips', nargs='+', required=True, help="Active clip names to preserve")
    args = parser.parse_args()
    strip_glb_animations(args.input, args.output, args.clips)

if __name__ == '__main__':
    main()
