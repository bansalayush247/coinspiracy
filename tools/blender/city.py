"""Renders the city's buildings as the game sees them from above, from the shapes tools/blender/export.ts wrote.

    blender --background --factory-startup --python-exit-code 1 --python tools/blender/city.py -- SHAPES OUT [--draft] [seed ...]

Each building becomes one picture with a clear background, in world pixels, and `places.json` says where each goes.
"""
import argparse
import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
sys.dont_write_bytecode = True

import bpy  # noqa: E402

import kit  # noqa: E402
from solids import afternoon, frame, raise_shapes  # noqa: E402

SAMPLES = 96
DRAFT_SAMPLES = 24


def main():
    parser = argparse.ArgumentParser(prog="city.py")
    parser.add_argument("shapes", type=Path)
    parser.add_argument("out", type=Path)
    parser.add_argument("seeds", nargs="*", help="buildings to render; all when empty")
    parser.add_argument("--draft", action="store_true", help="fewer samples, for a quick look")
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:])
    args.out.mkdir(parents=True, exist_ok=True)
    listing = args.out / "places.json"
    places = json.loads(listing.read_text()) if listing.exists() else {}
    for file in sorted(args.shapes.glob("*.json"), key=lambda f: int(f.stem)):
        if args.seeds and file.stem not in args.seeds:
            continue
        data = json.loads(file.read_text())
        kit.reset()
        corners = raise_shapes(data["shapes"], data["seed"])
        afternoon(corners)
        place = frame(corners)
        bpy.context.scene.render.film_transparent = True
        kit.render(args.out.resolve() / f"{file.stem}.webp", place["w"], place["h"], DRAFT_SAMPLES if args.draft else SAMPLES, clear=True)
        places[file.stem] = place
        listing.write_text(json.dumps(places, indent=1, sort_keys=True) + "\n")


main()
