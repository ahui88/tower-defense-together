# Two real browser windows play together through a relay.
# Usage: npm run relay, npm run build && npm run preview, then
#        python3 scripts/duo-test.py "http://localhost:4173/?relay=local" /tmp/shots
import asyncio, os, sys
from playwright.async_api import async_playwright

URL, OUT = sys.argv[1], sys.argv[2]
os.makedirs(OUT, exist_ok=True)
FLAGS = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"]
failed = []

def check(name, ok, detail=""):
    print(("ok    " if ok else "FAIL  ") + name, detail)
    if not ok: failed.append(name)

async def same(a, b):
    """Pause, let both finish, compare fingerprints."""
    await a.evaluate("game.session.tell({t: 'pause', paused: true})")
    await a.wait_for_timeout(1500)
    was = None
    for _ in range(15):  # until both stand still on the same tick
        x, y = [await p.evaluate("[game.sim.tick, game.sim.fingerprint()]") for p in (a, b)]
        if x[0] == y[0] and [x, y] == was: break
        was = [x, y]
        await a.wait_for_timeout(700)
    await a.evaluate("game.session.tell({t: 'pause', paused: false})")
    await a.wait_for_timeout(500)
    return x == y, f"{x} {y}"

async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=FLAGS)
        errors = []
        async def window():
            page = await (await browser.new_context(viewport={"width": 1100, "height": 680})).new_page()
            page.on("pageerror", lambda e: errors.append(str(e)))
            return page
        a, b = await window(), await window()
        await a.goto(URL); await a.wait_for_function("window.game")
        await a.click(".splash"); await a.click(".friends"); await a.fill(".name [autocomplete=nickname]", "Ann"); await a.keyboard.press("Enter")
        await a.wait_for_selector(".seats li")
        link = await a.input_value(".invite input")
        check("a link to share", "#room=" in link, link)
        await a.screenshot(path=f"{OUT}/d1-lobby.png")
        code = await a.inner_text(".room-code b")
        check("and a code to read out", code.replace("-", "") == link.split("#room=")[1], code)
        await b.goto(URL); await b.wait_for_function("window.game")
        await b.click(".splash"); await b.click(".friends"); await b.fill(".name [autocomplete=nickname]", "<b>Ben</b>")
        await b.fill(".code input", "abcd-23"); await b.keyboard.press("Enter")
        check("a wrong code is explained", "doesn't look right" in await b.inner_text(".code-help"))
        await b.fill(".code input", code.lower()); await b.screenshot(path=f"{OUT}/d1-code.png"); await b.keyboard.press("Enter")
        await a.wait_for_function("document.querySelectorAll('.seats li').length === 2")
        check("names are shown as plain text", await a.locator(".seats b").count() == 0)
        await b.click('.lobby [data-map="open"]')
        await a.wait_for_function("""document.querySelector('.lobby [data-map="open"]').classList.contains('on')""")
        await b.click('.lobby [data-easy="yes"]')
        await b.click('.lobby [data-hero="huntress"]')
        await a.click('.lobby [data-hero="captain"]')
        await b.wait_for_function("document.querySelectorAll('.seats li')[0].textContent.includes('Captain')")
        await a.wait_for_function("document.querySelectorAll('.seats li')[1].textContent.includes('Easy')")
        await a.click('.lobby [data-weather="yes"]')
        await b.wait_for_function("document.querySelector('.lobby [data-weather=yes]').getAttribute('aria-pressed') === 'true'")
        check("the weather is switched on for both", True)
        await b.screenshot(path=f"{OUT}/d1-easy.png")
        await a.click(".together")
        for q in (a, b): await q.wait_for_function("game.sim.players === 2 && game.sim.tick > 5")
        check("each brings their own hero", await a.evaluate("game.sim.heroes.map((h) => h.id).join()") == "captain,huntress" == await b.evaluate("game.sim.heroes.map((h) => h.id).join()"))
        check("only Ben chose Easy", await a.evaluate("game.sim.setup.easy.join()") == "false,true" == await b.evaluate("game.sim.setup.easy.join()"))
        check("both are in, on different sides", [await a.evaluate("game.me"), await b.evaluate("game.me")] == [0, 1])
        sky = [await q.evaluate("game.sim.forecast.join()") for q in (a, b)]
        check("both get the same weather", sky[0] == sky[1] and "rain" in sky[0], sky[0])

        async def until(q, what):  # a slow computer may take a few seconds; the check after it decides
            try: await q.wait_for_function(what, timeout=15000)
            except Exception: pass
        async def build(q, key, x, y):
            await q.keyboard.press(key)
            s = await q.evaluate(f"game.screenOf({x + 1}, {y + 1})")
            await q.mouse.click(s["x"], s["y"]); await q.wait_for_timeout(700); await q.keyboard.press("Escape")
        await build(a, "1", 8, 10); await build(b, "2", 30, 10); await build(b, "1", 8, 14)
        towers = "game.sim.towers.map(t => [t.kind, t.owner, t.x, t.y].join()).join(' ')"
        await a.wait_for_timeout(500)
        ta, tb = await a.evaluate(towers), await b.evaluate(towers)
        check("both see both towers, and lanes are private", ta == tb and len(ta.split()) == 2, ta)
        await b.click(".give")
        await until(a, "game.sim.gold[0] === 205")
        check("gold can be given", await a.evaluate("game.sim.gold[0]") == 205, await a.evaluate("game.sim.gold.join()"))
        await a.keyboard.press("Space"); await a.wait_for_timeout(700)
        check("one player alone doesn't start the wave", await a.evaluate("game.sim.wave") == 0, await a.text_content(".call"))
        await b.screenshot(path=f"{OUT}/d2-ready.png")
        await b.keyboard.press("Space"); await until(a, "game.sim.wave === 1")
        check("both together do", await a.evaluate("game.sim.wave") == 1)
        await b.keyboard.press("c")
        at = await b.evaluate("game.screenOf(10, 12)")
        await b.mouse.move(at["x"], at["y"]); await b.mouse.click(at["x"], at["y"])
        await a.wait_for_function("game.sim.heroes[1].recharge > 0")
        check("a friend's power shows on both", await a.evaluate("game.sim.heroes[0].recharge") == 0)
        await a.wait_for_timeout(6000)
        check("same match on both", *(await same(a, b)))
        await a.screenshot(path=f"{OUT}/d3-fight.png")

        await b.reload(); await b.wait_for_selector(".cover.name:not([hidden])")
        await a.wait_for_function("game.sim.away[1]")
        await a.wait_for_timeout(600); await a.screenshot(path=f"{OUT}/d4-away.png")
        await b.keyboard.press("Enter")
        await b.wait_for_function("game.sim.players === 2 && game.sim.tick > 100", timeout=20000)
        await a.wait_for_function("!game.sim.away[1]")
        check("reloading the page brings you back to your seat", await b.evaluate("game.me") == 1)
        check("and to the same match", *(await same(a, b)))
        await a.keyboard.press("f"); await b.wait_for_timeout(500)
        check("speed is shared", await b.evaluate("game.speed") == 2)
        await a.keyboard.press("f"); await b.wait_for_timeout(500)
        check("triple speed too", await b.evaluate("game.speed") == 3)
        await b.wait_for_function("game.sim.isOver", timeout=400000)
        await a.wait_for_selector(".cover.end:not([hidden])"); await b.wait_for_selector(".cover.end:not([hidden])")
        await a.screenshot(path=f"{OUT}/d5-end.png")
        await a.click(".again"); await b.click(".again"); await b.wait_for_timeout(500)
        await b.click(".together")
        await a.wait_for_function("game.sim.players === 2 && game.sim.tick < 200 && !game.sim.isOver", timeout=15000)
        check("a second match starts from the lobby", True)
        check("no errors", not errors, "; ".join(errors)[:500])
        await browser.close()
    sys.exit(1 if failed else 0)

asyncio.run(main())
