"""Makes the Walker's still meshes and picture: a raider in a horned skull mask with a cleaver and a round shield.

    python3 art/build_walker.py [out folder]

The figure in art/walker/ has a skeleton with the eight steps of its walk. Open it in Blender to change
them. original.glb is the detailed figure from Tripo. There can be dozens on the screen, so it has far
fewer triangles than the people on the towers. Measured in meters, facing +x.
"""
import os, sys
sys.path.insert(0, os.path.dirname(__file__))
from baking import FLAT, HERE, bake, picture, skin
from surfaces import colors, relief, shape, skinOf

def isSoft(r, g, b, place):
    """The bare arms, and the burning eyes: shading them would put them out."""
    arms = (abs(place[..., 1]) > 0.28) & (abs(place[..., 1]) < 0.50) & (r > g * 1.2)
    eyes = (r > 0.45) & (r > b * 2.5) & (place[..., 2] > 1.62) & (place[..., 2] < 1.78) & (place[..., 0] > 0.03)
    return arms | eyes

known = shape(f"{HERE}/walker/original.glb", 1.95)
plain = skin(f"{HERE}/walker/walker.glb")
soft = skinOf(known, plain, isSoft)
picture(colors(known, plain, soft), "raider")
picture(relief(known, f"{HERE}/walker/walker.glb", soft), "raider-n", below=FLAT)
bake(f"{HERE}/walker/walker.glb", "raider", [f"step{i}" for i in range(8)], turn=90)
