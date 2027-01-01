"""Relics in a real browser: the choice opens between waves, time waits, keys and clicks work, it can wait, and phones have room.

    npm run build && npx vite preview --port 4173 &
    python3 scripts/relic-test.py http://localhost:4173/ [folder for pictures]
"""
import asyncio, sys
from playwright.async_api import async_playwright

URL, OUT = sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else "/tmp"
failed = []

def check(what, ok, more=""):
    print("ok   " if ok else "FAIL ", what, more, flush=True)
    if not ok: failed.append(what)

# Plays on without the clock until a choice waits. Everyone at the gate falls at once.
ON = """(early) => { const { sim, match } = game; sim.gold[0] = 1e5; sim.lives = 1e6;
  if (!sim.towers.length) for (const [kind, x, y] of [['bolt', 9, 8], ['cannon', 12, 8], ['bolt', 9, 12]]) { match.send({ type: 'build', player: 0, kind, x, y }); match.step(); }
  const had = sim.relics[0].length, before = sim.offers[0].join();
  for (let i = 0; i < 9000 && (sim.offers[0].join() === before); i++) {
    if (!sim.whyNotCall(0) && (early || sim.isBetweenWaves)) match.send({ type: 'callWave', player: 0 });
    match.step(); sim.enemies.forEach((e) => { e.health = Math.min(e.health, 1); });
  }
  return [sim.wave, sim.phase, sim.offers[0]]; }"""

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
        page = await browser.new_page(viewport={"width": 1100, "height": 680})
        page.set_default_timeout(60000)
        page.on("pageerror", lambda e: errors.append(str(e)))
        await start(page)
        check("nothing to choose at first", not await page.is_visible(".offer") and not await page.is_visible(".relic-call"))
        wave, phase, offer = await page.evaluate(ON, False)
        await page.wait_for_selector(".offer:not([hidden])")
        check("the choice opens after wave 2", wave == 2 and phase == "break" and await page.locator(".offer [data-relic]").count() == 3, offer)
        tick = await page.evaluate("game.sim.tick"); await page.wait_for_timeout(1500)
        check("time waits", await page.evaluate("game.sim.tick") == tick)
        await page.screenshot(path=f"{OUT}/relic-offer.png")
        await page.evaluate("() => { const m = game.match, old = m.send.bind(m); m.send = (c) => { window.sent = c.type; old(c); }; }")
        await page.click(".call"); await page.keyboard.press("t")
        check("nothing else happens meanwhile", await page.evaluate("window.sent ?? null") is None)
        await page.keyboard.press("2")
        await page.wait_for_function("game.sim.relics[0].length === 1")
        check("a key takes the second one", await page.evaluate("game.sim.relics[0][0]") == offer[1])
        check("and places no tower", await page.locator(".card.on").count() == 0)
        check("it closes, and time goes on", not await page.is_visible(".offer"))
        await page.wait_for_selector(".relics [data-own]")
        await page.screenshot(path=f"{OUT}/relic-own.png")
        await page.evaluate(ON, False)
        await page.wait_for_selector(".offer:not([hidden])"); await page.wait_for_timeout(600)
        # A key pressed as it opens was meant for a tower.
        await page.keyboard.press("Escape"); await page.wait_for_selector(".relic-call:not([hidden])"); await page.evaluate("setTimeout(() => document.querySelector('.relic-call').click(), 300)")
        seen = await page.evaluate("""new Promise((r) => { const box = document.querySelector('.offer'); new MutationObserver((_, o) => { if (box.hidden) return; o.disconnect();
          window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Digit1' })); r([game.sim.relics[0].length, box.hidden, Math.round(performance.now())]); }).observe(box, { attributes: true }); if (!box.hidden) r('was open'); })""")
        await page.wait_for_timeout(700)
        check("a key pressed too early takes nothing", await page.evaluate("game.sim.relics[0].length") == 1 and await page.is_visible(".offer"), seen)
        await page.keyboard.press("Escape")
        await page.wait_for_selector(".relic-call:not([hidden])")
        check("it can wait", not await page.is_visible(".offer") and not await page.evaluate("game.isPaused"))
        await page.click(".relic-call"); await page.wait_for_selector(".offer:not([hidden])"); await page.wait_for_timeout(600)
        await page.locator(".offer [data-relic]").first.click()
        await page.wait_for_function("game.sim.relics[0].length === 2")
        check("a click takes one", True)
        await page.evaluate("game.sim.lives = 1; game.sim.towers.length = 0; for (let i = 0; i < 20000 && !game.sim.isOver; i++) game.match.step()")
        await page.wait_for_selector(".end:not([hidden])")
        check("the end names them", "Your relics:" in await page.text_content(".end p"))
        await page.click(".end .again"); await page.wait_for_timeout(500)
        check("a new match starts without any", await page.locator(".relics [data-own]").count() == 0)
        await page.close()
        for width, height in ((390, 700), (740, 360), (320, 568)):
            page = await browser.new_page(viewport={"width": width, "height": height})
            page.set_default_timeout(60000)
            await start(page); await page.evaluate(ON, False)
            await page.wait_for_selector(".offer:not([hidden])"); await page.wait_for_timeout(600)
            box = await page.evaluate("(() => { const o = document.querySelector('.offer'), b = o.getBoundingClientRect(); return [b.left, b.top, innerWidth - b.right, innerHeight - b.bottom, o.clientHeight - o.scrollHeight].map(Math.round); })()")
            check(f"{width}x{height}: it fits", min(box) >= 0, box)
            await page.screenshot(path=f"{OUT}/relic-{width}.png")
            await page.locator(".offer [data-relic]").first.click()
            await page.wait_for_selector(".relics [data-own]"); await page.wait_for_timeout(500)
            await page.screenshot(path=f"{OUT}/relic-{width}-own.png")
            await page.close()
        # The hound, up close.
        page = await browser.new_page(viewport={"width": 1100, "height": 680}); page.set_default_timeout(60000)
        page.on("pageerror", lambda e: errors.append(str(e)))
        await start(page)
        got = await page.evaluate("""async () => { const { sim, match, stage } = game; sim.lives = 1e6; let V; const draw = stage.draw.bind(stage); stage.draw = (s, v, ...r) => { V = v; draw(s, v, ...r); };
          await new Promise((r) => setTimeout(r, 900)); window.requestAnimationFrame = () => 0; await new Promise((r) => setTimeout(r, 300));
          let it; for (let i = 0; i < 9000 && !it; i++) { if (!sim.whyNotCall(0)) match.send({ type: 'callWave', player: 0 }); match.step(); it = sim.enemies.find((e) => e.kind === 'treasure'); }
          if (!it) return null; for (let i = 0; i < 40; i++) { match.step(); stage.notice(sim.events); draw(sim, V, 1, 0.05, null, 0); }
          const { width, length } = sim.field; for (let i = 0; i < 2; i++) draw(sim, { ...V, x: it.x / 1000 - width / 2, z: length / 2 - it.y / 1000, distance: 8 }, 1, 0.03, null, 0);
          return document.querySelector('canvas').toDataURL('image/png'); }""")
        check("the Treasure hound comes", got is not None)
        if got:
            import base64; open(f"{OUT}/hound.png", "wb").write(base64.b64decode(got.split(",")[1]))
        check("no errors", not errors, errors)
        await browser.close()
    sys.exit(bool(failed))

asyncio.run(main())
