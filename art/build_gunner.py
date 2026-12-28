"""Makes the gunner's still meshes and picture: a stocky man in a quilted jacket with a dragon-headed lighting pole.

    python3 art/build_gunner.py [out folder]

The figure in art/gunner/ has a skeleton with two poses: at rest beside his pole, and lighting the gun
with one hand on his ear. Open it in Blender to change them. original.glb is the detailed figure from
Tripo. Measured in meters, facing +x.
"""
import os, sys
sys.path.insert(0, os.path.dirname(__file__))
from baking import FLAT, HERE, bake, picture, skin
from surfaces import colors, relief, shape, skinOf

known = shape(f"{HERE}/gunner/original.glb", 1.7)
isFace = lambda r, g, b, place: (r > g * 1.18) & (g > b) & (place[..., 2] > 1.34) & (place[..., 2] < 1.52) & (place[..., 0] > 0) & (abs(place[..., 1]) < 0.12)
plain = skin(f"{HERE}/gunner/gunner.glb")
bare = skinOf(known, plain, isFace)
picture(colors(known, plain, bare), "cannoneer")
picture(relief(known, f"{HERE}/gunner/gunner.glb", bare), "cannoneer-n", below=FLAT)
bake(f"{HERE}/gunner/gunner.glb", "cannoneer", ("rest", "fire"), turn=90)
