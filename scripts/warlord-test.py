"""The Warlord's lesson, saboteurs and weather in a real browser.

    npm run build && npx vite preview --port 4173 &
    python3 scripts/warlord-test.py http://localhost:4173/ [folder for pictures]
"""
import asyncio, base64, sys
from playwright.async_api import async_playwright

URL, OUT = sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else "/tmp"
failed = []

def check(what, ok, more=""):
    print("ok   " if ok else "FAIL ", what, more, flush=True)
    if not ok: failed.append(what)

BUILD = """(towers) => { const { sim, match } = game; sim.gold[0] = 1e6; sim.lives = 1e6;
  for (const [kind, x, y, level, path] of towers) { match.send({ type: 'build', player: 0, kind, x, y }); match.step(); const t = sim.towers.at(-1);
    for (let i = 1; i < level; i++) { match.send({ type: 'upgrade', player: 0, id: t.id, ...(i === 1 && path && { path }) }); match.step(); } } }"""
# Plays on without the clock. `what` is checked after every tick.
ON = """(what) => { const { sim, match } = game; const isDone = new Function('sim', 'return ' + what);
  for (let i = 0; i < 40000 && !isDone(sim) && !sim.isOver; i++) { if (sim.offers[0].length) match.send({ type: 'relic', player: 0, id: sim.offers[0][0] }); if (!sim.whyNotCall(0) && sim.isBetweenWaves) match.send({ type: 'callWave', player: 0 }); match.step(); }
  return isDone(sim); }"""
# Draws this very moment up close, without the clock.
CLOSE = """async ([x, y, distance, ticks]) => { const st = game.stage, { sim, match } = game; let V; const draw = st.draw.bind(st); st.draw = (s, v, ...r) => { V = v; draw(s, v, ...r); };
  await new Promise((r) => setTimeout(r, 700)); const raf = window.requestAnimationFrame; window.requestAnimationFrame = () => 0; await new Promise((r) => setTimeout(r, 250));
  const { width, length } = sim.field; const at = { ...V, x: x - width / 2, z: length / 2 - y, distance };
  for (let i = 0; i < ticks; i++) { match.step(); st.notice(sim.events); draw(sim, at, 1, 0.05, null, 0); }
  for (let i = 0; i < 2; i++) draw(sim, at, 1, 0.03, null, 0);
  return document.querySelector('canvas').toDataURL('image/png'); }"""

async def start(page, weather, light="day"):
    await page.goto(URL)
    await page.wait_for_function("window.game")
    await page.evaluate("game.stage.loaded")
    await page.click(".splash")
    await page.click('.start [data-map="switchback"]')
    await page.click(f'.start [data-light="{light}"]')
    await page.click(f'.start [data-weather="{"yes" if weather else "no"}"]')
    return page

async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"])
        errors = []
        async def new(width=1100, height=680):
            page = await browser.new_page(viewport={"width": width, "height": height})
            page.set_default_timeout(60000)
            page.on("pageerror", lambda e: errors.append(str(e)))
            return page
        def save(name, url): open(f"{OUT}/{name}.png", "wb").write(base64.b64decode(url.split(",")[1]))

        # ── Weather, on and off
        page = await new()
        await start(page, False); await page.click(".alone")
        check("off: no forecast, nothing changes", not await page.is_visible(".forecast") and await page.evaluate("game.sim.forecast.every((w) => w === 'clear')"))
        await start(page, True)
        await page.screenshot(path=f"{OUT}/w-menu.png")
        await page.click(".alone")
        check("on: a forecast for every wave", await page.locator(".forecast span").count() == 10, await page.evaluate("game.sim.forecast.join()"))
        await page.click(".forecast"); await page.wait_for_timeout(200)
        check("a click explains it", "Wave 1" in await page.text_content(".toast"), await page.text_content(".toast"))
        await page.evaluate(BUILD, [["bolt", 9, 8, 3, None], ["cannon", 12, 8, 2, None], ["mage", 9, 12, 3, "fire"]])
        for id in ("fog", "wind", "sun"):
            await page.evaluate("(id) => { const s = game.sim; s.forecast = s.forecast.map((w, i) => (i === s.wave ? id : w)); }", id)
            await page.evaluate(ON, "!sim.isBetweenWaves")
            await page.wait_for_function(f"game.stage.air.{id} > 0.9")
            await page.screenshot(path=f"{OUT}/w-{id}.png")
            check(f"{id} is seen and counts", await page.evaluate("game.sim.weather") == id)
            await page.evaluate(ON, "sim.isBetweenWaves")
        await page.close()
        page = await new(); await start(page, True); await page.reload(); await page.wait_for_function("window.game"); await page.click(".splash")
        check("the choice is remembered", await page.get_attribute('.start [data-weather="yes"]', "aria-pressed") == "true")
        await page.close()

        # ── Saboteurs
        page = await new()
        await start(page, False); await page.click(".alone")
        await page.evaluate(BUILD, [["bolt", 9, 8, 1, None], ["mage", 12, 8, 1, None], ["bolt", 9, 12, 3, None]])
        await page.evaluate("game.sim.towers.forEach((t) => { t.wait = 1e7; })")
        check("the board warns without saying when", "Saboteurs from wave 5" in await page.text_content(".wave"), await page.text_content(".wave"))
        percent = lambda: page.text_content(".tower [data-do=sell]")
        for (x, y), worth in {(10, 9): "100%", (10, 13): "70%"}.items():
            spot = await page.evaluate(f"game.screenOf({x}, {y})"); await page.mouse.click(spot["x"], spot["y"] - 8)
            await page.wait_for_function(f"document.querySelector('.tower [data-do=sell]').textContent.includes('{worth}')")
            check(f"the button says what it sells for: {worth}", True, await percent())
            await page.screenshot(path=f"{OUT}/s-sell-{worth[:-1]}.png"); await page.keyboard.press("Escape"); await page.wait_for_timeout(200)
        check("a saboteur climbs a tower", await page.evaluate(ON, "sim.climbers.some((c) => c.ticks > 20)"), await page.evaluate("[game.sim.wave, game.sim.climbers.map((c) => [c.tower, c.stays / 20])]"))
        await page.wait_for_selector(".alerts button")
        await page.screenshot(path=f"{OUT}/s-alert.png")
        await page.click(".alerts button")
        check("a click on the sign sends the hero", await page.evaluate("game.sim.heroes[0].isSent") or await page.wait_for_function("game.sim.heroes[0].isSent") is not None)
        await page.evaluate(ON, "sim.climbers.length === 0")
        await page.evaluate(ON, "sim.climbers.some((c) => c.ticks > 60)")
        at = await page.evaluate("(() => { const t = game.sim.towers.find((t) => t.id === game.sim.climbers[0].tower); return [t.x + 1, t.y + 1]; })()")
        save("s-close", await page.evaluate(CLOSE, [at[0], at[1], 8, 12]))
        await page.close()

        # ── The lesson
        for craft, towers in {"fire": [["mage", 9, 8, 3, "fire"], ["mage", 12, 8, 3, "fire"]], "bolt": [["bolt", 9, 8, 3, None], ["bolt", 12, 8, 3, None]], "ice": [["mage", 9, 8, 3, "ice"], ["mage", 12, 8, 3, "ice"]],
                              "cannon": [["cannon", 9, 8, 3, None], ["cannon", 12, 8, 3, None]], "storm": [["mage", 9, 8, 3, "storm"], ["mage", 12, 8, 3, "storm"]]}.items():
            page = await new()
            await start(page, False); await page.click(".alone")
            await page.evaluate(BUILD, towers)
            await page.evaluate(ON, "sim.lesson !== null")
            check(f"he learns {craft}", await page.evaluate("game.sim.lesson") == craft)
            await page.wait_for_timeout(300)
            check("the board says so", "so far" in await page.text_content(".wave .soon"), await page.text_content(".wave .soon"))
            if craft == "fire":
                await page.evaluate("game.sim.offers[0] = []")
                spot = await page.evaluate("game.screenOf(10, 9)"); await page.mouse.click(spot["x"], spot["y"] - 8)
                await page.wait_for_selector(".tower .warn"); await page.screenshot(path=f"{OUT}/l-panel.png")
            await page.evaluate(ON, "sim.wave === 10 && sim.enemies.some((e) => e.kind === 'boss')")
            e = await page.evaluate("(() => { const e = game.sim.enemies.find((e) => e.kind === 'boss'); return [e.x / 1000, e.y / 1000]; })()")
            save(f"l-{craft}", await page.evaluate(CLOSE, [e[0], e[1], 11, 20]))
            await page.close()

        # ── The lesson and the relic come in the same moment, with the real clock
        for early in (False, True):
            page = await new()
            await start(page, False); await page.click(".alone")
            await page.evaluate(BUILD, [["mage", 9, 8, 3, "fire"], ["mage", 12, 8, 3, "fire"]])
            await page.evaluate(ON, "sim.wave === 5 && sim.enemiesLeft === 1 && sim.enemies.length === 1")
            if early:
                await page.evaluate("game.match.send({ type: 'callWave', player: 0 })")
                await page.wait_for_function("game.sim.wave === 6")
            await page.evaluate("game.sim.enemies.filter((e) => e.wave === 5).forEach((e) => game.sim.hurt(e, 1e9))")
            await page.wait_for_function("game.sim.lesson === 'fire'")
            if not early:
                await page.wait_for_selector(".offer:not([hidden])"); await page.wait_for_timeout(700); await page.keyboard.press("1")
            await page.wait_for_function("document.querySelector('.toast').textContent.includes('wet cloaks')", timeout=30000)
            check(f"the message isn't lost, {'with the next wave called early' if early else 'after choosing a relic'}", True, await page.text_content(".toast"))
            await page.close()

        # ── He looks again, on a wide screen and on a phone
        for width, height in ((1100, 680), (390, 700)):
            page = await new(width, height)
            await start(page, False); await page.click(".alone")
            await page.evaluate(BUILD, [["mage", 9, 8, 3, "fire"], ["mage", 12, 8, 3, "fire"]])
            await page.evaluate("game.sim.wave"); await page.evaluate(ON, "sim.lesson !== null && sim.isBetweenWaves")
            await page.evaluate("(() => { const { sim, match } = game; for (const t of [...sim.towers]) match.send({ type: 'sell', player: 0, id: t.id }); match.step(); })()")
            await page.evaluate(BUILD, [["bolt", 9, 8, 3, None], ["bolt", 12, 8, 3, None], ["bolt", 9, 12, 3, None]])
            await page.evaluate(ON, "sim.wave === sim.secondLook && !sim.isBetweenWaves && sim.enemies.length > 4"); await page.wait_for_timeout(200)
            check("nothing gives away that he is looking", "wet cloaks so far" in await page.text_content(".wave .soon"), await page.text_content(".wave .soon"))
            # In one go, so the clock can't end the wave in between.
            await page.evaluate("(() => { (" + ON + ")('sim.enemiesLeft === 1 && sim.enemies.length === 1'); const { sim } = game; sim.offers[0] = []; sim.owed[0] = 0; sim.enemies.slice().forEach((e) => sim.hurt(e, 1e9)); })()")
            await page.wait_for_function("document.querySelector('.toast').textContent.includes('changed his mind')", timeout=30000)
            check("the message says he changed his mind", True, await page.text_content(".toast"))
            check("and the board follows", "tower shields" in await page.text_content(".wave .soon") and "so far" not in await page.text_content(".wave .soon"), await page.text_content(".wave .soon"))
            await page.wait_for_timeout(300); await page.screenshot(path=f"{OUT}/a-{width}.png")
            await page.close()

        # ── Phones
        for width, height in ((390, 700), (740, 360)):
            page = await new(width, height)
            await start(page, True)
            fits = await page.evaluate("(() => { const p = document.querySelector('.start .panel').getBoundingClientRect(); return [Math.round(p.left), Math.round(innerWidth - p.right)]; })()")
            check(f"{width}x{height}: the menu fits", min(fits) >= 0, fits)
            await page.screenshot(path=f"{OUT}/p-{width}-menu.png")
            check("with the button to start in sight", await page.evaluate("document.querySelector('.alone').getBoundingClientRect().bottom <= innerHeight"))
            await page.click(".alone")
            await page.evaluate(BUILD, [["bolt", 9, 8, 3, None], ["mage", 12, 8, 1, None]])
            spot = await page.evaluate("game.screenOf(10, 9)"); await page.mouse.click(spot["x"], spot["y"] - 8)
            await page.wait_for_selector(".tower [data-do=sell]")
            check("the button says what an upgrade costs in worth", await page.is_visible(".tower .then") and "55%" in await page.text_content(".tower .then"), await page.text_content(".tower [data-do=sell]"))
            await page.screenshot(path=f"{OUT}/p-{width}-sell.png"); await page.click(".tower .close")
            await page.evaluate("game.sim.towers.forEach((t) => { t.wait = 1e7; })")
            await page.evaluate(ON, "sim.climbers.some((c) => c.ticks > 20)")
            await page.wait_for_selector(".alerts button"); await page.wait_for_timeout(300)
            await page.screenshot(path=f"{OUT}/p-{width}-alert.png")
            clear = await page.evaluate("(() => { const all = [document.querySelector('.toast'), ...document.querySelectorAll('.alerts button')].map((e) => e.getBoundingClientRect()); return all.every((a, i) => all.every((b, j) => i === j || a.right <= b.left || b.right <= a.left || a.bottom <= b.top + 1 || b.bottom <= a.top + 1)); })()")
            check("the signs cover neither the message nor each other", clear)
            await page.close()
        check("no errors", not errors, errors)
        await browser.close()
    sys.exit(bool(failed))

asyncio.run(main())
