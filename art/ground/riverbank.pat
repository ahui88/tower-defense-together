# Layered riverbank rock, 2 m across: natural beds of stone that swell, thin out and break off, calm browns, little grain
beds = [0, 13, 21, 38, 49, 66, 74, 88, 100]                                 # where each bed starts, top to bottom, in percent of the tile

@pixel(units=100, out="height id edge")
def strata(x, y):
    yy = y + 9 * fbm(x, y, 50, 100, 1, 3) + 1.6 * fbm(x, y, 12, 20, 2, 4)   # beds sag, rise and thin out
    yy = yy - 100 * floor(yy / 100)
    top, low, bed = 0, 100, 0
    for i in range(8):
        if yy >= beds[i]:
            top, low, bed = beds[i], beds[i + 1], i
    down = (yy - top) / (low - top)
    out = 0.35 * rnd(bed, 1, 3) + 0.9 * fbm(x, y, 33, 100, 30 + bed, 4)     # a bed stands out here and sinks back there
    lip = smoothstep(low - yy, 0, 2.5)                                      # rounded lower edge, the next bed starts behind it
    return (out + 0.55 * down) * (0.35 + 0.65 * lip), bed + 1, low - yy

s     = strata()
f     = broken_plates(size=0.2, smallest=0.025, stretch=3, stray=0.12, amount=0.75, small=0.25, patchy=0.8, worn=0.4, scars=0.3, seed=21)
d     = fine_detail(size=0.02, specks=0.2, pits=0.05, cracks=0.06, patchy=0.6, seed=6)
own   = tile_random(s.id, seed=8).value                                     # every bed its own shade
h     = s.height + 0.8 * f.height + 0.01 * d.height
under = s.edge.smoothstep(1.6, 0.2) * fbm(freq=4, octaves=4, seed=31).smoothstep(0.35, 0.6)   # shadow under a bed, not everywhere
brown = palette(id=s.id, colors=["#a8987d", "#948268", "#9c8a70", "#7a6a56"], size=0.35, speckle=0.08, detail=0.4, pieces=0.85, seed=7)   # the game's own browns
stone = brown * (0.82 + 0.46 * own) * (0.88 + 0.24 * d.tone)
stone = mix(stone, "#c2b294", f.lip * 0.25)
stone = mix(stone, "#4a4034", max(under * 0.7, f.gap * 0.5))
material(relief=0.055, tile_size=2.0, base=surface(albedo=stone, roughness=0.88, height=h))
