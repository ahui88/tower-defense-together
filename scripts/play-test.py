# Browser test: plays with a real mouse and keyboard, and takes screenshots.
# Usage: npm run build && npm run preview, then
#        python3 scripts/play-test.py http://localhost:4173/ /tmp/shots
# Needs: pip install playwright, and Chrome at /usr/bin/google-chrome.
# It checks that things work. How they feel is for a person to judge.
import asyncio, os, sys
from playwright.async_api import async_playwright

URL, OUT = sys.argv[1], sys.argv[2]
os.makedirs(OUT, exist_ok=True)
FLAGS = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"]
failed = []

def check(name, ok, detail=""):
    print(("ok    " if ok else "FAIL  ") + name, detail)
    if not ok: failed.append(name)

async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=FLAGS)
        page = await browser.new_page(viewport={"width": 1280, "height": 720})
        errors = []
        page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
        page.on("pageerror", lambda e: errors.append(str(e)))
        await page.goto(URL)
        await page.wait_for_function("window.game")
        await page.evaluate("game.stage.loaded"); await page.wait_for_timeout(1500)
        check("the detailed models load", await page.evaluate("game.stage.hasModels"))
        shot = lambda name: page.screenshot(path=f"{OUT}/{name}.png")
        ev = page.evaluate
        at = lambda x, y: ev(f"game.screenOf({x + 1}, {y + 1})")  # middle of a tower whose corner is x, y
        async def click(x, y, **kw):
            s = await at(x, y); await page.mouse.click(s["x"], s["y"], **kw); await page.wait_for_timeout(400)
        async def drag(a, b):
            s, e = await at(*a), await at(*b)
            await page.mouse.move(s["x"], s["y"]); await page.mouse.down()
            await page.mouse.move((s["x"] + e["x"]) / 2, (s["y"] + e["y"]) / 2); await page.mouse.move(e["x"], e["y"])
            await page.mouse.up(); await page.wait_for_timeout(400)

        await shot("1-start")
        check("the splash screen comes first", await page.is_visible(".splash") and not await page.is_visible(".start"))
        await page.keyboard.press("Space")
        check("any key opens the menu", await page.is_visible(".start") and not await page.is_visible(".splash"))
        await page.click('.start [data-map="spiral"]'); await page.wait_for_timeout(600)
        await shot("1-spiral")
        await page.click('.start [data-map="switchback"]')
        await page.click(".alone"); await page.keyboard.press("2")
        await click(6, 7)
        check("a tower stands beside a fixed road", await ev("game.sim.towers.length") == 1)
        await click(8, 4)
        check("nothing can be built on the road", await ev("game.sim.towers.length") == 1, await page.text_content(".toast"))
        s = await at(12, 7); await page.mouse.move(s["x"], s["y"]); await page.wait_for_timeout(500)
        check("the preview counts the road it covers", "Covers" in (await page.text_content(".hint")), await page.text_content(".hint"))
        await shot("1-road")
        await page.keyboard.press("Escape"); await page.keyboard.press("p"); await page.click(".paused .leave")
        await page.click('.start [data-map="open"]')
        await page.click(".alone")
        await page.keyboard.press("1")
        await click(8, 12)
        check("1 and a click build a Bolt", await ev("game.sim.towers.length") == 1)
        await drag((6, 12), (0, 12))
        check("dragging builds a wall", await ev("game.sim.towers.length") == 5, await ev("game.sim.towers.map(t => [t.x, t.y].join()).join(' ')"))
        s = await at(10, 12); await page.mouse.move(s["x"], s["y"]); await page.wait_for_timeout(500)
        await shot("2-ghost")
        check("the preview tells how much longer the path gets", "Path +" in (await page.text_content(".hint")), await page.text_content(".hint"))
        await page.keyboard.press("Escape")
        await click(8, 12)
        await page.wait_for_selector(".tower:not([hidden])")
        await shot("3-selected")
        await page.keyboard.press("u"); await page.wait_for_timeout(400)
        check("U upgrades", await ev("game.sim.towers.some(t => t.level === 2)"))
        gold = await ev("game.sim.gold[0]")
        await page.click('[data-do="sell"]'); await page.wait_for_timeout(400)
        check("selling between waves returns everything", await ev("game.sim.gold[0]") == gold + 50)
        await page.keyboard.press("3"); await click(8, 12)
        await page.keyboard.press("Escape")
        n = await ev("game.sim.towers.length")
        await page.keyboard.press("1"); a, b, c = await at(0, 20), await at(4, 20), await at(10, 20)
        await page.mouse.move(a["x"], a["y"]); await page.mouse.down(); await page.mouse.move(b["x"], b["y"]); await page.wait_for_timeout(300)
        await page.mouse.down(button="right"); await page.mouse.move(c["x"], c["y"]); await page.wait_for_timeout(300)
        await page.mouse.up(button="right"); await page.mouse.up()
        check("a right click stops a wall", await ev("game.sim.towers.length") <= n + 3, await ev("game.sim.towers.length") - n)
        for x in (0, 2, 4):
            await click(x, 20)
            if await page.is_visible(".tower"): await page.keyboard.press("x"); await page.wait_for_timeout(200)
        check("the test wall is sold again", await ev("game.sim.towers.length") == n)
        await page.keyboard.press("Space"); await page.wait_for_timeout(400)
        check("Space starts the wave", await ev("game.sim.wave") == 1)
        await page.keyboard.press("p"); t = await ev("game.sim.tick"); await page.wait_for_timeout(500)
        check("P pauses", await ev("game.sim.tick") == t)
        await page.keyboard.press("p")
        await page.mouse.move(640, 300); await page.mouse.wheel(0, -600); await page.wait_for_timeout(300)
        check("the wheel zooms", await ev("game.zoom") < 0.9)
        await page.wait_for_function("game.sim.enemies.some(e => e.y > 9000)", timeout=60000)
        await shot("4-zoomed-fight")
        await page.mouse.wheel(0, 2000)

        # A big, messy wave: give ourselves gold and build a real maze.
        await ev("""(() => { const s = game.sim; s.gold[0] = 6000; s.lives = 500;
          const kinds = ['bolt', 'cannon', 'bolt', 'mage'];
          [15, 9, 18, 6].forEach((y) => { for (let i = 0; i < 9; i++)
            game.match.send({ type: 'build', player: 0, kind: kinds[i % 4], x: y % 2 ? 18 - i * 2 : i * 2, y }); }); game.speed = 8; })()""")
        await page.wait_for_function("game.sim.wave >= 2 && game.sim.towers.length > 20", timeout=120000)
        await ev("game.sim.towers.forEach((t, i) => { if (i % 3 === 0) { t.level = 1 + i % 2 + 1; if (t.kind === 'mage') t.path = ['fire', 'ice', 'storm'][i % 5 % 3]; } })")
        for _ in range(60):
            if await ev("game.sim.wave >= 9 || game.sim.isOver"): break
            await page.keyboard.press("Space"); await page.wait_for_timeout(700)
        await ev("game.speed = 1")
        try: await page.wait_for_function("game.sim.enemies.length > 14", timeout=60000)
        except Exception: pass
        await shot("5-big-wave")
        await ev("game.sim.lives = 1; game.sim.towers = []; game.sim.blocked.fill(0); game.speed = 8")
        for _ in range(80):
            if await ev("game.sim.isOver"): break
            await page.keyboard.press("Space"); await page.wait_for_timeout(500)
        await page.wait_for_selector(".end:not([hidden])")
        await shot("6-end")
        await page.click(".end .again"); await page.wait_for_timeout(400)
        check("Play again starts fresh", await ev("game.sim.wave === 0 && game.sim.gold[0] === 200"))

        phone = await (await browser.new_context(viewport={"width": 390, "height": 844}, has_touch=True, is_mobile=True, device_scale_factor=2)).new_page()
        phone.on("pageerror", lambda e: errors.append("phone: " + str(e)))
        await phone.goto(URL); await phone.wait_for_function("window.game"); await phone.wait_for_timeout(1000)
        await phone.screenshot(path=f"{OUT}/7-phone-start.png")
        await phone.tap(".splash"); await phone.tap('.start [data-map="open"]'); await phone.tap(".alone"); await phone.tap('[data-kind="bolt"]')
        s = await phone.evaluate("game.screenOf(9, 13)")
        await phone.touchscreen.tap(s["x"], s["y"]); await phone.wait_for_timeout(400)
        await phone.screenshot(path=f"{OUT}/8-phone-ghost.png")
        check("one tap only shows the tower", await phone.evaluate("game.sim.towers.length") == 0)
        await phone.touchscreen.tap(s["x"], s["y"]); await phone.wait_for_timeout(500)
        check("a second tap builds it", await phone.evaluate("game.sim.towers.length") == 1)
        await phone.tap('[data-kind="bolt"]'); await phone.touchscreen.tap(s["x"], s["y"]); await phone.wait_for_timeout(500)
        await phone.screenshot(path=f"{OUT}/9-phone-tower.png")
        box = await phone.evaluate("document.querySelector('.tower').getBoundingClientRect().top")
        core = await phone.evaluate("game.screenOf(10, 28).y")
        check("the tower buttons leave the field free", box > core, f"{box:.0f} > {core:.0f}")
        await phone.tap('[data-do="upgrade"]', timeout=20000); await phone.wait_for_timeout(500)
        check("a tap upgrades on a phone", await phone.evaluate("game.sim.towers[0].level") == 2)
        check("no errors", not errors, "; ".join(errors)[:600])
        await browser.close()
    sys.exit(1 if failed else 0)

asyncio.run(main())
