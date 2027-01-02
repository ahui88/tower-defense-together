# Game Design Document: Tower Defense (working title)

_Living document. Created 2026-12-25. Owner: Anthony Hui. Lives in the repo at `docs/game-design-document.md`._

**Status:** approved by Anthony on 2026-12-25. Anything after Milestone 0 gets its own spec before we build it.

## 1. Vision

A bright, stylized fantasy tower defense in the spirit of the Warcraft III custom maps. You defend a winding road or build the maze yourself with your towers, and the waves never end. Play alone, or send friends a link and hold the line together.

**Purpose:** fun to play ourselves, easy to share, and a way to keep learning game development.

## 2. Design pillars (in priority order)

1. **The road is the puzzle.** On fixed mazes you find the spots that see the most road. On the open field you make the road yourself, and the best moment is a wave walking the long way round because of one tower.
2. **Better together.** Friends matter to each other's survival, not just play side by side.
3. **Every run is different.** Drafted elements push you to a new plan each time.
4. **A joy to watch.** Readable first, beautiful second, and both by the end.

When scope gets tight, cut from the bottom of this list. Exception: readability is never cut.

## 3. Core decisions

| Area | Decision | Status |
|---|---|---|
| Format | Fixed mazes plus an open field to build your own maze; players pick a map. Replaces "co-op mazing on open ground" | **Decided** 2026-12-25 |
| Look: maps | Fixed roads are rivers cut into the land; the open field stays a meadow | **Decided** 2026-12-26 |
| Look: towers and enemies | More realistic fantasy, replacing "bright, stylized, low-poly". Gritty realism: weathered stone, iron, torchlight. The Bolt tower sets the style: an old stone keep with one visible archer per level: 1, 2 and 3. Level 4 is a rune tower with a mage (piercing) or a spiked fort with five archers (volley) | **Decided** 2026-12-26 (Anthony); the two level 4 buildings are Claude's proposal |
| Look: a simpler Bolt tower | Few big, clean stones and one torch on a back corner, behind the archers, instead of weathered stone with moss and cracks. Same height, crew and shape per level. Looks only | **Live** since 2026-12-29, asked by Jon. Anthony hasn't reviewed it yet |
| Look: simpler Cannon, Mage and Wall | The Bolt tower's plain, clean stone on all of them. The Mage keeps one bold thing per element, growing with each level: black claws for fire, an ice shard behind the mages, copper rods for lightning. The Cannon gets four corner towers at level 2, then slate caps and a glowing furnace at level 3, and no fires on its walls. The Wall is a block of big plain stones. Replaces the cracks, the split walls and the floating top Anthony chose for the Mage on 2026-12-26. Looks only | **Live** since 2026-12-29, asked by Jon |
| Look: the rune | A painted wind rune, Gust, hovers before the wall of the piercing Bolt tower. It flares once at the upgrade, then shines steadily. Looks only | **Live** since 2026-12-29, asked by Jon. Anthony hasn't reviewed it yet |
| Look: archers | A green-hooded elf archer with a recurve bow on every Bolt tower, replacing the ranger and the red-cloaked guards: one at level 1, two at level 2, three at level 3. On both level 4 paths they wear long capes. Looks only: costs and damage are unchanged | **Live** since 2026-12-27, asked by Jon. Anthony hasn't reviewed it yet |
| Look: mages | One bearded mage with a crystal staff in four colors: brown for the plain mage, red for fire, pale blue for ice and purple for storm. A blue-skinned elf mage in purple joins him from level 2, and takes the rune mage's place on the piercing Bolt tower. Looks only: costs and damage are unchanged | **Live** since 2026-12-27, asked by Jon. Anthony hasn't reviewed it yet |
| Look: the Warden | A magnificent knight in silver and gold lion armor with a winged helmet, a royal blue cape and a greatsword with gold wings. Looks only: his health, damage and reach are unchanged | Asked by Jon 2026-12-28. Anthony hasn't reviewed it yet |
| Look: gunners | A stocky man with a ginger mustache, a mustard quilted jacket, a kettle helmet and goggles crews every Cannon tower. He lights the gun with a brass dragon's head on a pole. Looks only: costs and damage are unchanged | Asked by Jon 2026-12-28. Anthony hasn't reviewed it yet |
| Look: Walkers | Raiders in a horned skull mask, with bone shoulder plates, a red tunic, a notched cleaver and a round wooden shield. Looks only: health and speed are unchanged | Asked by Jon 2026-12-28. Anthony hasn't reviewed it yet |
| Look: the other enemies | All in skull masks, like the Walkers. Runner: a gray hound with a ridge of spines. Brute: a gray troll with tusks, moss and stones on his back and a spiked club. Flyer: a dark brown carrion bird with bat wings. Warlord: a giant with antlers, steel plates, a skull mace and two red banners. Looks only: health and speed are unchanged | Asked by Jon 2026-12-28. Anthony hasn't reviewed it yet |
| Look: riverbanks | Layered rock instead of four flat browns, in the same colors and calm enough that enemies stay easy to see | Asked by Jon 2026-12-28. Anthony hasn't reviewed it yet |
| Look: space | Towers fill about 80% of their ground and each kind stands on its own: flagstones, trampled earth, mossy stones, then ash, snow or wet slate for the Mage. Side by side they must read as separate buildings | **Decided** 2026-12-26 (Anthony asked for more distinction) |
| Look: the rest | Cannon: a low round bastion with a gun and its crew. Enemies: one warband in bone masks (raider, hound, troll with stone growing on its back). A broken gatehouse and a stone shrine with the crystal | **Live** since 2026-12-27 |
| Look: Mage | A slim round tower, open at the top. Fire blackens and cracks it, ice splits it with a giant shard, lightning lifts its top into the air under a storm cloud | **Decided** 2026-12-26 (Anthony took the proposal); replaced 2026-12-29 by the simpler Mage above |
| Heroes, Warlords and interest | One of four heroes per player, with a power you aim. A Warlord comes in waves 5 and 10, after rain. Unspent gold earns interest. See 4.7 | **Decided** 2026-12-31 (Anthony) |
| Tower reactions | Four pairs of towers do something extra together, also between friends. See 4.7b | **Decided** 2026-12-31 (Anthony) |
| Relics | After waves 2, 5 and 8 you choose one of three lasting bonuses, out of 12. See 4.7c | **Decided** 2026-12-31 (Anthony) |
| The Warlord learns, saboteurs | His last army is ready for your strongest tower, and he looks again in a secret wave. Saboteurs silence your towers until a hero comes. See 4.7d | **Decided** 2026-12-31 (Anthony); dice for saboteurs 2027-01-01 (Anthony) |
| Selling | Full price only at level 1, less with every level. See "Selling" in 5 | **Decided** 2027-01-01 (Anthony) |
| Weather | Each wave's weather helps some towers and hurts others. On or off before each match. See 4.7e | **Decided** 2026-12-31 (Anthony) |
| Flyers on Switchback | They sweep out over the far bends and back to the crystal instead of flying straight, with a faint line under their way. See 4.8 | Asked by Jon 2026-12-28. Anthony hasn't reviewed it yet |
| Moving the Warden | Players can send him to guard any free spot on the map. See 4.7 | **Live** since 2026-12-27, asked by Jon. Anthony hasn't reviewed it yet |
| Splash screen | The logo over the live map when the page opens. Any key, click or tap opens the menu. An invitation link skips it | Added 2026-12-30 (Jon) |
| Tower menu | An old parchment scroll for every tower, wall and hero, with painted cards in the color of each choice. Same words, prices and keys as before; only the look changed | Added 2027-01-02 (Jon) |
| Light | Day, evening, storm or night: a surprise each match, or chosen in the menu. Only the look changes | **Live** since 2026-12-27 |
| Online play | Friends join by link in a browser, through a small relay server | **Decided** 2026-12-25 |
| Players | 1 to 4; solo uses the same rules | **Decided** 2026-12-25 |
| Length | Endless; the score is the best wave reached | **Decided** 2026-12-25 |
| Originality | Our own names, creatures, art and maps. Nothing copied from Warcraft or its custom maps | **Decided** 2026-12-25 |
| Platform | Desktop browser first; phones playable with touch | **Decided** 2026-12-25 |
| Camera | Tilted top-down, with pan and zoom | **Decided** 2026-12-25 |
| Technology | Babylon.js, TypeScript, Vite, GitHub Pages. No physics engine | **Decided** 2026-12-25 |
| Hosting | GitHub Pages stays the main address. Cloudflare serves the same build at a second one (`docs/cloudflare-hosting.md`) | **Live** since 2026-12-27, asked by Jon |

## 4. How a match works

1. **Build:** place, upgrade and sell towers on your lane.
2. **Wave:** enemies walk the shortest open path from the gate to the core. You can keep building.
3. **Reward:** gold for each kill, plus a bonus for clearing the wave.
4. **Draft:** every 5 waves, choose an element.
5. **Boss:** every 10 waves.
6. The match ends when the shared core runs out of lives.

### 4.1 Maps

| Map | Kind | What it asks |
|---|---|---|
| Switchback | Fixed road | Which corners see two stretches at once? |
| Spiral | Fixed road | What belongs in the middle, where a tower sees everything? |
| Open field | Your towers are the maze | How long can you make the walk? |

- On fixed roads you build on the grass and never on the road. The preview counts the steps of road a tower covers.
- On fixed roads enemies walk down the exact middle, with rounded bends (asked by Jon on 2026-12-28).
- Every map has a version for two. Enemy health is balanced per map, in `src/config/maps.ts`.

### 4.1b Mazing rules (open field)

- The ground is a grid. A tower covers 2 × 2 cells and can sit on any cell, so half-steps make tight corners possible.
- **You can never seal the path.** A tower that would close the last route, or trap an enemy already walking, can't be placed. The preview turns red and says why.
- When a tower changes the route, enemies reroute at once, and the new path is drawn on the ground.
- Enemies walk diagonally, but never squeeze between two towers that touch at a corner.

### 4.2 Co-op

- One lane per player. All lanes empty into the **Commons**, a shared last stretch before the core.
- Anyone can build in the Commons, so a strong player can cover a struggling one.
- Lives are shared: 20, plus 10 for the second player.
- Gold is personal, and can be given to a teammate. **An enemy's gold goes to the player whose gate it came through, whoever stops it,** so covering for a friend never steals from them.
- A wave starts early only when everyone present is ready.
- Pause and speed count for both players. Either one can change them.
- If someone drops out, the wave that has begun goes on, and **no new wave comes through their gate until they're back**. Their towers keep fighting, their kill gold goes to the teammate, and the teammate may build in their lane. They can rejoin by the same link. (Anthony, 2026-12-30)
- **Each player chooses Normal or Easy** for their own gate, before the match. Easy means 40% less health for every enemy there and the same gold. It works alone too. (Anthony, 2026-12-30)
- More players means more enemies, not tougher ones: each gate gets the full wave.

_Claude's calls on 2026-12-25, because Anthony asked to keep building and edit afterwards: gold by lane, 10 extra lives, shared pause and speed._

### 4.3 Greed

- **Call early:** start the next wave before the timer ends for a gold bonus.
- **Interest:** unspent gold earns 5% after each wave, 20 at most. The cap stops hoarding from being the only smart plan.

### 4.4 Elements and hybrids (Milestone 3)

- Four elements: **Fire** (damage over time), **Frost** (slowing), **Storm** (jumps between enemies), **Grove** (support and gold).
- Draft the same one again to deepen it, or a second one to unlock their hybrid.
- Four elements make six pairs, so six hybrids. That's ten special towers, enough variety without becoming impossible to balance.

### 4.5 Enemies

| Type | Question it asks you | Arrives |
|---|---|---|
| Walker | Do you have enough damage? | M0 |
| Runner (fast, weak) | Is your maze long enough? | M0 |
| Brute (slow, tough) | Can you focus one target? | M0 |
| Swarm | Do you have splash? | M3 |
| Flyer (ignores the maze) | Did you rely only on the maze? | Live since 2026-12-27 |
| Boss | Is your whole plan sound? | M3 |

Flyers are always announced several waves ahead. A surprise nobody could prepare for isn't difficulty.

### 4.6 Endless mode

After wave 30, enemies keep growing and every fifth wave adds a permanent modifier, such as "enemies regenerate" or "frost lasts half as long". Players choose one of two, so the end of a run is partly their own fault.

### 4.7 Heroes and the Warlord

_Decided 2026-12-31 (Anthony): four heroes to choose from before the match, each with a power you aim. "Always being busy and having to be strategic, with endless combinations." All numbers are in `src/config/gameData.ts`._

| Hero | How they fight | Power (25 s to come back) |
|---|---|---|
| **Warden** | Sword. Stops 1 to 4 enemies | **Lion's leap:** leaps to a spot, stuns everyone on the ground there and guards it |
| **Huntress** | Long bow, 6 to 6.5 cells. Hits flyers anywhere, stops nobody | **Rain of arrows:** 3 seconds, on flyers too |
| **Runekeeper** | Slows a small area, and freezes from level 4 | **Deep frost:** freezes everyone in a circle |
| **Captain** | Weak in a fight. Towers within 4 cells shoot 18% to 60% faster | **Battle cry:** towers around a spot shoot twice as fast |

- **Every player brings their own hero,** trains them with their own gold (60, 100, 170, 280) and moves them. Two may bring the same one. Side by side, two heroes stop different enemies.
- Levels 3, 4 and 5 open in waves 3, 6 and 8. Without that, a hero would win the river maps without a single tower.
- Only enemies a hero stops hit back, so the Huntress and the Runekeeper can't fall. A fallen hero is back at the crystal after 15 seconds.
- Powers work only during a wave, anywhere on the map. A Warlord can't be stunned or frozen by them either.
- With scripted players every hero helps about equally, and training pays for each. None wins alone, except a Warden who is sent after everyone without a pause: he scrapes through Spiral in about 1 match in 8.
- The figures of the Huntress, Runekeeper and Captain are **stand-ins** made from ours (`art/build_heroes.py`), until they have character sheets of their own.
- **The Warlord** comes in waves 5 and 10, one per player. It can't be frozen or stunned, slows by 20% at most, costs 10 lives, and roars every 6 seconds: everyone within 3 cells runs 40% faster for 3 seconds.
- **Interest:** 5% of unspent gold after each wave, 20 at most.

Towers that react to each other are in 4.7b, relics and the Treasure hound in 4.7c.

### 4.7b Towers that react to each other

Two kinds of towers near the same enemies do something extra. It doesn't matter whose towers they are, and heroes' shots count too: the Huntress shoots arrows, the Runekeeper casts ice. Numbers are in `REACTIONS` and `REACT` in `src/config/gameData.ts`.

| Reaction | Towers | What happens |
|---|---|---|
| Cold current | Ice + Lightning | Between two chilled enemies lightning jumps 3.5 cells instead of 2, and two of those jumps are free |
| Icebreaker | Ice (level 3) + Cannon | A blast hurts frozen enemies twice as much |
| Wildfire | Fire + Cannon | A blast on a burning enemy sets everyone it hits on fire |
| Flaming arrows | Fire + Bolt | An arrow that passes fire on its way sets whoever it hits on fire. If they burn already, the flames leap to one more close by. The Huntress' rain carries fire to one more per beat |

- Passed-on fire never lasts longer than the fire it came from, so it always dies out.
- The name shows where it happens, at most every 4 seconds per reaction. The very first time, a message says what it does. A tower's panel lists its reactions, and the end of a match counts them.

### 4.7c Relics and the Treasure hound

After waves 2, 5 and 8 every player chooses **one of three relics**, which lasts the whole match. Nobody gets the same one twice. One of the three helps a tower you have, as long as there is such a relic left. Alone, time waits while you choose. Together it doesn't, but a choice never runs out. Numbers are in `RELIC` in `src/config/gameData.ts`.

| Relic | What it does |
|---|---|
| Hunter's eye | Arrows do double damage to enemies nobody has hurt yet |
| Giant's powder | Cannon blasts reach 50% farther and hurt 30% more |
| Falcon mount | Cannons can hit flyers |
| Lamp oil | Fire burns 50% hotter and twice as long |
| Heart of winter | Ice slows 15 points more, and its cold lasts twice as long |
| Storm glass | Lightning jumps 2 more times and loses no strength |
| Alchemist's stone | Every reaction your towers set off also explodes: 40 damage within 1.5 cells |
| War horn | Your hero's power is back in 15 seconds instead of 25 |
| Laurel wreath | Your hero gains a level at once |
| Deep purse | 10% interest instead of 5%, up to 60 gold |
| Toll coin | 1 extra gold for every enemy stopped from your gate |
| Mason's seal | Tower upgrades cost 10% less |

- They count for their owner's towers and hero. A hero's arrows and ice count too, except that Deep frost lasts as long as ever.
- The draw comes from a seed that the relay hands out, so friends see the same match.
- **The Treasure hound** comes at the end of waves 3 and 6, and in wave 9. It is fast, pays 30 gold, and takes no lives if it gets away.
- Enemies now grow 37% per wave instead of 35%, which makes up for the relics. Easy got easier too, see 4.7e.

### 4.7d The Warlord learns, and saboteurs

_Decided 2026-12-31 (Anthony)._

- **The Warlord's scouts watch waves 3 to 5.** Whatever hurt them most, his army in wave 10 is ready for. If nothing hurt it, he keeps watching. In co-op both players' towers count together. You are told at once, the board repeats it, the army wears it, and the panel of those towers warns you. Fooling him on purpose is allowed.
- **Why:** Fire mages alone won nearly every match, so the best plan never had to change. Now one kind of tower alone wins about one match in four with scripted players, a mix wins nine in ten, and starting with one kind and adapting wins more than eight in ten. On Easy the army is only half as well prepared.
- **He looks again** (decided 2027-01-01 by Anthony). The dice pick one wave from 6 to 9, and nobody is told which. If something else hurt his army most in that wave, he changes his mind and you are told at once. If not, nothing happens, and nobody learns that he looked. Until wave 9 is over, the board says "so far".
- **Fooling him has a price.** Hiding your best towers only in waves 3 to 5 used to win every match; now it wins about half. Hiding them through wave 9 still fools him, and costs about 130 to 160 gold in lost worth, see "Selling" below. Anthony allows that.
- **Why one look and not three secret waves from 3 to 8:** honest players then heard too late to switch, and won 29 to 36 of 64 matches instead of 46.

| He saw | They wear | What still gets through |
|---|---|---|
| Arrows | Tower shields | 75% |
| Cannon blasts | Padded coats | 67% |
| Fire | Wet cloaks | 25% |
| Ice | Fur cloaks | 50%, half the slowing, and it can't freeze them |
| Lightning | Dry leathers | 40% |

- **Saboteurs** leave the road, climb a tower within 3.6 cells of it and keep it from shooting. Then they come down and walk on. **The dice decide the rest** (decided 2027-01-01 by Anthony):
  - **When:** any wave from 5 to 10, at any moment in it. You see them only when they come.
  - **How many:** none, none, one, two, two and four per gate, shuffled over those six waves. So every match has nine, and luck decides the order, not the amount. The four never come in waves 9 and 10, where they would decide the match.
  - **Which tower:** any near the road. The more gold is in it, the likelier it is.
  - **How long:** 15 to 35 seconds.
- The dice come from the match itself, so both players and every replay see the same.
- Nothing can hit him up there but a hero. Any hero who stands beside the tower throws him off: half his health gone and stunned for 2 seconds. Any hero's power on the tower does it too. A hero posted next to your best tower guards it.
- **Heroes go for him first** (decided 2027-01-02 by Jon). Once he silences a tower, he comes before any other enemy. The Huntress and the Runekeeper shoot him if the tower is in range, and one hit throws him off. The Warden and the Captain leave their fight and walk over, but no farther from their post than they go for any enemy.
- Rescuing is a choice, not a duty: over 320 scripted matches it saved about one life on average, most with the Huntress and on the open field. The Warden on Spiral did better staying at his post.
- A red sign hangs over a silenced tower. Click it or press `H`: your hero goes there, throws him off and comes back to their post.

### 4.7e Weather, if you want it

_Decided 2026-12-31 (Anthony): a choice before each match, off unless you turn it on. Online it counts for both, and either player can switch it in the lobby._

| Weather | Comes with | Helps | Hurts |
|---|---|---|---|
| Rain | Warlords (waves 5, 10) | Lightning jumps 2 more times | Fire burns half as long |
| Snow | Flyers (waves 4, 7, 9) | Ice freezes one hit sooner | Cannons load 25% slower |
| Bright sun | Waves 2, 3, 6 and 8: one each of sun, wind, fog and clear sky, in an order drawn for the match | Bolts see 1 cell farther | Ice melts twice as fast |
| Strong wind | | All fire spreads to those close by | Bolts see 1 cell less far |
| Fog | | Cannons, by comparison | Every other tower sees 1 cell less far |

- Small signs under the wave show all ten waves from the start. A click says what they do.
- Without weather, rain and snow still announce Warlords and flyers, and change nothing.
- Easy is now 40% less health instead of 35%, because saboteurs and the Warlord's lesson made matches harder.

### 4.8 Walls and flyers

_Claude's proposal of 2026-12-26, from the recordings Anthony sent._

- **Walls** cost 5 gold and exist only on the open field. A real tower can take a wall's exact place for the difference in price, by clicking the wall or dragging a tower along a row. The ground stays closed the whole time.
- **Flyers** go in a straight line from the gate to the core, over any maze. Bolts and Mages hit them, Cannons and burning ground don't. The Warden fights them when they come down to the crystal.
- **On Switchback for one player they fly a long curve** (asked by Jon on 2026-12-28; the numbers are Claude's proposal): out over the far bends and back to the crystal, so they pass towers all over the map. Faint dashes on the ground show the way, and they brighten when flyers are next. A tower reaches them if its circle covers the dashes. Because towers get more time to shoot, these flyers have 75% more health. Spiral, the open field and the map for two keep the straight line.
- **Snow** starts before flyers, as rain does before a Warlord. The board says how many waves away each is.
- The open field now has the same painted meadow and forest as the rivers.
- With scripted players, big stone mazes with a good mix win and small ones don't, and Cannons alone no longer win anywhere.

## 5. Milestone 0 spec: is mazing fun?

One player, one lane, plain shapes. No story, no elements, no internet.

**Numbers tuned with scripted players on 2026-12-25.** With the first guesses, players without any maze won every match without losing a life. Now none of them get past wave 10, and long mazes win. The live numbers are in `src/config/gameData.ts`; `npm run balance` prints how each strategy does. Your playtest decides the rest.

**Field:** 20 cells wide, 28 long. 200 starting gold, 20 lives, 10 waves, 20 seconds between waves.

| Tower | Cost | Damage | Shots per second | Range (cells) | Job |
|---|---|---|---|---|---|
| Bolt | 20 | 5 | 1.0 | 5 | Cheap damage, and the bricks of your maze |
| Cannon | 60 | 14, splash 1.5 cells | 0.74 | 5 | Groups |
| Wall | 5 | none | | | Open field only. The brick of your maze; turns into any tower later |
| Mage | 40 | 12, then fire, ice or lightning | 0.83 | 5 | Your choice; see below |

- Bolt and Cannon: two upgrades. Each costs 1.5 × the previous price and doubles the damage.
- **The Mage replaces Frost, and chooses its element at level 2** (decided 2026-12-26 by Anthony, who took Claude's proposal). Levels 2, 3 and 4 cost 50, 90 and 160.

  | | Level 2 | Level 3 | Level 4 |
  |---|---|---|---|
  | **Fire** | Burns for 3 seconds | The fire spreads to everyone close, once | Every fifth spell is a meteor that leaves the ground burning |
  | **Ice** | Slows, and every hit slows more, up to 40% | The third hit freezes for 0.8 s | Frozen enemies burst and hurt those around them |
  | **Lightning** | Jumps to 2 more | Jumps 4 times, 5 in the river | Every fifth spell is a huge strike that stuns for 1 s |

  - Level 4 spells cast themselves, so they work the same on a phone and online.
  - After thawing, an enemy can't be frozen again for 5 seconds. Without that, one ice mage held whole waves still.
  - An enemy's health bar turns orange while it burns and blue while it is slowed or frozen, so you can tell from the normal camera.
  - Idea for later: elements that react, such as lightning that jumps farther between chilled enemies.
  - This uses up the elements planned as a draft every 5 waves (4.4), which needs a new idea before Milestone 3.
- **The Bolt has a level 4, and you choose what it becomes** (decided 2026-12-26 by Anthony). It costs 90 and can't be changed later, only sold.
  - *Piercing arrows:* 45 damage to everyone in line, out to 6 cells.
  - *Volley:* 5 arrows of 12 damage, two at most for one enemy, out to 5 cells.
  - The numbers are Claude's. `npm run balance -- lab` shows how much gold each tower needs to hold a wave: the two choices come out close, and each wins on some maps and waves. From wave 8 on, both need roughly a quarter less gold than level 3s.
- Towers aim at the enemy closest to the core. Other aiming choices come later.

| Enemy | Health in wave 1 terms | Speed (cells per second) | Gold | Lives lost |
|---|---|---|---|---|
| Walker | 30 | 1.5 | 4 | 1 |
| Runner | 18 | 2.6 | 4 | 1 |
| Brute | 120 | 1.0 | 12 | 3 |
| Flyer | 15 | 1.6 | 5 | 1 |
| Warlord | 250 | 0.8 | 60 | 10 |

- Health grows 37% per wave.
- Clearing a wave pays 10 gold plus 3 per wave. Calling a wave early pays 1 gold per second skipped, up to 20.
- The first wave waits until you call it.
- Runners first appear in wave 3, Flyers in 4, 7 and 9, Brutes in wave 5. Warlords come in 5 and 10.

**Controls:** 1 to 4 pick a tower; left click places it, and dragging builds a whole wall. The tower stays in your hand until you right click or press Esc. Click a tower to upgrade (U) or sell (X). T trains the Warden; click him and then the ground to move him. Only the left button moves him; the right button or Esc deselects him (Jon, 2027-01-02). Space calls the next wave. F goes through normal, double and triple speed, and P pauses. WASD or the screen edge pans, and the wheel zooms.

**Done when**
- You can play all 10 waves, and win or lose, on the live link.
- No sequence of building and selling can seal the path or trap an enemy.
- The same match, replayed from its recorded actions, ends in exactly the same state. Multiplayer depends on this.
- A scripted player with a maze gets clearly further than one with the same gold and no maze.
- **You want to play it again.** If not, we change the rules before adding anything.

### Rerouting tricks

By selling and rebuilding one tower, a player can make a wave walk back and forth. Mazing fans call this juggling.

**Decided 2026-12-25 (Anthony):** a soft limit. Selling during a wave returns half, so experimenting is free and juggling costs gold.

### Selling

**Decided 2027-01-01 (Anthony):** towers lose worth, like a car. Only level 1 sells for everything you put in.

| Level | Between waves | During a wave |
|---|---|---|
| 1 | 100% | 50% |
| 2 | 85% | 42% |
| 3 | 70% | 35% |
| 4 | 55% | 27% |

The percentages are Claude's pick. The tower's panel shows how far the worth drops with the next level.

## 6. Roadmap

| Milestone | You can play | Move on when |
|---|---|---|
| **0. The maze** | Gray-box field, 3 towers, 10 waves | Mazing is fun with plain shapes |
| **1. Together** | Three maps, and two players online, still gray-box | A full match stays in sync, including a reconnect |
| **2. The look** | One finished-looking map section | Anthony likes the look |
| **3. The depth** | Elements, hybrids, bosses, endless mode | Scripted players find no single best strategy |
| **4. The party** | 4 players, lobby codes, sound, records | Friends want another round |

**The gate:** no milestone starts until Anthony has played the one before it and said go. On 2026-12-25 he chose to skip it for Milestone 1 and edit afterwards.

## 7. Technical principles

1. **One simulation, no pictures inside it.** The rules run without a screen, so tests and scripted players can play hundreds of matches.
2. **Same inputs, same result, on every computer.** Whole-number maths, no randomness so far, and no use of the clock inside the rules.
3. **Send actions, not enemies.** Online, each computer runs the full match and only "build here" or "sell that" travels, stamped with the moment it happens. The relay server puts them in order.
4. **Check for drift.** Computers compare a fingerprint of the match every 5 seconds. If they differ, both replay the match from the list of commands.
   A player who rejoins gets the same list, so there is no separate save to go wrong.
5. **The rules tick 20 times a second** and the picture is smoothed in between. Tower defense doesn't need Fable in Space's 60, and fewer ticks means lighter work and more slack for slow connections.
6. **Numbers live in data files.** Changing a price never needs programming.

## 8. Out of scope for now

Competitive modes, accounts, purchases, a map editor, a campaign, and native apps.
