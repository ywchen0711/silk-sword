"""Cuts the paintings in art/raw into the game's pictures in art/game.

    C:/sdenv/Scripts/python tools/cut.py
        <id>_<view>.png   the figure off its plain background, 300 px tall, soft edges (side views look left)
        <id>_face.jpg     the head and shoulders from the front view, for the dialogue box
        village.jpg, field.jpg   the chosen maps (PICK below)
"""
import os
from collections import deque
import numpy as np
from PIL import Image, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW, OUT = os.path.join(ROOT, 'art', 'raw'), os.path.join(ROOT, 'art', 'game')
PICK = {'village': 'village_7', 'field': 'field_7'}
H = 300
# side views that came out looking right; flipped so every side view looks left
FLIP = set()


def flood_bg(a, tol):
    """Background: pixels near the corners' colour that connect to the border."""
    h, w, _ = a.shape
    ref = np.median(np.array([a[0, 0], a[0, w - 1], a[h - 1, 0], a[h - 1, w - 1]]), axis=0)
    near = np.abs(a - ref).sum(axis=2) <= tol
    bg = np.zeros((h, w), bool)
    q = deque([(y, x) for y in range(h) for x in (0, w - 1)] + [(y, x) for x in range(w) for y in (0, h - 1)])
    while q:
        y, x = q.popleft()
        if bg[y, x] or not near[y, x]:
            continue
        bg[y, x] = True
        if y > 0: q.append((y - 1, x))
        if y < h - 1: q.append((y + 1, x))
        if x > 0: q.append((y, x - 1))
        if x < w - 1: q.append((y, x + 1))
    return bg


def biggest(m):
    """The largest connected piece of a mask (no specks)."""
    h, w = m.shape
    seen = np.zeros_like(m)
    best, best_n = None, 0
    for y0 in range(h):
        for x0 in range(w):
            if not m[y0, x0] or seen[y0, x0]:
                continue
            q, pts = deque([(y0, x0)]), []
            seen[y0, x0] = True
            while q:
                y, x = q.popleft()
                pts.append((y, x))
                for yy, xx in ((y - 1, x), (y + 1, x), (y, x - 1), (y, x + 1)):
                    if 0 <= yy < h and 0 <= xx < w and m[yy, xx] and not seen[yy, xx]:
                        seen[yy, xx] = True
                        q.append((yy, xx))
            if len(pts) > best_n:
                best, best_n = pts, len(pts)
    out = np.zeros_like(m)
    if best:
        ys, xs = zip(*best)
        out[list(ys), list(xs)] = True
    return out


_session = None


def figure(img):
    """The figure off its background with rembg's anime-trained model (the painted backgrounds are too close in colour
    to pale clothes for a colour flood), keeping only the largest piece."""
    global _session
    from rembg import remove, new_session
    if _session is None:
        _session = new_session('isnet-anime')
    img = img.convert('RGB')
    a = np.asarray(remove(img, session=_session, only_mask=True).convert('L')).copy()
    keep = biggest(np.asarray(Image.fromarray(a).resize((img.width // 4, img.height // 4), Image.BOX)) > 128)
    keep = np.asarray(Image.fromarray((keep * 255).astype(np.uint8)).resize(img.size, Image.NEAREST)
                      .filter(ImageFilter.MaxFilter(9))) > 0
    a[~keep] = 0
    mask = Image.fromarray(a)
    box = mask.point(lambda v: 255 if v > 128 else 0).getbbox()
    return img.crop(box), mask.crop(box)


def main():
    os.makedirs(OUT, exist_ok=True)
    for f in sorted(os.listdir(RAW)):
        name = f[:-4]
        if name.split('_')[0] in PICK:
            continue
        cid, view = name.rsplit('_', 1)
        col, mask = figure(Image.open(os.path.join(RAW, f)))
        s = H / col.height
        w = max(1, round(col.width * s))
        out = col.resize((w, H), Image.LANCZOS).convert('RGBA')
        out.putalpha(mask.resize((w, H), Image.LANCZOS))
        if view == 'side' and cid in FLIP:
            out = out.transpose(Image.FLIP_LEFT_RIGHT)
        out.save(os.path.join(OUT, f'{cid}_{view}.png'), optimize=True)
        if view == 'front':
            # head and shoulders: a square from the top of the figure
            side = round(col.width * 0.8) if cid == 'fox' else round(col.height * 0.3)
            cx = col.width // 2
            face = col.crop((cx - side // 2, 0, cx + side // 2, side)).resize((240, 240), Image.LANCZOS)
            bgc = Image.new('RGB', face.size, (233, 220, 195))
            m = mask.crop((cx - side // 2, 0, cx + side // 2, side)).resize((240, 240), Image.LANCZOS)
            bgc.paste(face, (0, 0), m)
            bgc.save(os.path.join(OUT, f'{cid}_face.jpg'), quality=88)
        print('cut', name, out.size)
    for k, src in PICK.items():
        p = os.path.join(RAW, src + '.png')
        if os.path.exists(p):
            Image.open(p).convert('RGB').save(os.path.join(OUT, k + '.jpg'), quality=86)
            print('map', k)


if __name__ == '__main__':
    main()
