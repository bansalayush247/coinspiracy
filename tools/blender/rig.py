"""The measurements every person in the 3D street shares, so that bodies, hoods, hair, hats and props made apart fit.

Someone stands on the origin and looks along +x, with +y to their left and z up, as tall as `kit.guardian`: the crown of
the hood lies at 2.06. The game draws them `PERSON` tiles to one of these units. `apps/client/src/drive/figure.ts` keeps
the same bones and joints and has to agree with them.
"""
import math

import numpy as np

import kit
import sculpt

BONES = ("root", "chest", "head", "upperL", "lowerL", "handL", "upperR", "lowerR", "handR")
# Where each bone turns, at rest: the arms hang with a slight bend, the hands a little ahead.
JOINTS = {
    "root": (0.0, 0.0, 0.0),
    "chest": (0.0, 0.0, 0.96),
    "head": (0.0, 0.0, 1.5),
    "upperL": (0.0, 0.2, 1.36), "lowerL": (-0.03, 0.34, 1.07), "handL": (0.13, 0.36, 0.83),
    "upperR": (0.0, -0.2, 1.36), "lowerR": (-0.03, -0.34, 1.07), "handR": (0.13, -0.36, 0.83),
}
# The bare head under a lowered hood: its middle, and how far it reaches ahead, to the side and up.
HEAD_AT, HEAD_SIZE = (0.015, 0.0, 1.715), (0.135, 0.112, 0.165)
# Where the eyes are, bare-headed or in the hood: ahead, to either side, up.
EYES = (0.118, 0.056, 1.765)
PERSON = 0.39


def ahead(parts):
    """Turns what `kit` makes looking along -y to look along +x."""
    return kit.place(parts, turn=(0, 0, 90))


def mannequin(robe=0x5FA8FF):
    """A guardian to fit things on, looking along +x. Its arms are bent, not hanging as they do at rest."""
    return ahead(kit.guardian(robe))


def bare_head(color=0x2A2233):
    """The head with the hood down, plain, to fit hats, hair and glasses on."""
    return kit.ball(HEAD_AT, 1.0, color, 4, HEAD_SIZE)


def blockers(hooded=True):
    """Pieces that shade what is worn without being written with it."""
    parts = mannequin() if hooded else [bare_head()]
    return [piece for part in parts for piece in sculpt.grab(part, "body")]


def about(points, joint, axis, degrees):
    """Points turned about a joint, for posing pieces."""
    a = math.radians(degrees)
    axis = np.asarray(axis, float) / np.linalg.norm(axis)
    off = np.asarray(points) - JOINTS[joint]
    return JOINTS[joint] + off * math.cos(a) + np.cross(axis, off) * math.sin(a) + axis * (off @ axis)[:, None] * (1 - math.cos(a))
