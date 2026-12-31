"""Makes the stand-ins for the heroes who don't have figures of their own yet, from those we have.

    python3 art/build_heroes.py [out folder]

Huntress: the archer in a long cape and other colors, with the running steps of the Warden.
Captain: the Warden in red and gold, with a banner on a pole instead of the greatsword.
Runekeeper: the elf mage in other colors, with legs that can walk. Run build_archer, build_mage and build_warden first:
this recolors the pictures they made.
"""
import colorsys, math, os, sys
sys.path.insert(0, os.path.dirname(__file__))
import bpy
import numpy as np
from mathutils import Matrix, Vector
from PIL import Image
from baking import HERE, OUT, bake

RUN = ("run0", "run1", "run2", "run3")
LIMBS = ("pelvis", "spine", "chest", "neck", "head", "upperarmL", "forearmL", "upperarmR", "forearmR", "thighL", "shinL", "footL", "thighR", "shinR", "footR")
TMP = "/tmp/heroes"
os.makedirs(TMP, exist_ok=True)

def load(path):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=path)
    return next(o for o in bpy.data.objects if o.type == "ARMATURE")

def pose(skeleton, name):
    action = next(a for a in bpy.data.actions if a.name.split(".")[0].split("_")[0] == name)
    for track in list(skeleton.animation_data.nla_tracks):
        skeleton.animation_data.nla_tracks.remove(track)
    skeleton.animation_data.action = action
    if action.slots:
        skeleton.animation_data.action_slot = action.slots[0]
    bpy.context.scene.frame_set(1)
    bpy.context.view_layer.update()

def save(path):
    bpy.ops.export_scene.gltf(filepath=path, export_animation_mode="ACTIONS", export_optimize_animation_size=False)

def huntress():
    """Her own poses are the archer's; the steps come from the Warden, turned from bone to bone."""
    warden = load(f"{HERE}/warden/warden.glb")
    steps = {}
    rests = {b.name: b.matrix_local.to_quaternion() for b in warden.data.bones}
    for step in RUN:
        pose(warden, step)
        # How each bone is turned from its own rest, seen from outside.
        steps[step] = {b.name: b.matrix.to_quaternion() @ rests[b.name].inverted() for b in warden.pose.bones if b.name in LIMBS}
        steps[step]["low"] = (warden.pose.bones["pelvis"].matrix.translation - warden.data.bones["pelvis"].matrix_local.translation).z
    archer = load(f"{HERE}/archer/archer-longcape.glb")
    pose(archer, "rest")
    for step, turns in steps.items():
        action = bpy.data.actions.new(step)
        archer.animation_data.action = action
        for bone in archer.pose.bones:
            bone.rotation_mode = "QUATERNION"
            bone.matrix_basis.identity()
            bone.rotation_quaternion = (1, 0, 0, 0)
            bone.location = bone.scale = (0, 0, 0)
            bone.scale = (1, 1, 1)
        for bone in [b for b in archer.pose.bones]:  # parents come first
            if bone.name in turns:
                own = bone.bone.matrix_local.to_quaternion()
                bpy.context.view_layer.update()
                matrix = (turns[bone.name] @ own).to_matrix().to_4x4()
                matrix.translation = bone.matrix.translation
                if bone.name == "pelvis":
                    matrix.translation.z += turns["low"]
                bone.matrix = matrix
                bpy.context.view_layer.update()
        for bone in archer.pose.bones:
            for path in ("rotation_quaternion", "location", "scale"):
                bone.keyframe_insert(path, frame=1)
                bone.keyframe_insert(path, frame=2)
    dye(bpy.data.objects["longcape"].data.color_attributes[0].data, lambda h, s: 0.1 < h < 0.5 and s > 0.2, 0.79, 0.8, 0.62)
    save(f"{TMP}/huntress.glb")
    bake(f"{TMP}/huntress.glb", "huntress", ("rest", "draw", "loose"))
    bake(f"{TMP}/huntress.glb", "huntress", RUN, turn=90)

def dye(paints, isOld, hue, strength=1.0, light=1.0):
    """Gives cloth that is painted on its corners another color."""
    for paint in paints:
        r, g, b, a = paint.color
        h, s, v = colorsys.rgb_to_hsv(r, g, b)
        if isOld(h, s):
            paint.color = (*colorsys.hsv_to_rgb(hue, min(1, s * strength), min(1, v * light)), a)

def captain(top, name, poses):
    """top: 1 = the banner is where the blade was, -1 = at the other end."""
    load(f"{HERE}/warden/warden.glb")
    sword = bpy.data.objects["sword"]
    mesh = sword.data
    rows, faces, paints = [], [], []
    def tube(low, high, r0, r1, color, sides=8):
        first = len(rows)
        for z, r in ((low, r0), (high, r1)):
            rows.extend(Vector((math.cos(i * math.tau / sides) * r, math.sin(i * math.tau / sides) * r, z)) for i in range(sides))
        for i in range(sides):
            j = (i + 1) % sides
            faces.append((first + i, first + j, first + sides + j, first + sides + i)); paints.append(color)
        faces.append(tuple(first + i for i in range(sides))[::-1]); paints.append(color)
        faces.append(tuple(first + sides + i for i in range(sides))); paints.append(color)
    WOOD, GOLD, RED = (0.16, 0.09, 0.05), (0.75, 0.47, 0.12), (0.42, 0.035, 0.03)
    tube(-1.0 if top > 0 else -1.75, 1.75 if top > 0 else 1.0, 0.026, 0.026, WOOD)
    tube(top * 1.75, top * 1.98, 0.05, 0.004, GOLD)
    tube(top * 1.60, top * 1.64, 0.045, 0.045, GOLD)
    # The cloth hangs from a yard across the pole, in two tails, front and back.
    wide, high, low = 0.34, top * 1.6, top * 0.72
    n, m = 9, 9
    for side in (0.032, -0.032):
        first = len(rows)
        for j in range(m):
            for i in range(n):
                u, v = i / (n - 1) * 2 - 1, j / (m - 1)
                tail = 0.2 * (1 - abs(u)) if v == 1 else 0
                rows.append(Vector((side + 0.05 * math.sin(v * 5 + u * 2) * v, u * wide * (1 - 0.06 * v), high + (low - high) * v + top * tail)))
        for j in range(m - 1):
            for i in range(n - 1):
                a = first + j * n + i
                face = (a, a + 1, a + n + 1, a + n)
                faces.append(face if side * top < 0 else face[::-1])  # each cloth looks outward
                edge = i in (0, n - 2) or j == 0
                mark = j in (3 - abs(2 * i - 7) // 4, 5 - abs(2 * i - 7) // 4)  # two arrowheads
                paints.append(GOLD if edge or mark else RED)
    # A quarter of the way round the pole, so it never shows only its edge.
    rows = [Matrix.Rotation(math.radians(45), 3, "Z") @ row for row in rows]
    new = bpy.data.meshes.new("banner")
    new.from_pydata(rows, [], faces)
    new.validate(clean_customdata=False)
    layer = new.color_attributes.new("Color", "FLOAT_COLOR", "CORNER")
    for poly, color in zip(new.polygons, paints):
        for loop in poly.loop_indices:
            layer.data[loop].color = (*color, 1)
    for old in mesh.materials:
        new.materials.append(old)
    sword.data = new
    sword.vertex_groups.clear()
    sword.vertex_groups.new(name="sword").add(range(len(rows)), 1, "REPLACE")
    dye(bpy.data.objects["longcape"].data.color_attributes[0].data, lambda h, s: s > 0.25 and 0.45 < h < 0.8, 0.0, 0.95, 0.8)
    save(f"{TMP}/{name}.glb")
    bake(f"{TMP}/{name}.glb", "captain", poses, turn=90)

def runekeeper():
    """Her figure has no bones below the hips, so she gets some here."""
    skeleton = load(f"{HERE}/elf-mage/elf-mage.glb")
    HIP, KNEE, HEEL = 0.98, 0.54, 0.1
    pose(skeleton, "rest")
    bpy.context.view_layer.objects.active = skeleton
    bpy.ops.object.mode_set(mode="EDIT")
    bones = skeleton.data.edit_bones
    for side, y in (("L", 0.1), ("R", -0.1)):
        thigh = bones.new(f"thigh{side}")
        thigh.head, thigh.tail, thigh.parent = (0, y, HIP), (0, y, KNEE), bones["pelvis"]
        shin = bones.new(f"shin{side}")
        shin.head, shin.tail, shin.parent = (0, y, KNEE), (0, y, HEEL), thigh
    bpy.ops.object.mode_set(mode="OBJECT")
    body = bpy.data.objects["elf-mage"]
    ramp = lambda z, high, low: max(0, min(1, (high - z) / (high - low)))
    groups = {n: body.vertex_groups.new(name=n) for n in ("thighL", "shinL", "thighR", "shinR")}
    own = {g.index: g for g in body.vertex_groups}
    for v in body.data.vertices:
        at = body.matrix_world @ v.co
        leg = ramp(at.z, 0.86, 0.7)
        if leg == 0 or abs(at.y) > 0.42:
            continue
        for g in list(v.groups):
            own[g.group].add([v.index], g.weight * (1 - leg), "REPLACE")
        side = "L" if at.y > 0 else "R"
        low = ramp(at.z, KNEE + 0.08, KNEE - 0.08)
        groups[f"thigh{side}"].add([v.index], leg * (1 - low), "REPLACE")
        groups[f"shin{side}"].add([v.index], leg * low, "REPLACE")
    rest = {b.name: b.matrix_basis.copy() for b in skeleton.pose.bones}
    # Degrees: left thigh forward, left knee bent, right thigh, right knee.
    STEPS = ((32, 8, -28, 30), (6, 10, 4, 62), (-28, 30, 32, 8), (4, 62, 6, 10))
    for step, angles in zip(RUN, STEPS):
        action = bpy.data.actions.new(step)
        skeleton.animation_data.action = action
        for bone in skeleton.pose.bones:
            bone.rotation_mode = "QUATERNION"
            bone.matrix_basis = rest[bone.name]
        for name, angle in zip(("thighL", "shinL", "thighR", "shinR"), (-angles[0], angles[1], -angles[2], angles[3])):
            bpy.context.view_layer.update()
            bone = skeleton.pose.bones[name]
            turned = Matrix.Rotation(math.radians(angle), 4, "Y") @ bone.matrix.to_3x3().to_4x4()
            turned.translation = bone.matrix.translation
            bone.matrix = turned
        for bone in skeleton.pose.bones:
            for path in ("rotation_quaternion", "location", "scale"):
                bone.keyframe_insert(path, frame=1)
                bone.keyframe_insert(path, frame=2)
    save(f"{TMP}/runekeeper.glb")
    bake(f"{TMP}/runekeeper.glb", "runekeeper", ("rest", "cast", *RUN), turn=90)

def recolor(source, name, change):
    """Every color of a finished picture through a function of hue, saturation and brightness, 0 to 1."""
    hsv = np.asarray(Image.open(f"{OUT}/{source}.webp").convert("HSV")).astype(float) / 255
    out = np.stack(change(*np.moveaxis(hsv, -1, 0)), -1)
    Image.fromarray((out.clip(0, 1) * 255).round().astype("uint8"), "HSV").convert("RGB").save(f"{OUT}/{name}.webp", quality=88)

if __name__ == "__main__":
    huntress()
    captain(-1, "captain", ("rest", "strike", "fallen"))
    captain(1, "captain-up", (*RUN, "raise"))
    runekeeper()
    # Green to a deep violet; brass, leather and skin stay.
    recolor("archer", "huntress", lambda h, s, v: (np.where((h > 0.17) & (h < 0.5) & (s > 0.12), 0.79, h), np.where((h > 0.17) & (h < 0.5), s * 0.8, s), np.where((h > 0.17) & (h < 0.5), v * 0.8, v)))
    # Blue to red.
    recolor("knight", "captain", lambda h, s, v: (np.where((h > 0.45) & (h < 0.8) & (s > 0.22), 0.995, h), np.where((h > 0.45) & (h < 0.8) & (s > 0.22), s * 1.05, s), v))
    # Her robe to the green of old copper.
    recolor("elf-mage", "runekeeper", lambda h, s, v: (np.where((h > 0.5) & (s > 0.15), 0.47, h), s, v))
