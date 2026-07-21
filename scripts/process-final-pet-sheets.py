#!/usr/bin/env python3
"""Build Tendli's runtime pet assets from the final supplied sprite sheets."""

from __future__ import annotations

import argparse
from collections import deque
from pathlib import Path
import shutil

from PIL import Image, ImageFilter


PETS = {
    "soli": "Pet1.png",
    "sprout": "Pet2.png",
    "puff": "Pet3.png",
    "ripple": "Pet4.png",
    "maple": "Pet5.png",
}
MOODS = ("idle", "hungry", "happy", "sleepy", "blink")


def cell_bounds(length: int, index: int, count: int) -> tuple[int, int]:
    return round(length * index / count), round(length * (index + 1) / count)


def transparent_background(image: Image.Image, checkerboard: bool = False) -> Image.Image:
    """Remove only border-connected background so enclosed highlights stay intact."""
    rgb = image.convert("RGB")
    width, height = rgb.size
    pixels = rgb.load()
    border = max(5, min(width, height) // 28)

    row_background: list[tuple[int, int, int]] = []
    for y in range(height):
        samples = [pixels[x, y] for x in range(border)] + [pixels[x, y] for x in range(width - border, width)]
        row_background.append(tuple(sorted(channel_values)[len(channel_values) // 2] for channel_values in zip(*samples)))

    def is_background(x: int, y: int) -> bool:
        red, green, blue = pixels[x, y]
        if checkerboard:
            return max(red, green, blue) - min(red, green, blue) <= 7 and min(red, green, blue) >= 225
        bg = row_background[y]
        distance = ((red - bg[0]) ** 2 + (green - bg[1]) ** 2 + (blue - bg[2]) ** 2) ** 0.5
        return distance <= 16

    outside = bytearray(width * height)
    queue: deque[tuple[int, int]] = deque()
    for x in range(width):
        queue.append((x, 0))
        queue.append((x, height - 1))
    for y in range(1, height - 1):
        queue.append((0, y))
        queue.append((width - 1, y))

    while queue:
        x, y = queue.popleft()
        offset = y * width + x
        if outside[offset] or not is_background(x, y):
            continue
        outside[offset] = 1
        if x:
            queue.append((x - 1, y))
        if x + 1 < width:
            queue.append((x + 1, y))
        if y:
            queue.append((x, y - 1))
        if y + 1 < height:
            queue.append((x, y + 1))

    alpha = Image.new("L", (width, height), 255)
    alpha.putdata([0 if value else 255 for value in outside])
    alpha = alpha.filter(ImageFilter.GaussianBlur(0.65))
    rgba = rgb.convert("RGBA")
    rgba.putalpha(alpha)
    return rgba


def fit_square(image: Image.Image, size: int = 600) -> Image.Image:
    scale = min(size / image.width, size / image.height)
    resized = image.resize((round(image.width * scale), round(image.height * scale)), Image.Resampling.LANCZOS)
    canvas = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    canvas.alpha_composite(resized, ((size - resized.width) // 2, (size - resized.height) // 2))
    return canvas


def isolate_grid(sheet: Image.Image, rows: int, columns: int, checkerboard: bool = False) -> list[Image.Image]:
    """Split a loose sprite grid without cutting artwork that crosses nominal cell edges."""
    rgba = transparent_background(sheet, checkerboard)
    width, height = rgba.size
    alpha = rgba.getchannel("A")
    visible = alpha.load()
    visited = bytearray(width * height)
    masks = [bytearray(width * height) for _ in range(rows * columns)]

    for y in range(height):
        for x in range(width):
            offset = y * width + x
            if visited[offset] or visible[x, y] < 128:
                continue
            queue: deque[tuple[int, int]] = deque([(x, y)])
            visited[offset] = 1
            component: list[int] = []
            total_x = 0
            total_y = 0
            while queue:
                current_x, current_y = queue.popleft()
                current_offset = current_y * width + current_x
                component.append(current_offset)
                total_x += current_x
                total_y += current_y
                for next_x, next_y in ((current_x - 1, current_y), (current_x + 1, current_y), (current_x, current_y - 1), (current_x, current_y + 1)):
                    if not (0 <= next_x < width and 0 <= next_y < height):
                        continue
                    next_offset = next_y * width + next_x
                    if visited[next_offset] or visible[next_x, next_y] < 128:
                        continue
                    visited[next_offset] = 1
                    queue.append((next_x, next_y))
            if len(component) < 40:
                continue
            center_x = total_x / len(component)
            center_y = total_y / len(component)
            column = min(columns - 1, int(center_x * columns / width))
            row = min(rows - 1, int(center_y * rows / height))
            target = masks[row * columns + column]
            for component_offset in component:
                target[component_offset] = 255

    bounds: list[tuple[int, int, int, int]] = []
    for mask_data in masks:
        mask = Image.frombytes("L", (width, height), bytes(mask_data))
        bounds.append(mask.getbbox() or (0, 0, width, height))
    common_width = max(right - left for left, top, right, bottom in bounds) + 24
    common_height = max(bottom - top for left, top, right, bottom in bounds) + 24

    isolated: list[Image.Image] = []
    for mask_data, bounds_for_cell in zip(masks, bounds):
        mask = Image.frombytes("L", (width, height), bytes(mask_data)).filter(ImageFilter.GaussianBlur(0.45))
        cell_image = rgba.copy()
        cell_image.putalpha(mask)
        left, top, right, bottom = bounds_for_cell
        center_x = (left + right) // 2
        center_y = (top + bottom) // 2
        crop = cell_image.crop((center_x - common_width // 2, center_y - common_height // 2, center_x + (common_width + 1) // 2, center_y + (common_height + 1) // 2))
        isolated.append(fit_square(crop))
    return isolated


def build_pet(sheet_path: Path, output: Path, checkerboard: bool) -> None:
    sheet = Image.open(sheet_path).convert("RGB")
    output.mkdir(parents=True, exist_ok=True)
    cells = isolate_grid(sheet, 3, 5, checkerboard)
    for stage in range(3):
        for column, mood in enumerate(MOODS):
            asset = cells[stage * 5 + column]
            asset.save(output / f"stage-{stage}-{mood}.png", optimize=True)
            if mood == "happy":
                asset.save(output / f"stage-{stage}-jump.png", optimize=True)


def build_cracks(sheet_path: Path, output_root: Path) -> None:
    sheet = Image.open(sheet_path).convert("RGB")
    cells = isolate_grid(sheet, 2, 3)
    for row, pet_id in enumerate(("puff", "sprout")):
        output = output_root / pet_id
        output.mkdir(parents=True, exist_ok=True)
        for column in range(3):
            cells[row * 3 + column].save(output / f"egg-crack-{column + 1}.png", optimize=True)


def build_welcome_group(project: Path) -> None:
    canvas = Image.new("RGBA", (1400, 720), (0, 0, 0, 0))
    layout = [
        ("sprout", 85, 330, 260),
        ("maple", 315, 270, 310),
        ("soli", 565, 205, 360),
        ("ripple", 850, 270, 310),
        ("puff", 1090, 330, 260),
    ]
    for pet_id, x, y, target_height in layout:
        pet = Image.open(project / f"src/assets/growth/{pet_id}/stage-0-idle.png").convert("RGBA")
        bounds = pet.getchannel("A").getbbox()
        if bounds:
            pet = pet.crop(bounds)
        scale = target_height / pet.height
        pet = pet.resize((round(pet.width * scale), target_height), Image.Resampling.LANCZOS)
        canvas.alpha_composite(pet, (x + (260 - pet.width) // 2, y))
    canvas.save(project / "src/assets/brand/welcome-pets.png", optimize=True)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("source", type=Path, help="Folder containing Pet1.png through Pet5.png and EggsCracking-2,3.png")
    parser.add_argument("project", type=Path, nargs="?", default=Path(__file__).resolve().parents[1])
    args = parser.parse_args()

    originals = args.project / "src/assets/originals/final-2026-07-21"
    originals.mkdir(parents=True, exist_ok=True)
    for filename in (*PETS.values(), "EggsCracking-2,3.png"):
        shutil.copy2(args.source / filename, originals / filename)

    growth = args.project / "src/assets/growth"
    for pet_id, filename in PETS.items():
        build_pet(args.source / filename, growth / pet_id, checkerboard=pet_id == "soli")
    build_cracks(args.source / "EggsCracking-2,3.png", growth)
    build_welcome_group(args.project)


if __name__ == "__main__":
    main()
