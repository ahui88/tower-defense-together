"""Turns the archer into still meshes for the game, one per pose, and one picture they share.

    python3 art/build_archer.py [out folder]

The figures in art/archer/ have a skeleton with three poses: rest, draw and loose. Open them in
Blender to change them. The body wears a picture; the bow, the arrow and the long cape are
painted on their corners. The picture gets a white strip on top, and the painted parts look
at that strip, so one material fits everything. Measured in meters, facing +x, aiming at +y.
"""
import math, os, sys
import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from PIL import Image
sys.path.insert(0, os.path.dirname(__file__))
from packing import pack

HERE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "archer")
OUT = sys.argv[1] if len(sys.argv) > 1 else "public/models"
SIZE, STRIP = 512, 32
WHITE = (0.5, STRIP / 2 / (SIZE + STRIP))

def rays(count=48):
    """Directions spread evenly over a ball."""
    for i in range(count):
        z = 1 - (i + 0.5) / (count / 2)
        r, t = math.sqrt(max(0, 1 - z * z)), i * 2.39996
        yield Vector((r * math.cos(t), r * math.sin(t), z))

RAYS = list(rays())

def openness(tree, point, normal):
    """How open to the sky a corner is, from 0.62 to 1. The same soft shadow as the other people."""
    facing = [(d, 0.55 + 0.45 * max(0, d.z)) for d in RAYS if d.dot(normal) > 0.1]
    seen = sum(w for d, w in facing if tree.ray_cast(point + normal * 0.012, d, 0.7)[0] is None)
    return 0.62 + 0.38 * seen / max(1e-6, sum(w for _, w in facing))

def show(pose):
    """Puts the skeleton in a pose and returns the parts to draw: (name, mesh, matrix)."""
    skeleton = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    action = next(a for a in bpy.data.actions if a.name.split(".")[0].split("_")[0] == pose)
    for track in list(skeleton.animation_data.nla_tracks):
        skeleton.animation_data.nla_tracks.remove(track)
    skeleton.animation_data.action = action
    if action.slots:
        skeleton.animation_data.action_slot = action.slots[0]
    bpy.context.scene.frame_set(1)
    scene = bpy.context.evaluated_depsgraph_get()
    # Only what hangs on the skeleton. The arrow is in the air, or still in the quiver, unless the bow is drawn.
    parts = [o for o in bpy.data.objects if o.type == "MESH" and o.vertex_groups and (pose == "draw" or o.name != "arrow")]
    return [(o.name, o.evaluated_get(scene).to_mesh(), o.matrix_world) for o in parts]

def bake(source, name):
    for pose in ("rest", "draw", "loose"):
        bpy.ops.wm.read_factory_settings(use_empty=True)
        bpy.ops.import_scene.gltf(filepath=source)
        parts = show(pose)
        points, triangles = [], []
        for _, mesh, matrix in parts:
            first = len(points)
            points += [matrix @ v.co for v in mesh.vertices]
            mesh.calc_loop_triangles()
            triangles += [[first + i for i in t.vertices] for t in mesh.loop_triangles]
        tree = BVHTree.FromPolygons(points, triangles)

        corners, faces, known = [], [], {}
        for part, mesh, matrix in parts:
            picture = mesh.uv_layers.active
            paint = None if picture else mesh.color_attributes[0]
            turn = matrix.to_3x3()
            for loop in (i for t in mesh.loop_triangles for i in t.loops):
                v = mesh.loops[loop].vertex_index
                normal = (turn @ mesh.corner_normals[loop].vector).normalized()
                if picture:
                    x, y = picture.data[loop].uv
                    uv = (x % 1, (STRIP + y % 1 * SIZE) / (SIZE + STRIP))
                else:
                    uv = WHITE
                key = (part, v, *(round(c, 2) for c in normal), *(round(c, 4) for c in uv))
                if key not in known:
                    point = matrix @ mesh.vertices[v].co
                    light = openness(tree, point, normal)
                    color = (1, 1, 1) if picture else paint.data[loop if paint.domain == "CORNER" else v].color[:3]
                    known[key] = len(corners)
                    corners.append(((point.x, point.z, point.y), (normal.x, normal.z, normal.y),
                                    (*uv, *(min(1, max(0, c)) ** (1 / 2.2) * light for c in color))))
                faces.append(known[key])
        pack(f"{OUT}/{name}-{pose}.bin", corners, faces)
        print(f"{name}-{pose}", len(faces) // 3, "triangles")

def picture(source):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=source)
    skin = next(i for i in bpy.data.images if tuple(i.size) == (SIZE, SIZE))
    pixels = np.array(skin.pixels[:]).reshape(SIZE, SIZE, 4)[::-1, :, :3]  # Blender counts rows from below
    whole = Image.new("RGB", (SIZE, SIZE + STRIP), "white")
    whole.paste(Image.fromarray((pixels * 255).round().astype("uint8")), (0, 0))
    whole.save(f"{OUT}/archer.webp", quality=88)

os.makedirs(OUT, exist_ok=True)
picture(f"{HERE}/archer.glb")
bake(f"{HERE}/archer.glb", "archer")
bake(f"{HERE}/archer-longcape.glb", "archer-longcape")
