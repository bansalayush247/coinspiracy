"""Renders the city's buildings as the game sees them from above, from the shapes tools/blender/export.ts wrote.

    blender --background --factory-startup --python-exit-code 1 --python tools/blender/city.py -- SHAPES OUT [--draft] [seed ...]

Each building becomes one picture with a clear background, in world pixels, and `places.json` says where each goes. The
parts of a lot people walk about in are pictures of their own, and hold their shadows too.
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
import lorry  # noqa: E402
from greens import HIGH, lighten, with_shade  # noqa: E402
from solids import afternoon, frame, raise_shapes  # noqa: E402

SAMPLES = 96
DRAFT_SAMPLES = 24
# What is modelled by hand, in place of what the game draws.
MODELS = {"gate-3": lorry.stand}


def main():
    parser = argparse.ArgumentParser(prog="city.py")
    parser.add_argument("shapes", type=Path)
    parser.add_argument("out", type=Path)
    parser.add_argument("seeds", nargs="*", help="buildings to render, by the names of their files; all when empty")
    parser.add_argument("--draft", action="store_true", help="fewer samples, for a quick look")
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:])
    args.out.mkdir(parents=True, exist_ok=True)
    listing = args.out / "places.json"
    places = json.loads(listing.read_text()) if listing.exists() else {}
    for file in sorted(args.shapes.glob("*.json"), key=lambda f: (len(f.stem), f.stem)):
        if args.seeds and file.stem not in args.seeds:
            continue
        data = json.loads(file.read_text())
        kit.reset()
        shaded = data.get("shaded", False)
        model = MODELS.get(file.stem)
        corners = model(data["shapes"]) if model else raise_shapes(data["shapes"], data["seed"], rounded=shaded)
        if shaded:
            corners = with_shade(corners)
            ground = afternoon(corners, HIGH)
            ground.is_shadow_catcher = ground.visible_camera = True
            ground.location.z += 0.01
        else:
            afternoon(corners)
        place = frame(corners)
        bpy.context.scene.render.film_transparent = True
        picture = args.out.resolve() / f"{file.stem}.webp"
        kit.render(picture, place["w"], place["h"], DRAFT_SAMPLES if args.draft else SAMPLES, clear=True, **({"quality": 100} if shaded else {}))
        if shaded:
            # Saves it again at the usual quality.
            lighten(picture)
        places[file.stem] = place
        listing.write_text(json.dumps(places, indent=1, sort_keys=True) + "\n")


main()
