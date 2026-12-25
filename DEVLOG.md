# Dev log

Newest entries at the top.

---

## 2026-12-25: The maze (Milestone 0)

**Built** (mode: Just build it)
- One player, 3 towers, 10 waves, plain shapes. Your towers are the maze, and the game shows the new path before you build.
- Scripted players that play whole matches (`npm run balance`), and a replay check that multiplayer will rest on.
- Drag to build a whole wall. Works on phones too.

**Learned (concepts)**
- *Measure before you trust a number:* with my first guesses, a player with no maze won every match. Bots showed it in four seconds.
- *One map for everybody:* we measure how far every cell is from the core, once. Each enemy just steps downhill, so hundreds cost no more than one.
- *Same input, same result:* the rules use whole numbers and no clock, so a list of clicks is a perfect replay. Online, only the clicks have to travel.

**Decide after the playtest:** juggling is too strong if you're fast (see `docs/qa/test-plan.md`).

**Next:** Anthony plays. Milestone 1 starts only when he says go.

---

## 2026-12-25: Studio setup

**Decided (Anthony)**
- Co-op mazing, bright stylized fantasy, and friends join by link in a browser.
- Same method as Fable in Space, plus a playtest gate and a Netcode Engineer.

**Written and approved**
- Game Design Document with the Milestone 0 spec, studio guide, six roles.

**Next:** Milestone 0: is mazing fun?
