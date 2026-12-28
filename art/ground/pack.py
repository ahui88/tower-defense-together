# Turns Patina's maps into the two pictures the game loads. Patina: https://github.com/Kim2091/patina-toolset
# In Patina's folder:
#   uv run patina export GAME/art/ground/riverbank.pat -o maps --size 512
#   uv run python GAME/art/ground/pack.py maps riverbank GAME/public/models
import sys
from PIL import Image, ImageChops

maps, name, out = sys.argv[1:4]
color, shade, normal = (Image.open(f"{maps}/{name}_{kind}.png") for kind in ("albedo", "ao", "normal"))
# The game has no map for the shade in the cracks, so it goes into the color.
shade = Image.merge("RGB", [shade.convert("L")] * 3)
ImageChops.multiply(color.convert("RGB"), shade).save(f"{out}/{name}.webp", quality=82, method=6)
normal.convert("RGB").save(f"{out}/{name}-n.webp", quality=88, method=6)
