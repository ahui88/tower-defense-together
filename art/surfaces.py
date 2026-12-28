"""Gives the figures back the shape they lost when they were made light enough for the game.

The original of each figure has 60,000 triangles, the one in the game about 4,000. Both use the same
picture layout, so what the original knows about folds, seams and straps can go into two pictures:

    color    the plain colors, darker in hollows and a little lighter on ridges
    relief   which way each spot of the surface faces, for the light in the game ("normal map")
"""
import math
import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from PIL import Image
from scipy.ndimage import distance_transform_edt, gaussian_filter

SIZE = 1024
HEIGHT = 1.9  # meters; the originals are 1 unit tall, with the middle at 0

def load(source):
    """The biggest mesh with a picture: corners, picture positions, normals, triangles, picture."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=source)
    body = max((o for o in bpy.data.objects if o.type == "MESH" and o.data.uv_layers), key=lambda o: len(o.data.polygons))
    mesh = body.data
    mesh.calc_loop_triangles()
    points = np.array([body.matrix_world @ v.co for v in mesh.vertices])[[l.vertex_index for l in mesh.loops]]
    turn = np.array(body.matrix_world.to_3x3().normalized())
    normals = np.array([n.vector for n in mesh.corner_normals]) @ turn.T
    layout = np.array([l.uv for l in mesh.uv_layers.active.data]) % 1
    triangles = np.array([t.loops for t in mesh.loop_triangles])
    image = max(bpy.data.images, key=lambda i: i.size[0])
    pixels = np.array(image.pixels[:], np.float32).reshape(image.size[1], image.size[0], 4)[::-1, :, :3]
    return points, layout, normals, triangles, pixels

def unit(v):
    return v / (np.linalg.norm(v, axis=-1, keepdims=True) + 1e-9)

def spread(layout, triangles, values):
    """Paints values known at the corners onto the picture. Returns it and where the figure is."""
    out = np.zeros((SIZE, SIZE, values.shape[1]), np.float32)
    inside = np.zeros((SIZE, SIZE), bool)
    painted = np.zeros((SIZE, SIZE), bool)
    spots = np.c_[layout[:, 0] * SIZE, (1 - layout[:, 1]) * SIZE]
    for t in triangles:
        a, b, c = spots[t]
        x0, y0 = np.floor(np.min((a, b, c), 0) - 1.2).astype(int).clip(0, SIZE - 1)
        x1, y1 = np.ceil(np.max((a, b, c), 0) + 1.2).astype(int).clip(0, SIZE - 1)
        area = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
        if abs(area) < 1e-7 or max(x1 - x0, y1 - y0) > SIZE * 0.3:
            continue
        x, y = np.meshgrid(np.arange(x0, x1 + 1) + 0.5, np.arange(y0, y1 + 1) + 0.5)
        u = ((b[1] - c[1]) * (x - c[0]) + (c[0] - b[0]) * (y - c[1])) / area
        v = ((c[1] - a[1]) * (x - c[0]) + (a[0] - c[0]) * (y - c[1])) / area
        w = 1 - u - v
        here = (slice(y0, y1 + 1), slice(x0, x1 + 1))
        within = (u > -1e-3) & (v > -1e-3) & (w > -1e-3)
        edge = min(0.6, 1.2 / max(math.sqrt(abs(area)), 1))  # a little over the edge, so no seam shows
        chosen = within | ((u > -edge) & (v > -edge) & (w > -edge) & ~inside[here])
        part = np.stack([u[chosen], v[chosen], w[chosen]], 1).clip(0, 1)
        out[here][chosen] = part / part.sum(1, keepdims=True) @ values[t]
        inside[here] |= within
        painted[here] |= chosen
    nearest = distance_transform_edt(~painted, return_distances=False, return_indices=True)
    return out[nearest[0], nearest[1]], inside

def average(values, edges, rounds):
    """Each corner becomes more like its neighbors."""
    count = len(values)
    neighbors = np.bincount(edges[:, 0], minlength=count) + 1e-9
    for _ in range(rounds):
        near = [np.bincount(edges[:, 0], values[edges[:, 1], k], count) / neighbors for k in range(values.shape[1])]
        values = 0.5 * values + 0.5 * np.stack(near, 1)
    return values

def ridges(points, normals, edges, rounds):
    """How far each corner stands out from its surroundings, about -1 to 1."""
    out = ((points - average(points, edges, rounds)) * normals).sum(1)
    return (out / (np.percentile(abs(out), 92) + 1e-9)).clip(-1.6, 1.6)

def shape(source, height=HEIGHT, middle=0.5):
    """What the original knows: for each spot its place, direction, openness (far, near) and ridges (fine, broad).

    height: meters for each unit of the original. middle: how many units its middle is above the ground.
    """
    points, layout, _, triangles, pixels = load(source)
    points = points * height + np.array([0, 0, height * middle])
    # Corners were split where the picture is cut; join them again.
    _, joined = np.unique(points.round(5), axis=0, return_inverse=True)
    joined = joined.ravel()
    solid = np.zeros((joined.max() + 1, 3))
    solid[joined] = points
    faces = joined[triangles]
    faces = faces[(faces[:, 0] != faces[:, 1]) & (faces[:, 1] != faces[:, 2]) & (faces[:, 0] != faces[:, 2])]
    normals = np.zeros_like(solid)
    slopes = np.cross(solid[faces[:, 1]] - solid[faces[:, 0]], solid[faces[:, 2]] - solid[faces[:, 0]])
    for k in range(3):
        np.add.at(normals, faces[:, k], slopes)
    normals = unit(normals)
    edges = np.r_[faces[:, [0, 1]], faces[:, [1, 2]], faces[:, [2, 0]]]
    edges = np.r_[edges, edges[:, ::-1]]

    count = 40
    rise = 1 - (np.arange(count) + 0.5) / (count / 2)
    around = np.arange(count) * 2.39996
    rays = np.stack([np.sqrt(1 - rise ** 2) * np.cos(around), np.sqrt(1 - rise ** 2) * np.sin(around), rise], 1)
    arrows = [Vector(r) for r in rays]
    weights = 0.5 + 0.5 * rays[:, 2].clip(0)
    tree = BVHTree.FromPolygons(solid.tolist(), faces.tolist())
    openness = np.zeros((len(solid), 2))
    for i, normal in enumerate(normals):
        start = Vector(solid[i] + normal * 0.004)
        total = far = near = 0.0
        for j in np.nonzero(rays @ normal > 0.08)[0]:
            hit = tree.ray_cast(start, arrows[j], 0.45)[3]
            weight = weights[j]
            total += weight
            far += weight if hit is None else weight * min(1, hit / 0.45) * 0.6 if hit > 0.07 else 0
            near += weight if hit is None or hit > 0.07 else weight * hit / 0.07 * 0.5
        openness[i] = far / total, near / total
    openness = average(openness, edges, 1)
    known = np.c_[solid, normals, openness, ridges(solid, normals, edges, 6), ridges(solid, normals, edges, 40)]
    picture, inside = spread(layout, triangles, known[joined])
    return {
        "place": picture[..., :3], "normal": unit(picture[..., 3:6]), "far": picture[..., 6], "near": picture[..., 7],
        "fine": picture[..., 8], "broad": picture[..., 9], "inside": inside, "picture": pixels,
    }

def relief(known, game, skin):
    """The original's surface as seen from the light model's: straight up (128, 128, 255) where they agree.

    Weaker on skin, or faces look harsh.
    """
    points, layout, normals, triangles, _ = load(game)
    along, up = np.zeros((2, len(layout), 3))
    for t in triangles:
        e1, e2 = points[t[1]] - points[t[0]], points[t[2]] - points[t[0]]
        d1, d2 = layout[t[1]] - layout[t[0]], layout[t[2]] - layout[t[0]]
        area = d1[0] * d2[1] - d2[0] * d1[1]
        if abs(area) > 1e-10:
            along[t] = (e1 * d2[1] - e2 * d1[1]) / area
            up[t] = (e2 * d1[0] - e1 * d2[0]) / area
    mirrored = np.sign((np.cross(normals, along) * up).sum(1))[:, None]
    flat, _ = spread(layout, triangles, np.c_[normals, unit(along), points, mirrored])
    out = unit(flat[..., :3])
    side = flat[..., 3:6]
    side = unit(side - out * (side * out).sum(-1, keepdims=True))
    top = np.cross(out, side) * np.where(flat[..., 9:] < 0, -1, 1)
    seen = np.stack([(known["normal"] * axis).sum(-1) for axis in (side, top, out)], -1)
    # New parts, such as the closed fists, are nowhere near the original: leave those smooth.
    isNew = np.linalg.norm(flat[..., 6:9] - known["place"], axis=-1) > 0.05
    seen[isNew | (seen[..., 2] < 0.2)] = (0, 0, 1)
    seen[..., :2] *= 1 - 0.7 * skin[..., None]
    seen = unit(seen)
    return Image.fromarray(((seen * 0.5 + 0.5) * 255).round().astype("uint8"))

def smooth(v, low, high):
    t = np.clip((v - low) / (high - low), 0, 1)
    return t * t * (3 - 2 * t)

def enlarge(plain):
    return np.asarray(plain.convert("RGB").resize((SIZE, SIZE), Image.LANCZOS), np.float32) / 255

def skinOf(known, plain, isSkin):
    """Where faces and hands are, 0 to 1. isSkin(red, green, blue, place) decides by color."""
    base = enlarge(plain)
    soft = [gaussian_filter(base[..., k], 1.5) for k in range(3)]
    return gaussian_filter(isSkin(*soft, known["place"]).astype(np.float32), 1.2)

def colors(known, plain, skin):
    """Clean colors with the shape in them. No dirt and no grain (Jon, 2026-12-28).

    plain: the picture without shape. skin: where faces and hands are; they stay softer.
    """
    base = enlarge(plain)
    # The original's picture is sharper; borrow its fine lines, whatever colors ours has.
    big = known["picture"]
    step = big.shape[0] // SIZE
    lines = big.reshape(SIZE, step, SIZE, step, 3).mean((1, 3, 4))
    base = base * np.clip((lines + 0.02) / (gaussian_filter(lines, 2.2) + 0.02), 0.8, 1.25)[..., None]
    firm = 1 - 0.6 * skin
    light = (0.62 + 0.38 * smooth(known["far"], 0.15, 0.95)) ** firm * (0.50 + 0.50 * smooth(known["near"], 0.25, 1)) ** firm
    light *= 1 + firm * (0.10 * known["fine"] + 0.09 * known["broad"])
    light *= 0.93 + 0.10 * known["normal"][..., 2]
    shaded = base * light[..., None]
    bright = lambda a: np.percentile(a.mean(-1)[known["inside"]], 75)
    shaded *= min(1.08, bright(base) / bright(shaded))
    return Image.fromarray((shaded.clip(0, 1) * 255).round().astype("uint8"))
