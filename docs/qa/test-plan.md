# Test plan

**Owner:** QA and Playtest Lead

## Before every push
- `npm test`: the rules, replays, balance promises, camera and placing.
- `npm run build && npm run preview`, then `python3 scripts/play-test.py http://localhost:4173/ /tmp/shots`: real mouse, keyboard and touch. Look at the screenshots too; a check once passed while buttons were hidden.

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
- Cannon and Frost together may be the only strong answer (43 of 324 maze layouts won; Bolts alone 2 of 108).

## Not tested
Pinch zoom, switching tabs, Firefox and Safari, frame rate on real hardware.
