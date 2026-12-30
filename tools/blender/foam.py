"""Saves the sheet of foam, wave crests, sun glitter and smoke that foam.ts painted as a WebP. Nothing is rendered.

    npx tsx --conditions=source tools/blender/foam.ts /tmp/foam.rgba
    blender --background --factory-startup --python-exit-code 1 --python tools/blender/foam.py -- /tmp/foam.rgba [--out FOLDER]
"""
import argparse
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import numpy as np  # noqa: E402
from afloat import save  # noqa: E402

OUT = HERE.parents[1] / "apps" / "client" / "src" / "art" / "sea"
WIDE, QUALITY = 1024, 60


def main():
    parser = argparse.ArgumentParser(prog="foam.py")
    parser.add_argument("pixels", type=Path)
    parser.add_argument("--out", type=Path, default=OUT)
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])
    sheet = np.fromfile(args.pixels, np.uint8).reshape(-1, WIDE, 4).astype(np.float32) / 255
    sheet[..., :3] *= sheet[..., 3:]
    out = args.out.resolve()
    out.mkdir(parents=True, exist_ok=True)
    save(sheet, out / "foam.webp", QUALITY)
    print(f"foam: {WIDE}x{len(sheet)}")


if __name__ == "__main__":
    main()
