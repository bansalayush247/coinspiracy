"""Walks legs under a robe: where the feet are through a step, and how the wool hangs and swings over them.

The cloth is simulated by Blender over legs that walk on the spot, and the last step is closed into a loop.
"""
import math

import bpy
import numpy as np
from mathutils import Matrix, Vector

import kit

# Frames kept of one full step of both feet, and simulated frames to each of them.
FRAMES, FINE = 10, 2
CYCLE = FRAMES * FINE
SETTLE, STEPS = 46, 4
# How far each foot reaches ahead and behind, the share of the step it is on the ground, and the leg above it.
STRIDE, GROUNDED = 0.27, 0.58
HIP, HIP_WIDE, THIGH, SHIN, ANKLE = 0.9, 0.098, 0.42, 0.42, 0.085
# Below this height the robe hangs free of the belt.
FREE = 0.8


def smooth(t):
    t = min(max(t, 0.0), 1.0)
    return t * t * (3 - 2 * t)


def foot(phase):
    """Where the ankle is ahead of the hip and over the ground, and how far the toes point up, in degrees."""
    t = phase % 1.0
    if t < GROUNDED:
        k = t / GROUNDED
        heel = smooth((k - 0.62) / 0.38)
        return STRIDE * (1 - 2 * k), ANKLE + 0.075 * heel, 16 * (1 - smooth(k / 0.16)) - 34 * heel
    k = (t - GROUNDED) / (1 - GROUNDED)
    return STRIDE * (2 * smooth(k) - 1), ANKLE + 0.075 * (1 - smooth(k / 0.5)) + 0.085 * math.sin(math.pi * k) ** 1.2, -34 + 50 * smooth(k / 0.85)


def leg(phase, side, stands=0.0):
    """The hip, knee and ankle of a leg and its foot's pitch; `stands` 1 for someone standing still."""
    ahead, up, pitch = foot(phase)
    ahead, up, pitch = ahead * (1 - stands) + 0.02 * side * stands, up * (1 - stands) + ANKLE * stands, pitch * (1 - stands)
    hip = np.array((0.0, HIP_WIDE * side, HIP))
    ankle = np.array((ahead, (HIP_WIDE + 0.012) * side, up))
    line = ankle - hip
    far = min(np.linalg.norm(line), (THIGH + SHIN) * 0.998)
    line = line / np.linalg.norm(line)
    ankle = hip + line * far
    bend = math.sqrt(max(THIGH**2 - (far / 2) ** 2, 0))
    front = np.cross((0, 1, 0), line) * -1
    return hip, hip + line * far / 2 + front / np.linalg.norm(front) * bend, ankle, pitch


def limb(a, b):
    """The turn and move that takes a limb made along -z from the origin onto the line from a to b."""
    way = Vector(b - a)
    side = Vector((0, 1, 0))
    z = -way.normalized()
    x = side.cross(z).normalized()
    y = z.cross(x)
    return Matrix.Translation(Vector(a)) @ Matrix((x, y, z)).transposed().to_4x4()


def boot_at(ankle, pitch):
    return Matrix.Translation(Vector(ankle)) @ Matrix.Rotation(math.radians(-pitch), 4, "Y")


def pose(step):
    """Both legs `step` of the way through a full step, and how far they stand still."""
    return leg(step, 1), leg(step + 0.5, -1)


def _collide(part, thick):
    hit = part.modifiers.new("hit", "COLLISION")
    part.collision.thickness_outer = thick
    part.collision.cloth_friction = 6
    return hit


def swing(grid, levels, seed=0, wind=1.6):
    """A robe's grid, (rows, columns, 3) from the hem up, standing and then through `FRAMES` of a walk.

    Only what hangs under `FREE` moves. `levels` are the rows' heights at rest.
    """
    rows = int(np.searchsorted(levels, FREE)) + 3
    columns = grid.shape[1]
    scene = bpy.context.scene
    scene.render.fps = 24
    loose = grid[:rows].reshape(-1, 3)
    faces = [(r * columns + c, r * columns + (c + 1) % columns, (r + 1) * columns + (c + 1) % columns, (r + 1) * columns + c) for r in range(rows - 1) for c in range(columns)]
    mesh = bpy.data.meshes.new("wool")
    mesh.from_pydata(loose.tolist(), [], faces)
    wool = bpy.data.objects.new("wool", mesh)
    scene.collection.objects.link(wool)
    held = wool.vertex_groups.new(name="held")
    for r in range(rows):
        hold = smooth((levels[r] - (FREE - 0.05)) / 0.05)
        if hold > 0:
            held.add(range(r * columns, (r + 1) * columns), hold, "REPLACE")

    limbs = []
    for side in (1, -1):
        thigh = kit.skin([[(r * math.cos(a), r * math.sin(a), -z) for a in np.linspace(0, math.tau, 24, endpoint=False)] for z, r in ((-0.04, 0.02), (0.0, 0.082), (0.1, 0.088), (0.3, 0.07), (0.42, 0.058), (0.46, 0.03))], 0x808080, caps=True)
        shin = kit.skin([[(r * math.cos(a) - 0.012 * math.sin(math.pi * z / 0.42), r * math.sin(a), -z) for a in np.linspace(0, math.tau, 24, endpoint=False)] for z, r in ((-0.05, 0.03), (0.0, 0.058), (0.12, 0.057), (0.3, 0.044), (0.42, 0.04), (0.45, 0.02))], 0x808080, caps=True)
        toe = kit.ball((0.06, 0, -0.035), 1.0, 0x808080, 3, (0.15, 0.052, 0.05))
        toe.data.transform(toe.matrix_world)
        toe.matrix_world = Matrix()
        limbs.append((side, thigh, shin, toe))
        for part in (thigh, shin, toe):
            _collide(part, 0.012)
    last = SETTLE + CYCLE * STEPS
    for frame in range(last + 1):
        going = max(frame - SETTLE, 0)
        stands = 1 - smooth(going / (CYCLE * 0.6))
        for side, thigh, shin, toe in limbs:
            hip, knee, ankle, pitch = leg(going / CYCLE + (0 if side == 1 else 0.5), side, stands)
            for part, spot in ((thigh, limb(hip, knee)), (shin, limb(knee, ankle)), (toe, boot_at(ankle, pitch))):
                part.rotation_mode = "QUATERNION"
                part.matrix_world = spot
                for path in ("location", "rotation_quaternion"):
                    part.keyframe_insert(path, frame=frame)

    cloth = wool.modifiers.new("cloth", "CLOTH")
    how = cloth.settings
    how.quality = 9
    how.mass = 0.32
    how.air_damping = 1.2
    how.tension_stiffness = how.compression_stiffness = 28
    how.shear_stiffness = 12
    how.bending_stiffness = 1.4
    how.tension_damping = how.compression_damping = 9
    how.shear_damping = 7
    how.bending_damping = 0.8
    how.vertex_group_mass = "held"
    cloth.collision_settings.distance_min = 0.012
    cloth.collision_settings.collision_quality = 3
    cloth.collision_settings.use_self_collision = False
    cloth.point_cache.frame_start, cloth.point_cache.frame_end = 0, last
    scene.frame_start, scene.frame_end = 0, last
    # Walking on the spot, the air comes to them.
    bpy.ops.object.effector_add(type="WIND", location=(2, 0, 0.4), rotation=(0, -math.pi / 2, 0))
    air = bpy.context.object
    air.field.noise = 0.6
    air.field.seed = seed + 1
    air.field.strength = 0
    air.field.keyframe_insert("strength", frame=SETTLE)
    air.field.strength = wind * 60
    air.field.keyframe_insert("strength", frame=SETTLE + CYCLE)

    kept = {}
    wanted = {SETTLE, *range(last - 2 * CYCLE, last + 1)}
    for frame in range(last + 1):
        scene.frame_set(frame)
        if frame in wanted:
            shape = wool.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
            points = np.empty(len(shape.vertices) * 3)
            shape.vertices.foreach_get("co", points)
            kept[frame] = points.reshape(rows, columns, 3)
    for part in (wool, air, *(p for one in limbs for p in one[1:])):
        bpy.data.objects.remove(part)

    def whole(shape):
        out = grid.copy()
        out[:rows] = shape
        return out

    loop = []
    for k in range(FRAMES):
        at, share = k * FINE, k / FRAMES
        # The last step fades out of the one before it, so that its end meets its start.
        loop.append(whole(kept[last - 2 * CYCLE + at] * share + kept[last - CYCLE + at] * (1 - share)))
    return [whole(kept[SETTLE]), *loop]
