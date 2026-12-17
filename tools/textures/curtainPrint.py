"""메인 페이지 커튼의 70년대 레트로 날염 무늬 (docs/content/home/curtain.md).

이음매 없이 되풀이하는 정사각 그림 한 장을 그린다. 3 × 3 칸에 무지개 아치 둘과 데이지가 대각선으로 번갈아 놓이고,
날염처럼 경계가 조금 흔들리고 잉크가 얼룩진다. 천의 올은 넣지 않는다 (커튼 재질이 면 결을 곱한다).

  python tools/textures/curtainPrint.py --out result.jpg [--size 1024]
"""
import argparse
import math

import numpy as np
from PIL import Image, ImageDraw

CREAM = "#e6d2a8"
MUSTARD = "#d49b2c"
ORANGE = "#cb6328"
TERRACOTTA = "#a5432a"
BROWN = "#57321f"

CELLS = 3
SUPERSAMPLE = 3
# 아치 띠 (바깥 → 안): 반지름 (칸 너비에 대한 몫), 색
ARCHES = {
    0: [(0.47, BROWN), (0.385, ORANGE), (0.30, MUSTARD), (0.215, CREAM), (0.15, TERRACOTTA)],
    2: [(0.47, MUSTARD), (0.385, TERRACOTTA), (0.30, CREAM), (0.215, ORANGE), (0.13, BROWN)],
}


def arch(draw, x, y, s, bands):
    """칸 바닥까지 다리가 내려온 겹아치"""
    cx, cy = x + s / 2, y + s * 0.5
    for radius, color in bands:
        r = radius * s
        draw.ellipse([cx - r, cy - r, cx + r, cy + r], fill=color)
        draw.rectangle([cx - r, cy, cx + r, y + s * 0.97], fill=color)


def daisy(draw, x, y, s):
    """둥근 꽃잎 여덟 장의 큰 데이지와 둘레 원판"""
    cx, cy = x + s / 2, y + s / 2
    disc = 0.47 * s
    draw.ellipse([cx - disc, cy - disc, cx + disc, cy + disc], fill=TERRACOTTA)
    for k in range(8):
        a = math.pi * 2 * (k + 0.5) / 8
        px, py, r = cx + math.cos(a) * 0.275 * s, cy + math.sin(a) * 0.275 * s, 0.122 * s
        # 꽃잎: 가운데에서 끝 원까지 좁아지는 사다리꼴과 둥근 끝
        nx, ny = -math.sin(a), math.cos(a)
        w = 0.04 * s
        draw.polygon([(cx + nx * w, cy + ny * w), (px + nx * r, py + ny * r), (px - nx * r, py - ny * r), (cx - nx * w, cy - ny * w)], fill=CREAM)
        draw.ellipse([px - r, py - r, px + r, py + r], fill=CREAM)
    for radius, color in [(0.145, BROWN), (0.11, MUSTARD)]:
        r = radius * s
        draw.ellipse([cx - r, cy - r, cx + r, cy + r], fill=color)


def noise(rng, n, freq):
    """되풀이하는 값 노이즈 (n × n, 평균 0, 약 -1 ~ 1)"""
    grid = rng.uniform(-1, 1, (freq, freq))
    t = np.arange(n) * freq / n
    i = t.astype(int)
    f = t - i
    f = f * f * (3 - 2 * f)
    j = (i + 1) % freq
    rows = grid[i] * (1 - f)[:, None] + grid[j] * f[:, None]
    return rows[:, i] * (1 - f)[None, :] + rows[:, j] * f[None, :]


def draw_print(size):
    big = size * SUPERSAMPLE
    image = Image.new("RGB", (big, big), CREAM)
    draw = ImageDraw.Draw(image)
    s = big / CELLS
    for row in range(CELLS):
        for col in range(CELLS):
            kind = (col + row) % 3
            if kind == 1:
                daisy(draw, col * s, row * s, s)
            else:
                arch(draw, col * s, row * s, s, ARCHES[kind])
    rng = np.random.default_rng(1974)
    # 날염 경계의 흔들림: 되풀이하는 노이즈만큼 옮겨 읽는다
    ys, xs = np.mgrid[0:big, 0:big]
    shift = big / 1024
    dx = shift * (2.2 * noise(rng, big, 24) + 0.8 * noise(rng, big, 96))
    dy = shift * (2.2 * noise(rng, big, 24) + 0.8 * noise(rng, big, 96))
    source = np.asarray(image)
    moved = source[np.rint(ys + dy).astype(int) % big, np.rint(xs + dx).astype(int) % big]
    small = moved.reshape(size, SUPERSAMPLE, size, SUPERSAMPLE, 3).mean(axis=(1, 3))
    # 잉크 얼룩: 큰 바램과 잔 알갱이
    ink = 1 + 0.035 * noise(rng, size, 6) + 0.03 * noise(rng, size, 160)
    return Image.fromarray(np.clip(np.rint(small * ink[:, :, None]), 0, 255).astype(np.uint8))


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", required=True)
    parser.add_argument("--size", type=int, default=1024)
    args = parser.parse_args()
    draw_print(args.size).save(args.out, quality=88, subsampling=0, optimize=True)
