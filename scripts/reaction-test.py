"""Plays each pair of towers in a real browser and checks that their reaction shows: label, first-time message, tower panel, end screen.

    npm run build && npx vite preview --port 4173 &
    python3 scripts/reaction-test.py http://localhost:4173/ [folder for pictures]
"""
import asyncio, base64, sys
from playwright.async_api import async_playwright

URL, OUT = sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else "/tmp"
PAIRS = {  # reaction: name, towers [kind, x, y, level, path]
    "current": ("Cold current", [["mage", 9, 8, 3, "ice"], ["mage", 12, 8, 3, "storm"]]),
    "icebreaker": ("Icebreaker", [["mage", 9, 8, 3, "ice"], ["mage", 9, 12, 3, "ice"], ["cannon", 12, 8, 3, None]]),
    "wildfire": ("Wildfire", [["mage", 9, 8, 2, "fire"], ["cannon", 12, 8, 3, None]]),
    "flaming": ("Flaming arrows", [["mage", 9, 8, 2, "fire"], ["bolt", 9, 12, 3, None], ["bolt", 12, 8, 3, None], ["bolt", 12, 12, 3, None]]),
}
failed = []

def check(what, ok, more=""):
    print("ok   " if ok else "FAIL ", what, more, flush=True)
    if not ok: failed.append(what)

SETUP = """(towers) => { const { sim, match } = game;
  sim.gold[0] = 1e6; sim.lives = 1e6;
  for (const [kind, x, y, level, path] of towers) {
    match.send({ type: 'build', player: 0, kind, x, y }); match.step();
    const t = sim.towers.at(-1);
    for (let i = 1; i < level; i++) { match.send({ type: 'upgrade', player: 0, id: t.id, ...(i === 1 && path && { path }) }); match.step(); }
  }
  match.send({ type: 'callWave', player: 0 });
  return sim.towers.length; }"""
KEEP = "() => { window.keep = setInterval(() => game.sim.enemies.forEach((e) => { if (!e.big) { e.big = 1; e.health = e.maxHealth = 4000; } }), 30); }"
# Runs on without the clock until the reaction happens, then draws that very moment up close.
SHOT = """async (id) => { const st = game.stage, { sim, match } = game; let V;
  const draw = st.draw.bind(st); st.draw = (s, v, ...r) => { V = v; draw(s, v, ...r); };
  await new Promise((r) => setTimeout(r, 900)); window.requestAnimationFrame = () => 0; await new Promise((r) => setTimeout(r, 300));
  const step = () => { match.step(); sim.enemies.forEach((e) => { if (!e.big) { e.big = 1; e.health = e.maxHealth = 4000; } }); st.notice(sim.events); draw(sim, V, 1, 0.05, null, 0); return sim.events.find((e) => e.type === 'reaction' && e.id === id && e.struck.length > (id === 'flaming' ? 0 : 1)); };
  let hit; for (let i = 0; i < 700 && !hit; i++) hit = step();
  if (!hit) return null;
  step();
  const { width, length } = sim.field;
  for (let i = 0; i < 2; i++) draw(sim, { ...V, x: hit.x / 1000 - width / 2, z: length / 2 - hit.y / 1000, distance: 10 }, 1, 0.03, null, 0);
  return document.querySelector('canvas').toDataURL('image/png'); }"""

# Holds the screen still as soon as a label appears, or a slow computer would be too late for the picture.
HOLD = """(id) => { const next = window.requestAnimationFrame.bind(window); let held = null;
  Element.prototype.animate = () => ({});
  window.requestAnimationFrame = (f) => window.isHeld ? (held = f, 0) : next(f);
  new MutationObserver(() => { if (!window.isHeld && !window.wasHeld && document.querySelector('.float.' + id)) window.isHeld = window.wasHeld = true; }).observe(document.body, { childList: true, subtree: true });
  window.letGo = () => { window.isHeld = false; if (held) next(held); }; }"""

async def start(page):
    await page.goto(URL)
    await page.wait_for_function("window.game")
    await page.evaluate("game.stage.loaded")
    await page.click(".splash")
    await page.click('.start [data-map="switchback"]')
    await page.click('.start [data-light="day"]')
    await page.click(".alone")

async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"])
        errors = []
        for id, (name, towers) in PAIRS.items():
            context = await browser.new_context(viewport={"width": 1100, "height": 680})
            page = await context.new_page()
            page.set_default_timeout(90000)
            page.on("pageerror", lambda e: errors.append(str(e)))
            await start(page)
            built = await page.evaluate(SETUP, towers)
            check(f"{name}: towers stand", built == len(towers), built)
            await page.evaluate(KEEP)
            await page.evaluate(HOLD, id)
            label = page.locator(f".float.{id}")
            await label.first.wait_for(state="attached")
            check("its name shows where it happens", await label.first.text_content() == name)
            check("the first time it says what it does", name in await page.evaluate("document.querySelector('.toast').textContent"))
            await page.screenshot(path=f"{OUT}/reaction-{id}-play.png")
            await page.evaluate("window.letGo()")
            # The panel of the last tower names it too.
            kind, x, y = towers[-1][:3]
            await page.evaluate("game.sim.lives = 1e6")
            at = await page.evaluate("([x, y]) => game.screenOf(x + 1, y + 1)", [x, y])
            await page.mouse.click(at["x"], at["y"] - 8)
            await page.wait_for_selector(".tower:not([hidden])")
            check("the tower's panel names it", name in (await page.text_content(".tower")))
            await page.screenshot(path=f"{OUT}/reaction-{id}-panel.png")
            await page.evaluate("game.sim.lives = 1; game.sim.enemies.forEach((e) => { e.health = e.maxHealth = 1e6; }); clearInterval(window.keep)")
            await page.evaluate("for (let i = 0; i < 3000 && !game.sim.isOver; i++) game.match.step()")
            await page.wait_for_selector(".end:not([hidden])")
            check("the end counts it", name in await page.text_content(".end p"), await page.text_content(".end p"))
            await context.close()

            page = await browser.new_page(viewport={"width": 900, "height": 600})
            page.set_default_timeout(200000)
            page.on("pageerror", lambda e: errors.append(str(e)))
            await start(page)
            await page.evaluate(SETUP, towers)
            picture = await page.evaluate(SHOT, id)
            check("close up", picture is not None)
            if picture: open(f"{OUT}/reaction-{id}.png", "wb").write(base64.b64decode(picture.split(",")[1]))
            await page.close()
        # The panel on a phone, upright and on its side.
        for width, height in ((390, 700), (740, 360)):
            page = await browser.new_page(viewport={"width": width, "height": height})
            page.set_default_timeout(90000)
            await start(page)
            await page.evaluate(SETUP, [["mage", 9, 8, 1, None], ["cannon", 9, 12, 1, None], ["bolt", 12, 8, 3, None]])
            await page.wait_for_timeout(600)
            for name, x, y in (("bolt", 12, 8), ("cannon", 9, 12), ("mage", 9, 8)):
                at = await page.evaluate("([x, y]) => game.screenOf(x + 1, y + 1)", [x, y])
                await page.mouse.click(at["x"], at["y"] - 4)
                await page.wait_for_selector(".tower:not([hidden])")
                box = await page.evaluate("(() => { const b = document.querySelector('.tower').getBoundingClientRect(); return [b.left, b.top, b.right, b.bottom].map(Math.round); })()")
                check(f"{width}x{height}: {name} panel fits", box[0] >= 0 and box[1] >= 0 and box[2] <= width and box[3] <= height, f"{box[3] - box[1]} px high")
                check("and the power button makes room", await page.evaluate("getComputedStyle(document.querySelector('.power')).visibility") == "hidden")
                await page.screenshot(path=f"{OUT}/phone-{width}-{name}.png")
                await page.keyboard.press("Escape")
            await page.close()
        check("no errors", not errors, errors)
        await browser.close()
    sys.exit(bool(failed))

asyncio.run(main())
