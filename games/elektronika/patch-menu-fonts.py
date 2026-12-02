"""Apply the approved menu glyphs to the immutable accepted v0.7.1 TRD.

The collection codec is a local build dependency, supplied explicitly. No
firmware, source music or private builder source is copied into this project.
Every game is decoded and proved in its real overlapping input/output layout;
only the shared font and, when needed, the launcher's input-address operand
may differ. Existing release assets are never overwritten by this tool.
"""
import argparse
import hashlib
import json
import struct
import sys
from pathlib import Path

BASELINE = 'ea9d73aab67cfec9ebfc30ff636d2a94064598e001a424bcc6a137041f4133da'
CYRILLIC = 'АБВГДЕЁЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯ'
REPLACEMENTS = {'Т': ('007e101010101000', '00fe101010101000'),
                'Ф': ('00187e99997e1800', '00107c92927c1000'),
                'Й': ('180042464a526242', '1842464a52624200'),
                'Ё': ('24007e407c407e00', '247e407c40407e00')}
sha = lambda data: hashlib.sha256(data).hexdigest()


def patch(source, output, codec_directory):
    if source.resolve() == output.resolve():
        raise ValueError('Preserve the immutable input; choose a separate output')
    sys.path.insert(0, str(codec_directory.resolve()))
    from game_codec import decompress_game, compress_game, game_proof, game_decoder
    original = source.read_bytes()
    assert len(original) == 655360 and sha(original) == BASELINE, 'Unexpected baseline'
    files = []
    for index in range(original[0x8e4]):
        at = index * 16
        entry = bytearray(original[at:at + 16])
        name = entry[:8].decode('ascii').rstrip()
        kind = chr(entry[8])
        length = int.from_bytes(entry[11:13], 'little')
        start = (entry[14] + 16 * entry[15]) * 256
        stored = length + (4 if kind == 'B' else 0)
        assert kind in ('B', 'C') and not any(original[start + stored:start + entry[13] * 256])
        data = original[start:start + stored]
        if kind == 'B':
            assert data[length:length + 2] == b'\x80\xaa', 'Unknown BASIC footer'
        files.append(dict(name=name, kind=kind, entry=entry, data=data, before=sha(data)))
    by_name = {f['name']: f for f in files}
    menu = by_name['MENU']
    # This frozen disk's native menu owns a 33 x 8 font at 8A99h.
    font_at = 35481 - 32768
    font = menu['data'][font_at:font_at + 264]
    new_font = bytearray(font)
    for letter, (before, after) in REPLACEMENTS.items():
        at = CYRILLIC.index(letter) * 8
        assert font[at:at + 8] == bytes.fromhex(before), 'Unexpected glyph'
        new_font[at:at + 8] = bytes.fromhex(after)
    new_font = bytes(new_font)
    menu['data'] = menu['data'][:font_at] + new_font + menu['data'][font_at + 264:]
    report = []
    for f in files:
        if f['kind'] != 'C' or not f['name'].startswith('D'):
            continue
        old_packed = f['data']
        old_source = int.from_bytes(f['entry'][9:11], 'little')
        assert old_source + len(old_packed) == 65536
        raw = decompress_game(old_packed)
        assert raw.count(font) == 1, 'Each pause overlay must own one exact font'
        at = raw.index(font)
        new_raw = raw[:at] + new_font + raw[at + 264:]
        assert new_raw[:at] + font + new_raw[at + 264:] == raw
        packed = compress_game(new_raw, source_end=65536, output_end=65536)
        proof = game_proof(packed, source_end=65536, output_end=65536, expected_size=len(raw))
        assert decompress_game(packed) == new_raw and proof['shared_memory_verified']
        f['data'] = packed
        struct.pack_into('<HH', f['entry'], 9, proof['source'], len(packed))
        launcher = by_name['G' + f['name'][1:]]
        old_decoder, new_decoder = game_decoder(old_source), game_decoder(proof['source'])
        # BASIC line 1 starts with a REM token; its machine-code entry is PROG+5.
        assert launcher['data'][5:5 + len(old_decoder)] == old_decoder
        changed = [i for i, pair in enumerate(zip(old_decoder, new_decoder)) if pair[0] != pair[1]]
        assert set(changed) <= {16, 17}, 'Only LD HL,input may change'
        launcher['data'] = launcher['data'][:5] + new_decoder + launcher['data'][5 + len(old_decoder):]
        ranges = {letter: [at + CYRILLIC.index(letter) * 8, at + CYRILLIC.index(letter) * 8 + 8]
                  for letter in REPLACEMENTS}
        assert all(any(begin <= offset < end for begin, end in ranges.values())
                   for offset, pair in enumerate(zip(raw, new_raw)) if pair[0] != pair[1])
        report.append(dict(name=f['name'], raw_bytes=len(raw), raw_before=sha(raw), raw_after=sha(new_raw),
                           font_offset=at, packed_before=sha(old_packed), packed_after=sha(packed),
                           changed_glyph_byte_ranges=ranges,
                           packed_bytes=len(packed), source=proof['source'],
                           overlap_margin_bytes=proof['overlap_margin_bytes'],
                           shared_memory_verified=True, only_font_data_changed=True))
    assert len(report) == 19
    result = bytearray(len(original))
    result[:4096] = original[:4096]
    sector = 16
    for index, f in enumerate(files):
        count = (len(f['data']) + 255) // 256
        assert 0 < count <= 255 and sector + count <= 2560
        f['entry'][13:16] = bytes((count, sector % 16, sector // 16))
        result[index * 16:index * 16 + 16] = f['entry']
        result[sector * 256:sector * 256 + len(f['data'])] = f['data']
        sector += count
    result[0x8e1:0x8e3] = bytes((sector % 16, sector // 16))
    struct.pack_into('<H', result, 0x8e5, 2560 - sector)
    record = dict(version='0.7.1+menu-fonts.2', baseline_sha256=BASELINE, sha256=sha(result), bytes=len(result),
                  glyphs={k: dict(before=a, after=b) for k, (a, b) in REPLACEMENTS.items()},
                  range_convention='Zero-based file/payload offsets; end exclusive',
                  menu_glyph_byte_ranges={letter: [font_at + CYRILLIC.index(letter) * 8,
                                                  font_at + CYRILLIC.index(letter) * 8 + 8]
                                          for letter in REPLACEMENTS},
                  launcher_possible_operand_byte_range=[21, 23],
                  scope='Font data only in MENU and all 19 pause overlays; launcher source-address relocation only when packed size changes. Game logic, sound, layouts and code sizes preserved.',
                  instruction_tstate_delta=0, games=report,
                  files=[dict(name=f['name'], type=f['kind'], before=f['before'], after=sha(f['data']),
                              bytes=len(f['data'])) for f in files])
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_bytes(result)
    output.with_suffix('.json').write_text(json.dumps(record, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    print(json.dumps({k: record[k] for k in ('version', 'sha256', 'bytes')}))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path)
    parser.add_argument('output', type=Path)
    parser.add_argument('--codec-directory', type=Path, required=True,
                        help='Local collection builder src/python directory (ZX0 v2 codec)')
    args = parser.parse_args()
    patch(args.source, args.output, args.codec_directory)
