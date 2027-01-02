"""Plays each hero in a real browser: choose, start, aim the power, use it, on desktop and phone.

    npm run build && npx vite preview --port 4173 &
    python3 scripts/hero-test.py http://localhost:4173/ [folder for pictures]
"""
import asyncio, sys
from playwright.async_api import async_playwright

URL, OUT = sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else "/tmp"
HEROES = ["warden", "huntress", "runekeeper", "captain"]
failed = []

def check(what, ok, more=""):
    print("ok   " if ok else "FAIL ", what, more, flush=True)
    if not ok: failed.append(what)

# Towers beside the road and a crowd on it, played without drawing every tick.
SCENE = """(hero) => { const { sim, match, stage } = game;
  sim.gold[0] = 1e5; sim.lives = 1e6;
  for (const [kind, x, y] of [['bolt', 3, 9], ['cannon', 5, 9], ['bolt', 9, 9], ['mage', 3, 6], ['bolt', 9, 14]]) match.send({ type: 'build', player: 0, kind, x, y });
  match.step(); match.send({ type: 'callWave', player: 0 });
  for (let i = 0; i < 260; i++) { match.step(); sim.enemies.forEach((e) => { e.health = e.maxHealth = 1e6; }); }
  return sim.enemies.length; }"""

async def start(page, hero):
    await page.goto(URL)
    await page.wait_for_function("window.game")
    await page.evaluate("game.stage.loaded")
    await page.click(".splash")
    await page.click(f'.start [data-hero="{hero}"]')
    await page.click('.start [data-map="switchback"]')
    await page.click('.start [data-light="day"]')

# A free spot for the hero away from where they stand, well inside the screen and clear of the panels.
SPOT = """() => { const { sim } = game, hero = sim.heroes[0], all = [];
  for (let y = 0; y < sim.field.length; y++) for (let x = 0; x < sim.field.width; x++) {
    const at = game.screenOf(x + 0.5, y + 0.5);
    const far = Math.hypot(x - hero.post.x / 1000, y - hero.post.y / 1000);
    if (far > 3 && !sim.towerAt(x, y) && !sim.whyNotMove(x, y) && document.elementFromPoint(at.x, at.y)?.tagName === 'CANVAS') all.push({ ...at, far });
  }
  return all.sort((a, b) => a.far - b.far)[0]; }"""
POST = "(() => { const h = game.sim.heroes[0]; return `${h.post.x},${h.post.y}`; })()"

async def check_buttons(page):
    """The left button sends the selected hero, the right one only lets go."""
    await start(page, "captain")
    await page.click(".alone")
    await page.wait_for_timeout(500)
    for what in ("right click", "Esc"):
        await page.click(".hero")
        await page.wait_for_timeout(300)
        check(f"{what}: the hero is selected first", await page.is_visible(".tower"))
        at, post = await page.evaluate(SPOT), await page.evaluate(POST)
        if what == "Esc": await page.keyboard.press("Escape")
        else: await page.mouse.click(at["x"], at["y"], button="right")
        await page.wait_for_timeout(400)
        check(f"{what}: deselects the hero", not await page.is_visible(".tower"))
        check(f"{what}: moves nobody", await page.evaluate(POST) == post)
    await page.click(".hero")
    await page.wait_for_timeout(300)
    at, post = await page.evaluate(SPOT), await page.evaluate(POST)
    await page.mouse.click(at["x"], at["y"])
    await page.wait_for_timeout(400)
    check("left click: moves the hero", await page.evaluate(POST) != post)
    check("left click: keeps the hero selected", await page.is_visible(".tower"))

async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"])
        errors = []
        page = await browser.new_page(viewport={"width": 1100, "height": 680})
        page.set_default_timeout(60000)
        page.on("pageerror", lambda e: errors.append(str(e)))
        for hero in HEROES:
            await start(page, hero)
            await page.screenshot(path=f"{OUT}/hero-menu.png")
            await page.click(".alone")
            check(f"{hero}: is in the match", await page.evaluate("game.sim.heroes[0].id") == hero)
            await page.keyboard.press("c")
            check("the power waits for a wave", await page.evaluate("!document.querySelector('.power').classList.contains('on')"))
            await page.evaluate(SCENE, hero)
            await page.wait_for_timeout(700)
            at = await page.evaluate("""() => { const e = game.sim.enemies.filter((e) => e.kind === 'walker')[3] ?? game.sim.enemies[0]; const tower = game.sim.towers[1];
              const s = game.sim.heroes[0].id === 'captain' ? { x: tower.x + 1, y: tower.y + 1 } : { x: e.x / 1000, y: e.y / 1000 }; return game.screenOf(s.x, s.y); }""")
            await page.mouse.move(at["x"], at["y"])
            await page.keyboard.press("p")  # paused, so the crowd stays under the pointer
            await page.keyboard.press("p")
            await page.click(".power")
            await page.mouse.move(at["x"] + 1, at["y"])
            await page.wait_for_timeout(500)
            check("the circle shows what it catches", await page.is_visible(".hint"), await page.inner_text(".hint"))
            await page.screenshot(path=f"{OUT}/hero-{hero}-aim.png")
            await page.mouse.dblclick(at["x"], at["y"])
            await page.wait_for_function("game.sim.heroes[0].recharge > 0")
            check("a double click selects nobody", not await page.is_visible(".tower"))
            await page.wait_for_timeout(450)
            await page.screenshot(path=f"{OUT}/hero-{hero}-power.png")
            check("and it needs time to come back", " s" in await page.inner_text(".power small"))
            await page.click(".hero")
            await page.wait_for_timeout(300)
            check("the panel explains the hero", "Train" in await page.inner_text(".tower"))
            await page.screenshot(path=f"{OUT}/hero-{hero}-panel.png")
        await check_buttons(page)
        await page.reload()
        await page.wait_for_function("window.game")
        check("the choice is remembered", await page.evaluate("game.sim.heroes[0].id") == "captain")
        await page.close()

        for name, width, height in (("tall", 390, 844), ("wide", 844, 390)):
            context = await browser.new_context(viewport={"width": width, "height": height}, has_touch=True, is_mobile=True)
            page = await context.new_page()
            page.set_default_timeout(60000)
            page.on("pageerror", lambda e: errors.append(str(e)))
            await start(page, "runekeeper")
            await page.screenshot(path=f"{OUT}/hero-{name}-menu.png")
            await page.tap(".alone")
            await page.tap(".hero")
            await page.wait_for_timeout(300)
            at, post = await page.evaluate(SPOT), await page.evaluate(POST)
            await page.touchscreen.tap(at["x"], at["y"])
            await page.wait_for_timeout(400)
            check(f"{name}: a tap moves the hero", await page.evaluate(POST) != post)
            check(f"{name}: and gives the tower buttons back", not await page.is_visible(".tower"))
            await page.evaluate(SCENE, "runekeeper")
            await page.tap(".power")
            at = await page.evaluate("game.screenOf(8, 12)")
            await page.touchscreen.tap(at["x"], at["y"])
            await page.wait_for_timeout(400)
            check(f"{name}: one tap only shows it", await page.evaluate("game.sim.heroes[0].recharge") == 0)
            await page.screenshot(path=f"{OUT}/hero-{name}-aim.png")
            await page.touchscreen.tap(at["x"] + 3, at["y"])
            await page.wait_for_timeout(600)
            check(f"{name}: a second tap uses it", await page.evaluate("game.sim.heroes[0].recharge") > 0)
            await context.close()
        check("no errors", not errors, " ".join(errors)[:400])
        await browser.close()
    sys.exit(1 if failed else 0)

asyncio.run(main())
