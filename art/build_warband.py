"""Makes the still meshes and pictures of the other enemies; the Walker is in build_walker.py.

    python3 art/build_warband.py [out folder]

  runner:  a hound in a skull mask with a ridge of spines, at a gallop
  brute:   a troll in a tusked skull mask, stones and moss on his back, a club on his shoulder
  flyer:   a carrion bird in a beaked skull mask, on bat wings
  warlord: a giant with antlers on his skull mask, a mace, and two banners on his back

Each figure in its folder has a skeleton with eight steps. Open it in Blender to change them.
original.glb is the detailed figure from Tripo. Measured in meters, facing +x.
"""
import os, sys
sys.path.insert(0, os.path.dirname(__file__))
from baking import FLAT, HERE, bake, picture, skin
from surfaces import colors, relief, shape, skinOf

# Meters for each unit of the original, how far its middle is above the ground, and the box its eyes
# are in: lowest, highest and nearest. Shading the eyes would put them out.
FIGURES = {
    "runner": (1.95, 0.3587, 1.12, 1.24, 0.55),
    "brute": (2.4, 0.5, 2.14, 2.26, 0.10),
    "flyer": (3.3, 0.3149, 1.76, 1.90, 0.12),
    "warlord": (3.1, 0.5, 2.46, 2.58, 0.10),
}

for name, (size, middle, low, high, near) in FIGURES.items():
    def isEye(r, g, b, place):
        return (r > 0.3) & (r > b * 2.2) & (place[..., 2] > low) & (place[..., 2] < high) & (place[..., 0] > near)

    game = f"{HERE}/{name}/{name}.glb"
    known = shape(f"{HERE}/{name}/original.glb", size, middle)
    plain = skin(game)
    soft = skinOf(known, plain, isEye)
    picture(colors(known, plain, soft), name)
    picture(relief(known, game, soft), f"{name}-n", below=FLAT)
    bake(game, name, [f"step{i}" for i in range(8)], turn=90)
