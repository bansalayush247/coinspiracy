"""Renders the menu's and the Chronicle's pictures into the client.

    blender --background --python tools/blender/render.py -- [--draft] [--out FOLDER] [name ...]

Names are harbour-tall, harbour-wide, council, the twelve chapters, and the Chronicle's eight motifs; none means all.
"""
import argparse
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
sys.dont_write_bytecode = True

import chapters  # noqa: E402
import chronicle  # noqa: E402
import council  # noqa: E402
import harbour  # noqa: E402
import kit  # noqa: E402

OUT = HERE.parents[1] / "apps" / "client" / "src" / "art"
SAMPLES = 160
DRAFT_SAMPLES = 24

# Name: its folder, how to build it, and its size in pixels (twice the size it is shown at).
PICTURES = {
    "harbour-tall": ("menu", lambda: harbour.build(False), 640, 800),
    "harbour-wide": ("menu", lambda: harbour.build(True), 1100, 460),
    "council": ("menu", council.build, 1100, 460),
    **{name: ("menu", build, 256, 256) for name, build in chapters.CHAPTERS.items()},
    **{name: ("chronicle", build, 1040, 520) for name, build in chronicle.SCENES.items()},
}


def main():
    parser = argparse.ArgumentParser(prog="render.py")
    parser.add_argument("names", nargs="*", help="pictures to render; all when empty")
    parser.add_argument("--draft", action="store_true", help="fewer samples, for a quick look")
    parser.add_argument("--out", type=Path, default=OUT)
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])
    unknown = [n for n in args.names if n not in PICTURES]
    if unknown:
        parser.error(f"no picture called {', '.join(unknown)}")
    for name in args.names or PICTURES:
        folder, build, width, height = PICTURES[name]
        (args.out / folder).mkdir(parents=True, exist_ok=True)
        kit.reset()
        build()
        kit.render(args.out.resolve() / folder / f"{name}.webp", width, height, DRAFT_SAMPLES if args.draft else SAMPLES)


main()
