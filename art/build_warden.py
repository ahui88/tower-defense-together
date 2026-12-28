"""Makes the Warden's still meshes and picture: a knight in lion armor with a greatsword and a blue cape.

    python3 art/build_warden.py [out folder]

The figure in art/warden/ has a skeleton with eight poses: at his post, four steps of a run, sword
raised, struck, and on one knee after a fall. Open it in Blender to change them. original.glb is the
detailed figure from Tripo. Measured in meters, facing +x.
"""
import os, sys
sys.path.insert(0, os.path.dirname(__file__))
from baking import FLAT, HERE, bake, picture, skin
from surfaces import colors, relief, shape, skinOf

known = shape(f"{HERE}/warden/original.glb", 2.05)
isFace = lambda r, g, b, place: (r > g * 1.18) & (g > b) & (place[..., 2] > 1.66) & (place[..., 2] < 1.86) & (place[..., 0] > 0.03) & (abs(place[..., 1]) < 0.09)
plain = skin(f"{HERE}/warden/warden.glb")
bare = skinOf(known, plain, isFace)
picture(colors(known, plain, bare), "knight")
picture(relief(known, f"{HERE}/warden/warden.glb", bare), "knight-n", below=FLAT)
bake(f"{HERE}/warden/warden.glb", "knight", ("rest", "run0", "run1", "run2", "run3", "raise", "strike", "fallen"), turn=90)
