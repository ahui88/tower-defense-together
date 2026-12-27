"""Makes the mages' still meshes, and one picture for each kind of mage.

    python3 art/build_mage.py [out folder]

The figures in art/mage/ and art/elf-mage/ have a skeleton with two poses: rest and cast. All four
bearded mages share one shape and differ only in their picture. Measured in meters, facing +x.
"""
import os, sys
sys.path.insert(0, os.path.dirname(__file__))
from PIL import Image
from baking import HERE, bake, picture, skin

# The color of the crystal on the staff.
CRYSTALS = {
    "novice": (236, 232, 214),
    "pyro": (255, 150, 60),
    "cryo": (190, 240, 255),
    "stormer": (200, 160, 255),
}
for who, crystal in CRYSTALS.items():
    picture(Image.open(f"{HERE}/mage/{who}.png"), who, crystal)
bake(f"{HERE}/mage/mage.glb", "robed", ("rest", "cast"), turn=90)

picture(skin(f"{HERE}/elf-mage/elf-mage.glb"), "elf-mage", (214, 190, 255))
bake(f"{HERE}/elf-mage/elf-mage.glb", "elf-mage", ("rest", "cast"), turn=90)
