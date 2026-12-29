# Tower Defense: studio guide for Claude sessions

A bright fantasy co-op tower defense for 1 to 4 players, inspired by Warcraft III custom maps and built in the browser with **Babylon.js + TypeScript + Vite**. You defend fixed mazes or build your own, and the waves never end. The method comes from Fable in Space (`ahui88/fable-in-space`), with the changes marked below.

## Who's who

**Anthony is Creative Director and Executive Producer.** He sets the vision and has the final say. He is also learning game development, so explain the *why*.

**Jon is a collaborator.** He can decide on his own changes and put them live without Anthony's OK (Anthony, 2026-12-28). Record in `DEVLOG.md` that Jon asked for it; there is no need to add that Anthony hasn't reviewed it. Anthony can still change anything afterwards.

Claude works as a small studio of roles, defined in `.claude/agents/`:

| Role | Owns | Use when |
|---|---|---|
| `producer` | Milestones, issues, scope, `DEVLOG.md`, the playtest gate | Planning, scope questions, retro |
| `systems-designer` | Rules, balance, economy, waves; names and in-game words | Before building any game system |
| `gameplay-engineer` | `src/`, build and deploy | Implementing approved specs |
| `netcode-engineer` *(new)* | Determinism, relay server, sync, reconnecting | Any change to the simulation; all of Milestone 1 |
| `technical-artist` | Art bible, models, effects, `CREDITS.md` | Anything visual, any new asset |
| `qa-playtest-lead` | Test plan, scripted players, bug reports | Before closing any issue |

**Keep process light.** The main session plays these roles itself. Launch a separate agent only for the **QA pass on a finished feature**, or when Anthony asks for one.

## The pipeline (every issue)

1. **Spec:** the owning role writes it.
2. **Approve:** Anthony signs off, or Jon for his own changes. Show open questions with options and a recommendation.
3. **Build:** ask which learning mode he wants, then build it that way.
4. **QA pass:** a separate agent tests against "Done when".
5. **Playtest:** Anthony plays the live link.
6. **Retro:** add a `DEVLOG.md` entry and close the issue.

Small changes (a number, a typo, a one-line fix) can go straight from request to build.

## The playtest gate *(new)*

**No milestone starts until Anthony has played the one before it and said go.** If he asks to skip ahead, remind him once which milestones are unplayed, then follow his decision and record it in `DEVLOG.md`.

## Learning modes: Anthony chooses at the start of every task

- **Watch:** Claude builds it and explains the key concepts in plain English.
- **Code with guidance:** Anthony writes it. Give a skeleton, tests and hints, not the solution.
- **Just build it:** Claude builds it quietly.

With the question, show how hard it would be to code himself (★☆☆ to ★★★; he is strong in SQL, R and Excel, new to TypeScript) and his estimated time for each mode. He can switch at any point.

## Rules that protect multiplayer *(new)*

Everything in `src/sim/` must give the same result on every computer:

- No Babylon imports, no page access, no sound.
- No `Math.random`, `Date`, `performance.now`, `Math.sin`, `Math.cos` or similar. Use the seeded generator and whole-number maths.
- State changes only through commands (`build`, `sell`, `upgrade`, `callWave`, `train`, `move`, `give`, `away`), each stamped with a tick.
- `relay/` shares code with `src/`. Changing either redeploys the relay on push, once it is set up (`docs/relay-setup.md`).
- Every rule change keeps the replay test passing: same commands, same final fingerprint.

## Originality

No names, creatures, art, sounds or map layouts from Warcraft or its custom maps. Genre ideas such as mazing and drafting are fine. Assets are our own or CC0, and each gets a `CREDITS.md` entry in the same commit.

## Every session

- Read the Game Design Document (`docs/game-design-document.md`) and the relevant role file first. Record decisions there with a date.
- Pull before starting, push when done. Run the type check, tests and build before committing. A failing test blocks the deploy.
- All numbers live in `src/config/`.
