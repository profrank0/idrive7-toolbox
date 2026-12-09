#!/usr/bin/env python3
"""Add accented Latin letters and typographic quotes to the kit's baked font atlases
(kit/runtime/fonts/{label,bold,light,num}.json): Romanian (a-breve, a-circumflex, i-circumflex, s-comma,
t-comma, the cedilla forms), the rest of Latin-1 and Latin Extended-A (names in news headlines: e-acute,
o-umlaut, c-caron, ...) and the quotes Romanian and English texts use.

The atlases were baked from the condensed Ubuntu variable font (wdth 75-85), which this script
may not have. It renders each letter from the static Ubuntu fonts at the same pixel size and
squeezes it horizontally so that its advance matches the plain letter already in the atlas
(a -> a-breve, s -> s-comma, ...); a sign with no plain letter under it (quotes, ss, ae) is squeezed as
the plain letters are on average. Existing glyphs are left exactly as they are; the new ones go
into rows added under the atlas. Safe to run again: letters already present are skipped.

    python3 kit/tools/add_glyphs.py <folder with Ubuntu-Regular/Bold/Light/Medium.ttf>

Needs Pillow. The Ubuntu fonts are under the Ubuntu Font Licence (kit/runtime/fonts/UFL-Ubuntu.txt).
"""
import base64, json, os, sys, unicodedata, zlib
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
FONTS = os.path.join(HERE, '..', 'runtime', 'fonts')

# letter -> the plain letter whose width it takes (None: the average squeeze)
def _base(ch):
    b = unicodedata.normalize('NFD', ch)[0]
    return b if b != ch and 'A' <= b <= 'z' else None


CHARS = ''.join(chr(c) for c in range(0xA1, 0x180) if chr(c) != '\u00ad')      # Latin-1 signs and letters, Latin Extended-A
CHARS += '\u0218\u0219\u021a\u021b'                     # s-comma, t-comma (Romanian)
CHARS += '\u201e\u201c\u201d\u2018\u2019\u00ab\u00bb\u2039\u203a\u2022'   # quotes, bullet
LETTERS = {ch: _base(ch) for ch in CHARS}
FAMILY_FILE = {'label': 'Ubuntu-Regular.ttf', 'bold': 'Ubuntu-Bold.ttf', 'light': 'Ubuntu-Light.ttf', 'num': 'Ubuntu-Medium.ttf'}


def patch_size(entry, font):
    glyphs = entry['glyphs']
    if str(ord('q')) not in glyphs:          # a digits-only size (big numbers): no letters needed
        return 0
    todo = [ch for ch, base in LETTERS.items() if str(ord(ch)) not in glyphs and (base is None or str(ord(base)) in glyphs)]
    plain = [c for c in 'aenostAENOST' if str(ord(c)) in glyphs]
    avg = sum(glyphs[str(ord(c))][6] / font.getlength(c) for c in plain) / len(plain)
    if not todo:
        return 0
    W, H = entry['atlasW'], entry['atlasH']
    atlas = Image.frombytes('L', (W, H), zlib.decompress(base64.b64decode(entry['alpha'])))
    imgs = []
    for ch in todo:
        base = LETTERS[ch]
        r = glyphs[str(ord(base))][6] / font.getlength(base) if base else avg     # the atlas' squeeze for this letter
        if font.getlength(ch) <= 0:
            continue
        bbox = font.getbbox(ch, anchor='ls')
        w, h = bbox[2] - bbox[0], bbox[3] - bbox[1]
        im = Image.new('L', (w, h), 0)
        ImageDraw.Draw(im).text((-bbox[0], -bbox[1]), ch, font=font, fill=255, anchor='ls')
        nw = max(1, round(w * r))
        im = im.resize((nw, h), Image.LANCZOS)
        imgs.append((ch, im, round(bbox[0] * r), bbox[1], round(font.getlength(ch) * r, 2)))
    # shelf-pack the new glyphs into rows under the existing atlas
    x, y, rowh, place = 0, H + 1, 0, {}
    for ch, im, ox, oy, adv in imgs:
        if x + im.width > W:
            x, y, rowh = 0, y + rowh + 1, 0
        place[ch] = (x, y)
        x += im.width + 1
        rowh = max(rowh, im.height)
    NH = y + rowh + 1
    out = Image.new('L', (W, NH), 0)
    out.paste(atlas, (0, 0))
    for ch, im, ox, oy, adv in imgs:
        px, py = place[ch]
        out.paste(im, (px, py))
        glyphs[str(ord(ch))] = [px, py, im.width, im.height, ox, oy, adv]
    entry['atlasH'] = NH
    entry['alpha'] = base64.b64encode(zlib.compress(out.tobytes(), 9)).decode()
    return len(todo)


def main():
    src = sys.argv[1] if len(sys.argv) > 1 else '.'
    for fam, fname in FAMILY_FILE.items():
        path = os.path.join(FONTS, fam + '.json')
        d = json.load(open(path, encoding='utf-8'))
        added = 0
        for entry in d['sizes']:
            added += patch_size(entry, ImageFont.truetype(os.path.join(src, fname), entry['size']))
        json.dump(d, open(path, 'w', encoding='utf-8', newline='\n'), separators=(',', ':'))
        print('%s: %d glyphs added' % (fam, added))


if __name__ == '__main__':
    main()
