"""Bakes everything people have on their heads in the 3D street: faces, hair, hats and eyewear.

Blender -b --factory-startup --python-exit-code 1 -P tools/blender/heads.py -- [names or beginnings of names...]

`heads_faces`, `heads_hair`, `heads_hats` and `heads_eyes` model them; the game picks and colours them in
`apps/client/src/drive/headwear.ts`.
"""
import sys
import time
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
import kit
import rig
import sculpt

import heads_clay
import heads_eyes
import heads_faces
import heads_hair
import heads_hats

# Triangles in the nearest level of each kind; the others have a quarter and a sixteenth.
KINDS = {"head": 4700, "hair": 3400, "hat": 2200, "eyes": 1000}
MODELS = {
    **{name: (heads_faces.build, 0) for name in heads_faces.FACES},
    **{name: (heads_hair.build, most) for name, most in heads_hair.STYLES.items()},
    **{name: (heads_hats.build, most) for name, most in heads_hats.HATS.items()},
    **{name: (heads_eyes.build, most) for name, most in heads_eyes.EYEWEAR.items()},
}


def bake(name):
    """Models and writes one of them. It follows only the head, but names every bone in the order the game holds them."""
    make, most = MODELS[name]
    most = most or KINDS[name.split("-")[0]]
    pieces = make(name)
    blockers = [] if name.startswith("head-") else heads_faces.blockers()
    heads_clay.compact(pieces)
    return sculpt.bake(name, pieces, [most, most // 4, most // 16], bones=rig.BONES, floor=None, blockers=blockers)


def main(asked):
    names = [name for name in MODELS if not asked or any(name == one or (one.endswith("-") and name.startswith(one)) for one in asked)]
    unknown = [one for one in asked if not one.endswith("-") and one not in MODELS]
    if unknown:
        raise SystemExit(f"no such model: {', '.join(unknown)}")
    kit._seat = True
    kit.reset()
    total = 0
    for name in names:
        began = time.time()
        total += bake(name)
        print(f"  {time.time() - began:.1f}s", flush=True)
    print(f"{len(names)} models, {total / 1024:.0f} KB")


main(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])
