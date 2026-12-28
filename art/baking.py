"""Turns figures with a skeleton into still meshes for the game, one per pose, and the pictures they wear.

The body wears a picture; what it holds is painted on its corners. The picture gets a white strip
below, and the painted parts look at that strip, so one material fits everything. Parts painted
pure white look at the strip's right end instead, which can have another color in each picture.
"""
import math, os, sys
import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree
from PIL import Image
from packing import pack

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = sys.argv[1] if len(sys.argv) > 1 else "public/models"
SIZE, STRIP = 512, 32
WHITE = (0.5, STRIP / 2 / (SIZE + STRIP))
GEM = (0.95, STRIP / 2 / (SIZE + STRIP))  # this end of the strip has a color of its own in each picture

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

def folds(mesh):
    """For cloth without a picture: how much each corner stands out (light) or lies in a fold (dark)."""
    near = [[] for _ in mesh.vertices]
    for edge in mesh.edges:
        a, b = edge.vertices
        near[a].append(b)
        near[b].append(a)
    out = []
    for v, others in zip(mesh.vertices, near):
        middle = sum((mesh.vertices[i].co for i in others), Vector()) / max(1, len(others))
        out.append((v.co - middle).dot(v.normal))
    most = sorted(abs(o) for o in out)[int(len(out) * 0.9)] + 1e-9
    return [1 + 0.16 * max(-1.3, min(1.3, o / most)) for o in out]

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
    return [(o.name, o.evaluated_get(scene).to_mesh(), o.matrix_world.copy()) for o in parts]

def bake(source, name, poses, turn=0):
    """turn: degrees around the vertical, to make the figure face +y."""
    spin = Matrix.Rotation(math.radians(turn), 4, "Z")
    for pose in poses:
        bpy.ops.wm.read_factory_settings(use_empty=True)
        bpy.ops.import_scene.gltf(filepath=source)
        parts = [(part, mesh, spin @ matrix) for part, mesh, matrix in show(pose)]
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
            fold = folds(mesh) if part.startswith("longcape") else None
            for loop in (i for t in mesh.loop_triangles for i in t.loops):
                v = mesh.loops[loop].vertex_index
                color = (1, 1, 1) if picture else tuple(paint.data[loop if paint.domain == "CORNER" else v].color[:3])
                normal = (turn @ mesh.corner_normals[loop].vector).normalized()
                if picture:
                    x, y = picture.data[loop].uv
                    uv = (x % 1, (STRIP + y % 1 * SIZE) / (SIZE + STRIP))
                else:
                    uv = GEM if min(color) > 0.99 else WHITE
                key = (part, v, *(round(c, 2) for c in normal), *(round(c, 4) for c in uv))
                if key not in known:
                    point = matrix @ mesh.vertices[v].co
                    light = openness(tree, point, normal) * (fold[v] if fold else 1)
                    known[key] = len(corners)
                    corners.append(((point.x, point.z, point.y), (normal.x, normal.z, normal.y),
                                    (*uv, *(min(1, min(1, max(0, c)) ** (1 / 2.2) * light) for c in color))))
                faces.append(known[key])
        pack(f"{OUT}/{name}-{pose}.bin", corners, faces)
        print(f"{name}-{pose}", len(faces) // 3, "triangles")

def skin(source):
    """The picture inside a figure."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=source)
    image = next(i for i in bpy.data.images if tuple(i.size) == (SIZE, SIZE))
    pixels = np.array(image.pixels[:]).reshape(SIZE, SIZE, 4)[::-1, :, :3]  # Blender counts rows from below
    return Image.fromarray((pixels * 255).round().astype("uint8"))

def picture(image, name, gem=None, below="white"):
    """Saves a picture of any size with the strip below. A relief needs a flat strip: (128, 128, 255)."""
    size = image.width
    strip = size * STRIP // SIZE
    whole = Image.new("RGB", (size, size + strip), below)
    whole.paste(image.convert("RGB"), (0, 0))
    if gem:
        whole.paste(gem, (size * 7 // 8, size, size, size + strip))
    whole.save(f"{OUT}/{name}.webp", quality=88)

FLAT = (128, 128, 255)

os.makedirs(OUT, exist_ok=True)
