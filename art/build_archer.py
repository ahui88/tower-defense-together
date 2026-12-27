"""Makes the archer's still meshes and picture.

    python3 art/build_archer.py [out folder]

The figures in art/archer/ have a skeleton with three poses: rest, draw and loose. Open them in
Blender to change them. Measured in meters, facing +x, aiming at +y.
"""
import os, sys
sys.path.insert(0, os.path.dirname(__file__))
from baking import HERE, bake, picture, skin

picture(skin(f"{HERE}/archer/archer.glb"), "archer")
for name in ("archer", "archer-longcape"):
    bake(f"{HERE}/archer/{name}.glb", name, ("rest", "draw", "loose"))
