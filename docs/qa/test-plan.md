# Test plan

**Owner:** QA and Playtest Lead

## Before every push
- `npm test`: the rules, replays, balance promises, camera and placing.
- `npm run build && npm run preview`, then `python3 scripts/play-test.py http://localhost:4173/ /tmp/shots`: real mouse, keyboard and touch. Look at the screenshots too; a check once passed while buttons were hidden.

## Milestone 1 (2026-12-25): failed first, then fixed

| Done when | First pass | After the fixes |
|---|---|---|
| Three maps playable alone, to win or loss | Pass | Pass |
| Nothing can be built on a fixed road, and it never changes | Pass: every cell tried | Pass |
| Two players finish in sync, also with dropouts | **Fail**: no desync in 150 matches, but rejoining after about 8 minutes got you kicked, and rooms got stuck after a match | Pass in the automated tests, with a new test for each |
| Nobody can cheat or crash the others | **Fail**: one odd message stopped the local relay; false reports forced endless replays | Pass in the automated tests |

The fixes were checked by the builder with new tests and by replaying the two-window browser test, not by a second independent pass. For two windows on one computer: `npm run relay`, then `python3 scripts/duo-test.py "http://localhost:4173/?relay=local" /tmp/shots`.

### Known, not fixed
- Fire, lightning, three Mages, or Cannons with ice win both rivers. Cannons alone and Bolts with ice don't; the Cannon is now the weakest choice.
- About 14 level 4 lightning Mages can keep a wave nearly still. No solo match earns enough gold for that, but endless waves will: give the stun a pause then.
- On the open field, a player can fill the shared ground for 1,780 gold and leave the friend no room there.
- Towers built in an absent friend's lane stay the builder's; the friend can't sell them.
- Placing towers in co-op on a phone is fiddly: a cell is about 10 pixels.
- If both players lose their connection at once, the match can be lost.

### Not tested
The relay on Cloudflare itself (only its runtime on our side), two different kinds of browser playing together, smoothness on real hardware.

## Milestone 0 (2026-12-25): pass with notes

| Done when | Result |
|---|---|
| All 10 waves, win or lose | Pass. The win screen was reached with a recorded match, not by hand |
| Nothing seals the path or traps an enemy | Pass: 120 random matches, 192,000 commands |
| A replay ends in the same state | Pass. Node and Chrome agree; other browsers are untested |
| A maze clearly beats no maze | Pass. Only a real serpentine pays off; a loose maze barely helps |
| Anthony wants to play again | **Open** |

Eight bugs were found and fixed. The two worth remembering: browsers report a second mouse button as a *move*, and a drag needs to keep its direction.

## Known, not fixed: juggling is still strong
With a wall that has a door at each end, swapping which one is open makes a wave walk back and forth. 11 towers won with all 20 lives, against 27 towers for the best normal maze that wins at all. The 50% refund isn't enough of a price.
- It only works when rebuilding takes less than about 0.75 s, and failed every time at 1 s.
- **Proposal:** during a wave, selling takes 1 second. Anthony decides after playing.

## Watch in the playtest
- Is it fun to lay the whole maze from walls first? Does turning walls into towers feel quick?
- Do the first flyers in wave 4 surprise you, or did the snow and the board warn you enough?
- Does training the Warden feel worth it, compared to one more tower?
- Do you move the Warden during a wave, and does it feel like it mattered?
- Is the Warlord exciting or just a wall of health? Did the rain make you prepare?
- Does choosing an element feel like a real decision, or is one obviously right?
- Can you tell from the normal camera who is burning (orange bar) and who is slowed or frozen (blue bar)?
- On a real phone held sideways, tapping a tower near the bottom must only open its panel.

## Not tested
Pinch zoom, switching tabs, Firefox and Safari, frame rate on real hardware.

## 2026-12-30: closing gates, Easy, and the relay online

A separate pass: 60 random matches with players leaving and returning all finished, and their replays matched. Found and fixed: clicking Easy quickly could get you thrown out of the lobby, and a saved Easy could be lost when the host started at once.

Known, not fixed:
- Leaving just before each wave and coming back halves the enemies. It only cheats your own team.
- A connection that drops silently takes up to 15 seconds to notice, so a wave can still open that gate.
- Not tested: two real computers through the relay on Cloudflare.

## 2026-12-31: four heroes and their powers

A separate pass: 96 random two-player matches with every pair of heroes replayed to the same fingerprint, and nonsense messages were refused. Found and fixed: a Huntress who won alone from the right spot, a double click on a power that selected the hero or a tower, and a hero choice lost when the connection dropped in the lobby. In the browser: `scripts/hero-test.py` and `scripts/duo-test.py`.

Known, not fixed:
- Online, a power that arrives just after the wave ended or the hero fell is dropped without a word. It isn't used up.
- The Huntress and the Runekeeper can't be hurt, so where they stand costs nothing.
- Not tested: smoothness on real phones.

## 2026-12-31: tower reactions

In the browser: `scripts/reaction-test.py` plays each pair of towers and checks the label, the first message, the tower panel and the end screen.

## 2026-12-31: relics and the Treasure hound

In the browser: `scripts/relic-test.py` covers the choice, its keys, putting it off, the end screen, a new match, three phone sizes and the hound.

## 2027-01-01: selling at a loss, saboteurs by dice

The Warlord's second look: a secret wave from 6 to 9 in every match, silence when he sees nothing new, and no way around it by calling wave 10 early. When comparing wins, use many different seeds: the same 16 seeds on more maps share their luck.

In the tests: the worth of every level, no gold from nothing, nine saboteurs per gate in every match, the weighted pick, and replays. In the browser: `scripts/warlord-test.py` also reads the sell button at levels 1 and 3.

When comparing difficulty, use at least 64 matches per number. With 8 or 16 the luck of the dice is bigger than most changes.

## 2026-12-31: the Warlord learns, saboteurs, weather

In the browser: `scripts/warlord-test.py` covers the choice in the menu, the forecast, each weather, the signs over silenced towers, all five lessons, and two phone sizes.
