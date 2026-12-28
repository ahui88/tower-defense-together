"""Makes the mages' still meshes, and one picture for each kind of mage.

    python3 art/build_mage.py [out folder]

The figures in art/mage/ and art/elf-mage/ have a skeleton with two poses: rest and cast. All four
bearded mages share one shape and differ only in their picture. Measured in meters, facing +x.
"""
import os, sys
sys.path.insert(0, os.path.dirname(__file__))
from PIL import Image
from baking import FLAT, HERE, bake, picture, skin
from surfaces import colors, relief, shape, skinOf

# The color of the crystal on the staff.
CRYSTALS = {
    "novice": (236, 232, 214),
    "pyro": (255, 150, 60),
    "cryo": (190, 240, 255),
    "stormer": (200, 160, 255),
}
# The original.glb in each folder is the detailed figure from Tripo.
known = shape(f"{HERE}/mage/original.glb")
isSkin = lambda r, g, b, place: (r > 0.62) & (r > g * 1.18) & (g > b) & (b > r * 0.45) & ((place[..., 2] > 1.35) | (abs(place[..., 1]) > 0.45))
for who, crystal in CRYSTALS.items():
    plain = Image.open(f"{HERE}/mage/{who}.png")
    bare = skinOf(known, plain, isSkin)
    picture(colors(known, plain, bare), who, crystal)
picture(relief(known, f"{HERE}/mage/mage.glb", bare), "robed-n", below=FLAT)
bake(f"{HERE}/mage/mage.glb", "robed", ("rest", "cast"), turn=90)

known = shape(f"{HERE}/elf-mage/original.glb")
isBlue = lambda r, g, b, place: (b > 0.55) & (b > r * 1.15) & (g > r * 1.03)
plain = skin(f"{HERE}/elf-mage/elf-mage.glb")
bare = skinOf(known, plain, isBlue)
picture(colors(known, plain, bare), "elf-mage", (214, 190, 255))
picture(relief(known, f"{HERE}/elf-mage/elf-mage.glb", bare), "elf-mage-n", below=FLAT)
bake(f"{HERE}/elf-mage/elf-mage.glb", "elf-mage", ("rest", "cast"), turn=90)
