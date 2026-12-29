"""Paints the Gust rune of the piercing Bolt tower: brush strokes of light with uneven width, frayed threads
and drifting sparks. Makes rune.webp and rune-pool.webp, the light it throws on the wall. Needs numpy, scipy and Pillow.

python art/paint_rune.py public/models
"""
import sys, numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, map_coordinates
W, H = 640, 448
S = 200.0  # pixels per unit
def curve(pts, n=700):
    """A smooth line through hand-placed points."""
    p = np.array(pts, float); p = np.vstack([2*p[0]-p[1], p, 2*p[-1]-p[-2]])
    out = []
    k = len(p) - 3
    for i in range(k):
        t = np.linspace(0, 1, n//k, endpoint=i == k-1)[:, None]
        a, b, c, d = p[i:i+4]
        out.append(.5*((2*b)+(c-a)*t+(2*a-5*b+4*c-d)*t**2+(3*b-a-3*c+d)*t**3))
    return np.vstack(out)
class Page:
    def __init__(self, seed):
        self.r = np.random.default_rng(seed)
        self.core = np.zeros((H, W)); self.fine = np.zeros((H, W))
        self.X, self.Y = np.meshgrid((np.arange(W)-W/2)/S, (H/2-np.arange(H))/S)
    def noise(self, scale):
        n = gaussian_filter(self.r.standard_normal((H, W)), scale, mode="wrap"); return n/n.std()
    def line(self, xy, wide, power=1.0, fine=False):
        """wide: radius along the line, one number per point."""
        best = np.full((H, W), -9.0)
        for (x, y), w in zip(xy, wide):
            if w < .0008: continue
            m = int((w+.03)*S)+2; cx, cy = int(x*S+W/2), int(H/2-y*S)
            sl = np.s_[max(0,cy-m):cy+m+1, max(0,cx-m):cx+m+1]
            if best[sl].size: best[sl] = np.maximum(best[sl], (w-np.hypot(self.X[sl]-x, self.Y[sl]-y)))
        v = np.clip(best*S*.6+.5, 0, 1)*power
        t = self.fine if fine else self.core
        np.maximum(t, v, out=t)
    def stroke(self, pts, wide, belly=.4, threads=3):
        xy = curve(pts); n = len(xy); t = np.linspace(0, 1, n)
        # Presses down, swells and lifts off, like a brush.
        w = wide*np.where(t < belly, np.sin(np.minimum(t/belly,1)*np.pi/2)**.8, np.cos(np.clip((t-belly)/(1-belly),0,1)*np.pi/2)**1.1)
        w *= 1+.13*np.sin(t*17+self.r.uniform(0, 6))+.07*np.sin(t*41)
        self.line(xy, w)
        d = np.gradient(xy, axis=0); d /= np.linalg.norm(d, axis=1)[:, None]+1e-9; side = np.c_[-d[:, 1], d[:, 0]]
        for _ in range(threads):  # hairs that leave the stroke
            a, ph, f = self.r.uniform(.6, 1.7)*self.r.choice([-1, 1]), self.r.uniform(0, 6), self.r.uniform(4, 9)
            off = (w+.012)*a+.018*np.sin(t*f+ph)
            i, j = sorted(self.r.uniform(0, 1, 2)*n); i, j = int(i*.6), int(min(n, j+n*.3))
            self.line((xy+side*off[:, None])[i:j], .0045*np.sin(np.linspace(0, np.pi, max(2, j-i))), .7, True)
    def sparks(self, spots, spread, n):
        for _ in range(n):
            x, y = spots[self.r.integers(len(spots))]
            x, y = x+self.r.normal(0, spread), y+self.r.normal(0, spread)
            self.line([(x, y)], [self.r.uniform(.004, .011)], self.r.uniform(.4, 1), True)
    def paint(self, folder):
        dx, dy = self.noise(26)*2.6+self.noise(6)*.4, self.noise(26)*2.6+self.noise(6)*.4
        gy, gx = np.mgrid[0:H, 0:W]
        warp = lambda a: map_coordinates(a, [gy+dy, gx+dx], order=1)
        core, fine = warp(self.core), warp(self.fine)
        body = np.clip(gaussian_filter(core, 1.0), 0, 1)
        deep = np.clip(gaussian_filter(core, 5)*1.25, 0, 1)*body   # brightest in the middle of the wide parts
        flow = np.clip(.78+.2*self.noise(9)+.1*self.noise(3), .35, 1.15)
        near, mid, far = gaussian_filter(core, 5), gaussian_filter(core+fine*.5, 13), gaussian_filter(core, 34)
        smoke = np.clip(.75+.45*self.noise(22), .1, 1.8)
        rgb = np.zeros((H, W, 3))
        for amount, color in ((body*flow*.8, (.16, .72, 1)), (deep**1.6*flow, (.85, .55, .35)), (fine*.75, (.25, .8, 1)),
                              (near*.55, (.03, .42, .95)), (mid*smoke*1.0, (.01, .26, .75)), (far*smoke*1.1, (.0, .11, .42))):
            rgb += amount[..., None]*np.array(color)
        fade = np.clip(np.minimum.reduce([gx, gy, W-1-gx, H-1-gy])/46, 0, 1)
        rgb = np.clip(rgb*fade[..., None], 0, 1)
        Image.fromarray((rgb*255).astype("uint8")).save(f"{folder}/rune.webp", quality=88)
        pool = np.stack([gaussian_filter(core, 26)*c for c in (.05, .75, 1.7)], -1)*fade[..., None]  # what falls on the wall
        Image.fromarray((np.clip(pool, 0, 1)*255).astype("uint8")).resize((160, 112)).save(f"{folder}/rune-pool.webp", quality=90)
def wind(p):  # a gust that curls in on itself and lets one long tail go
    a = [(-1.12,-.12),(-.7,-.42),(-.1,-.46),(.42,-.2),(.5,.22),(.18,.46),(-.2,.36),(-.3,.06),(-.08,-.12),(.12,.02)]
    b = [(-.62,.1),(-.42,.44),(.0,.68),(.5,.6),(.86,.28),(1.16,.34)]
    c = [(-.3,-.66),(.2,-.7),(.7,-.5),(1.0,-.12)]
    p.stroke(a,.062,.45,5); p.stroke(b,.042,.4,4); p.stroke(c,.03,.35,3); p.sparks(curve(b)[330:],.08,16); p.sparks(curve(a)[:220],.07,8)
if __name__ == "__main__":
    page = Page(11)
    wind(page)
    page.paint(sys.argv[1])
