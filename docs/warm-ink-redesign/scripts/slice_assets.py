"""
Slice and background-remove the 8 Warm Ink Redesign source sheets into
production-ready transparent WebP assets + a visual QA contact sheet.

Usage:
    python docs/warm-ink-redesign/scripts/slice_assets.py
"""
from __future__ import annotations

import os
from collections import deque
from pathlib import Path
from typing import Iterable

import numpy as np
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
ASSETS_DIR = ROOT / "assets"
OUT_DIR = ROOT / "sliced"
QA_DIR = ROOT / "qa"


def estimate_bg(arr: np.ndarray) -> np.ndarray:
    """Estimate warm-paper background RGB from the 4 corners of an image/cell."""
    h, w, _ = arr.shape
    pad_y = max(4, min(20, h // 15))
    pad_x = max(4, min(20, w // 15))
    corners = np.concatenate(
        [
            arr[:pad_y, :pad_x].reshape(-1, 3),
            arr[:pad_y, -pad_x:].reshape(-1, 3),
            arr[-pad_y:, :pad_x].reshape(-1, 3),
            arr[-pad_y:, -pad_x:].reshape(-1, 3),
        ],
        axis=0,
    )
    return np.median(corners, axis=0).astype(np.float32)


def find_grid_cuts(arr: np.ndarray, rows: int, cols: int) -> tuple[list[int], list[int]]:
    """Find zero-ink whitespace valleys near nominal row/col divisions."""
    h, w, _ = arr.shape
    bg = estimate_bg(arr)
    dist = np.linalg.norm(arr - bg, axis=2)
    fg = dist > 20.0

    row_proj = fg.sum(axis=1)
    col_proj = fg.sum(axis=0)

    def best_valley(proj: np.ndarray, total: int, parts: int) -> list[int]:
        cuts = [0]
        for i in range(1, parts):
            nominal = int(round(total * i / parts))
            radius = max(12, int(total * 0.10))
            lo = max(1, nominal - radius)
            hi = min(total - 1, nominal + radius)
            window = proj[lo:hi]
            min_val = int(window.min())
            # Pick center of the widest contiguous run equal to min_val
            indices = np.where(window == min_val)[0]
            best_run_start = indices[0]
            best_run_len = 1
            cur_start = indices[0]
            cur_len = 1
            for k in range(1, len(indices)):
                if indices[k] == indices[k - 1] + 1:
                    cur_len += 1
                    if cur_len > best_run_len:
                        best_run_len = cur_len
                        best_run_start = cur_start
                else:
                    cur_start = indices[k]
                    cur_len = 1
            cut = lo + int(best_run_start + best_run_len // 2)
            cuts.append(cut)
        cuts.append(total)
        return cuts

    return best_valley(row_proj, h, rows), best_valley(col_proj, w, cols)


def flood_fill_bg(
    arr: np.ndarray,
    bg: np.ndarray,
    threshold: float = 24.0,
    barrier_dilate: int = 0,
    extra_seeds: Iterable[tuple[int, int]] = (),
) -> np.ndarray:
    """Flood-fill connected warm-paper pixels starting from cell borders.

    When `barrier_dilate > 0`, ink lines (`dist > threshold * 0.85`) are temporarily
    thickened by `barrier_dilate` pixels so sketchy/feathery hand-drawn outlines
    with tiny 1-3px gaps never let background flood-fill leak into white bodies.
    """
    h, w, _ = arr.shape
    dist = np.linalg.norm(arr - bg, axis=2)
    lum = arr.mean(axis=2)
    cand = (dist <= threshold) & (lum >= 210.0)

    if barrier_dilate > 0:
        ink = dist > (threshold * 0.80)
        barrier = dilate_mask(ink, steps=barrier_dilate)
        walkable = cand & (~barrier)
    else:
        walkable = cand

    visited = np.zeros((h, w), dtype=bool)
    q: deque[tuple[int, int]] = deque()

    def push(y: int, x: int) -> None:
        if 0 <= y < h and 0 <= x < w and not visited[y, x] and walkable[y, x]:
            visited[y, x] = True
            q.append((y, x))

    for x in range(w):
        push(0, x)
        push(h - 1, x)
    for y in range(h):
        push(y, 0)
        push(y, w - 1)
    for sy, sx in extra_seeds:
        push(sy, sx)

    while q:
        y, x = q.popleft()
        if y > 0 and not visited[y - 1, x] and walkable[y - 1, x]:
            visited[y - 1, x] = True
            q.append((y - 1, x))
        if y + 1 < h and not visited[y + 1, x] and walkable[y + 1, x]:
            visited[y + 1, x] = True
            q.append((y + 1, x))
        if x > 0 and not visited[y, x - 1] and walkable[y, x - 1]:
            visited[y, x - 1] = True
            q.append((y, x - 1))
        if x + 1 < w and not visited[y, x + 1] and walkable[y, x + 1]:
            visited[y, x + 1] = True
            q.append((y, x + 1))

    # Reclaim the `barrier_dilate` outer rim pixels that are genuinely paper background
    if barrier_dilate > 0:
        reclaimed = dilate_mask(visited, steps=barrier_dilate) & cand
        visited = visited | reclaimed

    return visited


def dilate_mask(mask: np.ndarray, steps: int = 2) -> np.ndarray:
    out = mask.copy()
    for _ in range(steps):
        padded = np.pad(out, 1, mode="constant", constant_values=False)
        out = (
            padded[1:-1, 1:-1]
            | padded[:-2, 1:-1]
            | padded[2:, 1:-1]
            | padded[1:-1, :-2]
            | padded[1:-1, 2:]
            | padded[:-2, :-2]
            | padded[:-2, 2:]
            | padded[2:, :-2]
            | padded[2:, 2:]
        )
    return out


def remove_bg_flood(
    im: Image.Image,
    threshold: float = 24.0,
    feather_hi: float = 54.0,
    barrier_dilate: int = 0,
    extra_seed_fracs: Iterable[tuple[float, float]] = (),
) -> Image.Image:
    """
    Remove outer warm-paper background while preserving all interior white fills
    (cat eyes, white goose body, teacup, etc.) and decontaminating anti-aliased edges.
    """
    arr = np.asarray(im.convert("RGB"), dtype=np.float32)
    h, w, _ = arr.shape
    bg = estimate_bg(arr)
    seeds = [(int(y * h), int(x * w)) for y, x in extra_seed_fracs]
    bg_mask = flood_fill_bg(
        arr, bg, threshold=threshold, barrier_dilate=barrier_dilate, extra_seeds=seeds
    )

    dist = np.linalg.norm(arr - bg, axis=2)
    alpha = np.where(bg_mask, 0.0, 1.0).astype(np.float32)

    # Anti-aliased transition band (within 2px of background mask)
    near_bg = dilate_mask(bg_mask, steps=2) & (~bg_mask)
    band_alpha = np.clip((dist - (threshold * 0.65)) / max(1.0, (feather_hi - threshold * 0.65)), 0.0, 1.0)
    alpha = np.where(near_bg, np.minimum(alpha, band_alpha), alpha)

    # Color decontamination on semi-transparent fringe pixels so no warm-paper halo remains
    rgb = arr.copy()
    fringe = near_bg & (alpha > 0.04) & (alpha < 0.99)
    for c in range(3):
        decontam = (arr[:, :, c] - (1.0 - alpha) * bg[c]) / np.maximum(alpha, 0.05)
        rgb[:, :, c] = np.where(fringe, np.clip(decontam, 0.0, 255.0), rgb[:, :, c])

    rgba = np.zeros((h, w, 4), dtype=np.uint8)
    rgba[:, :, :3] = np.clip(np.round(rgb), 0, 255).astype(np.uint8)
    rgba[:, :, 3] = np.clip(np.round(alpha * 255.0), 0, 255).astype(np.uint8)
    return Image.fromarray(rgba, mode="RGBA")


def remove_bg_line_icon(im: Image.Image) -> Image.Image:
    """
    Remove warm-paper background globally for open line-art icons so interior loops
    (padlock shackle, calendar rings, stopwatch face, shield) stay transparent.
    """
    arr = np.asarray(im.convert("RGB"), dtype=np.float32)
    h, w, _ = arr.shape
    bg = estimate_bg(arr)
    dist = np.linalg.norm(arr - bg, axis=2)

    t_low = 18.0
    t_high = 68.0
    alpha = np.clip((dist - t_low) / (t_high - t_low), 0.0, 1.0)

    # Decontaminate edge pixels against warm paper
    rgb = arr.copy()
    fringe = (alpha > 0.03) & (alpha < 0.99)
    for c in range(3):
        decontam = (arr[:, :, c] - (1.0 - alpha) * bg[c]) / np.maximum(alpha, 0.05)
        rgb[:, :, c] = np.where(fringe, np.clip(decontam, 0.0, 255.0), rgb[:, :, c])

    rgba = np.zeros((h, w, 4), dtype=np.uint8)
    rgba[:, :, :3] = np.clip(np.round(rgb), 0, 255).astype(np.uint8)
    rgba[:, :, 3] = np.clip(np.round(alpha * 255.0), 0, 255).astype(np.uint8)
    return Image.fromarray(rgba, mode="RGBA")


def tint_yellow_chick_default(im: Image.Image) -> Image.Image:
    """
    D3 subtle calibration: add a delicate warm buttercream wash to default yellow-chick
    body so it distinguishes cleanly from the snow-white skin while keeping ink-wash harmony.
    """
    arr = np.asarray(im.convert("RGBA"), dtype=np.float32)
    r, g, b, a = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2], arr[:, :, 3]
    lum = (r + g + b) / 3.0
    sat = np.maximum(np.maximum(r, g), b) - np.minimum(np.minimum(r, g), b)
    body_mask = (a > 200) & (lum > 180) & (sat < 42)
    # Soft warm buttercream watercolor wash (#FCE38A blended gently so it stays calm ink-wash)
    tint = np.array([252.0, 226.0, 134.0], dtype=np.float32)
    strength = 0.62
    for c in range(3):
        blended = arr[:, :, c] * (1.0 - strength) + (arr[:, :, c] * tint[c] / 255.0) * strength
        arr[:, :, c] = np.where(body_mask, blended, arr[:, :, c])
    return Image.fromarray(np.clip(np.round(arr), 0, 255).astype(np.uint8), mode="RGBA")


def tint_orange_cat_ginger(im: Image.Image) -> Image.Image:
    """
    D3 subtle calibration: shift neutral grey tabby wash on orange-cat to a muted warm
    ginger-ochre watercolor wash while keeping dark charcoal outlines and red collar intact.
    """
    arr = np.asarray(im.convert("RGBA"), dtype=np.float32)
    r, g, b, a = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2], arr[:, :, 3]
    lum = (r + g + b) / 3.0
    sat = np.maximum(np.maximum(r, g), b) - np.minimum(np.minimum(r, g), b)
    # Mid-tone grey fur wash (not black outlines <80, not pure white eyes/belly >232, not red collar sat>45)
    fur_mid = (a > 200) & (lum >= 85) & (lum <= 232) & (sat < 38)
    # Soft cream-ginger undertone on lighter fur (215..245) except pure white eyes
    # Apply warm ginger mapping proportional to ink darkness in midtones
    darkness = np.clip((240.0 - lum) / 155.0, 0.0, 1.0)
    # Warm ginger target: darker stripes -> #C98245, lighter fur -> #F5DEC0
    target_r = 250.0 - darkness * 60.0
    target_g = 232.0 - darkness * 112.0
    target_b = 204.0 - darkness * 145.0
    blend = 0.72
    arr[:, :, 0] = np.where(fur_mid, r * (1 - blend) + target_r * blend, r)
    arr[:, :, 1] = np.where(fur_mid, g * (1 - blend) + target_g * blend, g)
    arr[:, :, 2] = np.where(fur_mid, b * (1 - blend) + target_b * blend, b)
    return Image.fromarray(np.clip(np.round(arr), 0, 255).astype(np.uint8), mode="RGBA")


def trim_and_fit(
    im: Image.Image,
    target_size: int,
    pad_ratio: float = 0.08,
    align_bottom: bool = False,
) -> Image.Image:
    """Trim transparent margins (ignoring isolated paper specks) and fit onto square canvas."""
    arr = np.asarray(im).copy()
    alpha = arr[:, :, 3]
    solid = alpha > 48
    # Ignore stray 1-3px paper grain specks along empty rows/cols
    row_hits = np.where(solid.sum(axis=1) >= 4)[0]
    col_hits = np.where(solid.sum(axis=0) >= 4)[0]
    if len(row_hits) == 0 or len(col_hits) == 0:
        return Image.new("RGBA", (target_size, target_size), (0, 0, 0, 0))
    y0, y1 = int(row_hits[0]), int(row_hits[-1]) + 1
    x0, x1 = int(col_hits[0]), int(col_hits[-1]) + 1
    crop = im.crop((x0, y0, x1, y1))

    inner = int(round(target_size * (1.0 - 2.0 * pad_ratio)))
    cw, ch = crop.size
    scale = min(inner / cw, inner / ch)
    nw = max(1, int(round(cw * scale)))
    nh = max(1, int(round(ch * scale)))
    resized = crop.resize((nw, nh), Image.Resampling.LANCZOS)

    canvas = Image.new("RGBA", (target_size, target_size), (0, 0, 0, 0))
    ox = (target_size - nw) // 2
    if align_bottom:
        oy = target_size - int(round(target_size * pad_ratio)) - nh
    else:
        oy = (target_size - nh) // 2
    canvas.paste(resized, (ox, oy), resized)
    return canvas


def save_webp(im: Image.Image, rel_path: str, quality: int = 86) -> Path:
    dest = OUT_DIR / rel_path
    dest.parent.mkdir(parents=True, exist_ok=True)
    im.save(dest, format="WEBP", quality=quality, method=6)
    return dest


def slice_grid(
    filename: str,
    rows: int,
    cols: int,
) -> list[list[Image.Image]]:
    im = Image.open(ASSETS_DIR / filename).convert("RGB")
    arr = np.asarray(im, dtype=np.float32)
    y_cuts, x_cuts = find_grid_cuts(arr, rows, cols)
    grid: list[list[Image.Image]] = []
    for r in range(rows):
        row_imgs = []
        for c in range(cols):
            cell = im.crop((x_cuts[c], y_cuts[r], x_cuts[c + 1], y_cuts[r + 1]))
            row_imgs.append(cell)
        grid.append(row_imgs)
    return grid


def build_contact_sheet(items: list[tuple[str, Path]], out_path: Path, tile: int = 180, cols: int = 6) -> None:
    """Render all sliced transparent WebP assets on a soft sage/checkerboard backdrop for QA."""
    rows = (len(items) + cols - 1) // cols
    label_h = 28
    pad = 12
    w = cols * (tile + pad) + pad
    h = rows * (tile + label_h + pad) + pad
    canvas = Image.new("RGB", (w, h), (226, 232, 224))
    draw = ImageDraw.Draw(canvas)

    # Subtle checkerboard inside each tile so white fills AND alpha halos are both visible!
    checker = Image.new("RGB", (tile, tile), (218, 226, 218))
    cdraw = ImageDraw.Draw(checker)
    step = 15
    for y in range(0, tile, step):
        for x in range(0, tile, step):
            if ((x // step) + (y // step)) % 2 == 0:
                cdraw.rectangle([x, y, x + step - 1, y + step - 1], fill=(204, 214, 206))

    for idx, (label, path) in enumerate(items):
        r, c = divmod(idx, cols)
        x0 = pad + c * (tile + pad)
        y0 = pad + r * (tile + label_h + pad)
        canvas.paste(checker, (x0, y0))
        im = Image.open(path).convert("RGBA")
        im.thumbnail((tile - 12, tile - 12), Image.Resampling.LANCZOS)
        ix = x0 + (tile - im.width) // 2
        iy = y0 + (tile - im.height) // 2
        canvas.paste(im, (ix, iy), im)
        draw.rectangle([x0, y0 + tile, x0 + tile, y0 + tile + label_h], fill=(38, 37, 35))
        draw.text((x0 + 6, y0 + tile + 7), label[:26], fill=(248, 245, 238))

    out_path.parent.mkdir(parents=True, exist_ok=True)
    canvas.save(out_path, format="PNG", optimize=True)


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    QA_DIR.mkdir(parents=True, exist_ok=True)
    qa_pets: list[tuple[str, Path]] = []
    qa_states_icons: list[tuple[str, Path]] = []

    # 1. App Icon (downsample 2000->1000 first for speed + cleaner anti-aliasing)
    app_raw = Image.open(ASSETS_DIR / "01-app-icon.jpg").convert("RGB").resize((1000, 1000), Image.Resampling.LANCZOS)
    app_cut = remove_bg_flood(app_raw)
    app_fg = trim_and_fit(app_cut, 512, pad_ratio=0.17)
    p = save_webp(app_fg, "app-icon/foreground.webp", quality=86)
    qa_states_icons.append(("app-icon-fg", p))
    app_flat = Image.new("RGBA", (1024, 1024), (250, 248, 244, 255))
    app_flat_cat = trim_and_fit(app_cut, 1024, pad_ratio=0.14)
    app_flat.paste(app_flat_cat, (0, 0), app_flat_cat)
    app_flat.convert("RGB").save(OUT_DIR / "app-icon" / "app-icon-1024.png", format="PNG", optimize=True)

    # 2. Black Cat 3x3 Sheet (384x384 retina-crisp WebP, ~8-18KB each)
    g2 = slice_grid("02-black-cat-sheet.jpg", 3, 3)
    map_g2 = [
        (0, 0, "pets/black-cat/stage-1.webp", True, 2),
        (0, 1, "pets/black-cat/stage-2.webp", True, 0),
        (0, 2, "pets/black-cat/stage-3.webp", True, 0),
        (1, 0, "pets/black-cat/state-rest.webp", True, 0),
        (1, 1, "pets/black-cat/state-win.webp", True, 0),
        (1, 2, "pets/common/ghost-fail.webp", False, 2),
        (2, 0, "pets/black-cat/skin-cow-s3.webp", True, 2),
        (2, 1, "pets/black-cat/skin-siamese-s3.webp", True, 2),
        (2, 2, "pets/black-cat/state-strict.webp", True, 0),
    ]
    for r, c, rel, align_b, bd in map_g2:
        th = 30.0 if (r == 0 and c == 0) else 24.0
        pr = 0.14 if (r == 0 and c == 0) else 0.07
        cut = trim_and_fit(remove_bg_flood(g2[r][c], threshold=th, barrier_dilate=bd), 384, pad_ratio=pr, align_bottom=align_b)
        p = save_webp(cut, rel, quality=82)
        qa_pets.append((rel.replace("pets/", "").replace(".webp", ""), p))

    # 3. 12 Animals 4x3 Sheet (use barrier_dilate=3 on feathery/sketchy white animals!)
    g3 = slice_grid("03-12-animals-sheet.jpg", 3, 4)
    map_g3 = [
        (0, 0, "black-cat", "pets/black-cat/catalog-s3.webp", 0),
        (0, 1, "yellow-chick", "pets/yellow-chick/stage-3.webp", 4),
        (0, 2, "white-goose", "pets/white-goose/stage-3.webp", 2),
        (0, 3, "orange-cat", "pets/orange-cat/stage-3.webp", 2),
        (1, 0, "pixel-bird", "pets/pixel-bird/stage-3.webp", 2),
        (1, 1, "patch-bear", "pets/patch-bear/stage-3.webp", 0),
        (1, 2, "green-parrot", "pets/green-parrot/stage-3.webp", 4),
        (1, 3, "flying-pig", "pets/flying-pig/stage-3.webp", 2),
        (2, 0, "balloon-dog", "pets/balloon-dog/stage-3.webp", 2),
        (2, 1, "light-deer", "pets/light-deer/stage-3.webp", 2),
        (2, 2, "angel-cat", "pets/angel-cat/stage-3.webp", 2),
        (2, 3, "black-dragon", "pets/black-dragon/stage-3.webp", 2),
    ]
    for r, c, aid, rel, bd in map_g3:
        rgba = remove_bg_flood(g3[r][c], barrier_dilate=bd)
        if aid == "yellow-chick":
            save_webp(trim_and_fit(rgba, 384, pad_ratio=0.07, align_bottom=True), "pets/yellow-chick/stage-3-raw.webp", quality=82)
            rgba = tint_yellow_chick_default(rgba)
        elif aid == "orange-cat":
            save_webp(trim_and_fit(rgba, 384, pad_ratio=0.07, align_bottom=True), "pets/orange-cat/stage-3-raw.webp", quality=82)
            rgba = tint_orange_cat_ginger(rgba)
        cut = trim_and_fit(rgba, 384, pad_ratio=0.07, align_bottom=True)
        p = save_webp(cut, rel, quality=82)
        qa_pets.append((f"{aid}/s3", p))

    # 4. Eggs, Stage 1 & Chick Skins 3x3 Sheet
    g4 = slice_grid("04-eggs-stages-skins-sheet.jpg", 3, 3)
    map_g4 = [
        (0, 0, "common/egg-crack", "pets/common/egg-crack.webp", 2),
        (0, 1, "pixel-bird/s1", "pets/pixel-bird/stage-1.webp", 2),
        (0, 2, "black-dragon/s1", "pets/black-dragon/stage-1.webp", 2),
        (1, 0, "white-goose/s1", "pets/white-goose/stage-1.webp", 5),
        (1, 1, "orange-cat/s1", "pets/orange-cat/stage-1.webp", 3),
        (1, 2, "patch-bear/s1", "pets/patch-bear/stage-1.webp", 2),
        (2, 0, "balloon-dog/s1", "pets/balloon-dog/stage-1.webp", 2),
        (2, 1, "chick/chestnut", "pets/yellow-chick/skin-chestnut-s3.webp", 3),
        (2, 2, "chick/snow", "pets/yellow-chick/skin-snow-s3.webp", 5),
    ]
    for r, c, label, rel, bd in map_g4:
        rgba = remove_bg_flood(g4[r][c], barrier_dilate=bd)
        if label == "orange-cat/s1":
            save_webp(trim_and_fit(rgba, 384, pad_ratio=0.08, align_bottom=True), "pets/orange-cat/stage-1-raw.webp", quality=82)
            rgba = tint_orange_cat_ginger(rgba)
        cut = trim_and_fit(rgba, 384, pad_ratio=0.08, align_bottom=True)
        p = save_webp(cut, rel, quality=82)
        qa_pets.append((label, p))

    # 5. Farm Hill Background (3:4 opaque WebP 900x1200)
    farm_bg = Image.open(ASSETS_DIR / "05-farm-hill-bg.jpg").convert("RGB")
    farm_resized = farm_bg.resize((900, 1200), Image.Resampling.LANCZOS)
    save_webp(farm_resized, "backgrounds/farm-hill-bg.webp", quality=80)

    # 6. 4 Core States & Overlay 2x2 Sheet
    g6 = slice_grid("06-states-overlay-sheet.jpg", 2, 2)
    # Teacup handle inner hole sits around y=0.63..0.67, x=0.73..0.77 of R1C2
    map_g6 = [
        (0, 0, "overlay-cat-stop", "states/overlay-cat-stop.webp", 0, ()),
        (0, 1, "rest-teacup", "states/rest-teacup.webp", 2, [(0.65, 0.74), (0.66, 0.75), (0.64, 0.73)]),
        (1, 0, "fail-melt", "states/fail-melt.webp", 2, ()),
        (1, 1, "empty-notebook", "states/empty-notebook.webp", 2, ()),
    ]
    for r, c, label, rel, bd, seeds in map_g6:
        rgba = remove_bg_flood(g6[r][c], barrier_dilate=bd, extra_seed_fracs=seeds)
        cut = trim_and_fit(rgba, 560, pad_ratio=0.06, align_bottom=False)
        p = save_webp(cut, rel, quality=82)
        qa_states_icons.append((label, p))

    # 7. 15 Hand-Drawn Icons 5x3 Sheet
    g7 = slice_grid("07-handdrawn-icons-sheet.jpg", 3, 5)
    map_g7 = [
        (0, 0, "wn-rain", "icons/white-noise/rain.webp", "line"),
        (0, 1, "wn-bird", "icons/white-noise/bird.webp", "line"),
        (0, 2, "wn-stream", "icons/white-noise/stream.webp", "line"),
        (0, 3, "wn-fire", "icons/white-noise/fire.webp", "line"),
        (0, 4, "wn-wave", "icons/white-noise/wave.webp", "line"),
        (1, 0, "nav-focus", "icons/nav/focus.webp", "line"),
        (1, 1, "nav-calendar", "icons/nav/calendar.webp", "line"),
        (1, 2, "nav-cat", "icons/nav/cat.webp", "flood"),  # preserve white cat eyes!
        (1, 3, "nav-statistics", "icons/nav/statistics.webp", "line"),
        (1, 4, "nav-settings-paw", "icons/nav/settings-paw.webp", "line"),
        (2, 0, "feat-study", "icons/feature/study-shield.webp", "line"),
        (2, 1, "feat-lock", "icons/feature/lock-padlock.webp", "line"),
        (2, 2, "feat-affection", "icons/feature/affection-heart.webp", "line"),
        (2, 3, "feat-backfill", "icons/feature/manual-pencil.webp", "line"),
        (2, 4, "feat-export", "icons/feature/export-camera.webp", "line"),
    ]
    for r, c, label, rel, mode in map_g7:
        rgba = remove_bg_flood(g7[r][c]) if mode == "flood" else remove_bg_line_icon(g7[r][c])
        cut = trim_and_fit(rgba, 128, pad_ratio=0.08, align_bottom=False)
        p = save_webp(cut, rel, quality=88)
        qa_states_icons.append((label, p))

    build_contact_sheet(qa_pets, QA_DIR / "qa-pets-sheet.png", tile=180, cols=6)
    build_contact_sheet(qa_states_icons, QA_DIR / "qa-states-icons-sheet.png", tile=180, cols=5)

    # Report total production WebP footprint (excluding *-raw.webp and app-icon-1024.png)
    total_bytes = 0
    count = 0
    for fp in sorted(OUT_DIR.rglob("*.webp")):
        if fp.name.endswith("-raw.webp"):
            continue
        sz = fp.stat().st_size
        total_bytes += sz
        count += 1
    print(f"Exported {count} production WebP assets, total size = {total_bytes / 1024:.1f} KB")
    print(f"QA sheets saved to {QA_DIR}")


if __name__ == "__main__":
    main()
