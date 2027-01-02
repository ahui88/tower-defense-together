# Dev log

Newest entries at the top.

---

## 2027-01-02: The tower menu is a scroll

**Asked (Jon):** make the menu for upgrading and selling look like an old scroll, as in a picture he made.

**Built**
- A parchment sheet between two rolled ends, for every tower at every level, for walls and for your hero. On a phone it stays at the bottom.
- Damage, range and speed stand in a row with small icons. Choices are painted cards side by side: red for fire, blue for ice, gold for lightning.
- Prices show a coin. What a tower is worth after the next level now stands on the Sell button on every screen.
- Nothing changed in the rules, the prices or the keys.

**Measured:** for the same tower, the scroll covers about as much of the map as the old menu, and less where you choose between three.

**Learned (concept)**
- *Stretch the middle, not the edges.* The sheet grows with its words. Its torn sides and the ends of the rolls are separate drawings of a fixed width, so only the plain middle gets stretched.

---

## 2027-01-02: One button moves the hero, the other lets go

**Asked (Jon):** with a hero selected, both mouse buttons moved them, so it was hard to deselect them.

**Built**
- The left button moves the selected hero. The right button deselects them and never moves anyone. `Esc` still deselects too.
- Selecting works as before, and so does touch.
- The controls in the menu say so, and `scripts/hero-test.py` checks both buttons, `Esc` and a tap.

---

## 2027-01-02: Heroes go for saboteurs first

**Asked (Jon):** heroes ignored a saboteur who was silencing a tower. They should go for him before anyone else.

**Why they ignored him:** a saboteur on a tower leaves the list of enemies, so that towers can't shoot him. Heroes picked from the same list, and only helped if they already stood beside the tower or you sent them.

**Built**
- The Huntress and the Runekeeper shoot a saboteur on a silenced tower in range first. One hit throws him off, as standing beside the tower does, so they spend one shot on him and aim the rest elsewhere.
- The Warden and the Captain leave a fight for him and walk back afterwards. They go no farther from their post than for any other enemy.
- While he is still climbing, nothing changes. Your own orders still come first.

---

## 2027-01-01: The Warlord looks again

**Asked (Anthony):** can the Warlord roll dice too? He said yes to a secret second look.

**Built**
- After waves 3 to 5 he looks once more, in one secret wave from 6 to 9. If something else hurt his army most, it changes its gear and you are told.
- The board and the tower's panel say "so far" until nothing can change any more.
- Calling wave 10 early doesn't get around it.
- Long messages now stay long enough to read. A short one such as "The Warden stands again" used to push them away after 2.5 seconds.

**Measured with scripted players**
- Hiding the best towers only in waves 3 to 5 won 192 of 192 matches. Now it wins 97.
- Honest players notice nothing: mixes win 189 of 192 (185 before), Bolt players who switch 81 (77 before). Complete beginners on Easy still win all 144.
- The first idea, three secret waves from 3 to 8, would have hurt honest players instead: they heard too late to switch.

**Left open:** whoever hides until wave 9 is over still fools him, for about 130 to 160 gold. In about 1 match in 6, players who switch to one new kind of tower are caught a second time, more than half of them only in wave 9 or after it.

**Learned (concepts)**
- *Test the idea before you recommend it.* The first version sounded right and was wrong in both directions.
- *Shared luck.* 96 matches over the same 16 seeds looked like a big drop. With 96 different seeds it was gone.

---

## 2027-01-01: Towers lose worth, and saboteurs roll dice

**Asked (Anthony):** selling should be at a discount, with the full price only at level 1, like depreciation. Saboteurs should be more random.

**Built**
- A tower sells for 100, 85, 70 or 55% of its gold by level, and half of that during a wave. The panel shows it, with the drop before you upgrade.
- Dice decide when saboteurs come, how many, which tower they pick and how long they stay. Every match still brings nine per gate, dealt like cards.

**Measured with scripted players**
- The open field suddenly got much harder (53 wins of 80 instead of 72), even with no saboteurs at all. The old saboteurs had also been nine seconds of quiet inside waves 6, 8 and 10. With that quiet back it is 78 of 80.
- Mixed towers win 137 of 144 matches (131 before), one kind alone 35 of 144 (39 before). Complete beginners on Easy win all 144 on the two river maps.
- The Warden alone won Spiral in 24 of 64 matches, by 1 to 5 lives. His levels 3 to 5 do 8% less damage now: 8 of 64. Ordinary matches didn't change (62 of 64 both ways).

**Found by the separate QA pass, fixed**
- Four saboteurs at once in the last wave decided matches for weaker players (6 wins of 48, against 43 when they came in wave 5). The biggest raid now never falls in the last two waves. Some luck remains: a complete beginner on normal who ignores them won 25 of 26 matches with none in wave 10, and 7 of 19 with two. Better players win either way.
- Phones never showed the loss before you upgrade, and during a wave the panel said 100% above a button that said 50%.
- "13 left" gave away how many saboteurs were hiding, and the board named the wrong waves at both ends.

**Left open:** fooling the Warlord still works. It costs about 60 gold, because towers are mostly level 1 in waves 3 to 5. Steeper discounts hardly change that.

**Learned (concepts)**
- *A deck instead of a die.* Rolling fresh each wave would make some matches cruel and others empty. Shuffling a fixed set keeps the surprise and makes the total fair.
- *Side effects.* Taking something out of a wave also takes out the time it used. Measuring "without it" first showed that the dice weren't to blame.

---

## 2026-12-31: The Warlord learns, saboteurs, and weather

**Asked (Anthony):** ideas that make the game more challenging and fun. He picked these three, with weather as a choice before each match. The ideas from Kingdom Rush are on hold.

**Built**
- The Warlord watches waves 3 to 5 and dresses his army of wave 10 against whatever hurt most.
- Saboteurs climb the best tower near the road and silence it until a hero comes. A click on the red sign sends yours, and they come back by themselves.
- Weather with a forecast, on or off in the menu and the lobby. Fog, wind and sun are new to look at.

**Measured with scripted players**
- With the same counter for every tower, Bolts were crushed and Fire alone still won. Now each tower has its own: arrows lose a quarter, fire three quarters.
- One kind of tower alone won 23 of 96 matches, mixes won 88, and players who started with one kind and adapted won 82. Each kind alone wins about equally rarely: 5 to 7 of 24.
- If all Mages were still without an element in wave 5, the Warlord learned nothing. He now keeps watching.
- Beginners with only Bolts started losing on Easy, so Easy is now 40% less health and the army half as well prepared.

**Found by the separate QA pass, fixed**
- A complete beginner lost Spiral on Easy. My own check had missed it, because my beginners took relics.
- Saboteurs hardly mattered: ignoring them cost nothing, and sending the Warden even cost lives, because he stayed away. Now there are three, for 25 seconds, with a longer reach, and heroes return. Over 320 matches a rescue is worth about one life on average.
- A perfectly played Warden then won Spiral alone by one life, so he does 6% less damage.
- Between waves towers showed the old weather, the Warlord's message was overwritten by the relic choice, and signs could lie below the screen.

**Left open:** swapping all towers for waves 3 to 5 still fools the Warlord, because selling between waves is free.

**Learned (concepts)**
- *Sample size:* with 8 matches per case, rescuing a tower seemed to pay everywhere. With 32, it paid in most cases and not in some. Small samples tell nice stories.
- *Dominant strategy:* if one plan always wins, more content doesn't help, because nobody needs it. An opponent who answers the player fixes that better than weakening the plan.

---

## 2026-12-31: Relics and the Treasure hound

**Asked (Anthony):** the third step toward endless combinations: choose one of three random bonuses, three times a match.

**Built**
- 12 relics, offered after waves 2, 5 and 8. One of the three always helps a tower you have.
- The Treasure hound: fast, 30 gold, no lives lost. The hound's model in gold.
- A seed in every match. The relay hands it out, so both computers draw the same relics.

**Measured with scripted players**
- At first Giant's powder and the Alchemist's stone did nothing, and Mason's seal (20% off) did too much. The stone now makes reactions explode, and the seal gives 10%.
- Three relics made every match easier. With enemies growing 37% per wave instead of 35%, players with relics do about as well as players without did before.

**Found by the separate QA pass, fixed**
- Pressing `1` for a tower just as the panel opened took a relic for good. Keys now wait a moment, like clicks did.
- Alone, upgrades and towers still went through unseen while time waited. Now a message says to choose first.
- A wasted Laurel wreath, Ice towers that stopped too early with Heart of winter, and a Huntress' rain that ignored relics.
- Beginners without relics could lose on Easy, so Easy is now 35% less health.

**Learned (concepts)**
- *Seeded randomness:* the dice are part of the match. Same seed, same rolls, so luck and multiplayer go together.

---

## 2026-12-31: Towers that react to each other

**Asked (Anthony):** always something to do, strategy, and endless combinations. This is the second step, after the heroes.

**Built**
- Four reactions: Cold current, Icebreaker, Wildfire and Flaming arrows. They also work between friends' towers and with the Huntress' and the Runekeeper's shots.
- Names over the enemies, a message the first time, lines in the tower panel, and a count at the end.

**Measured with scripted players**
- In the first version two of the four never happened in 39 matches: freezing and burning ground came too late. Flaming arrows now also take fire from burning enemies.
- Even then, one Fire mage and three Bolts hardly ever did it, because everyone shoots the leader, who burns already. Now the arrow passes the flames on to the next one.
- In 320 matches with five mixes, 299 were won, against 293 without reactions. So they help a little, and no mix became a sure win.
- Scripted friends never build near each other, so a test places their towers in the shared middle on purpose.

**Found by the separate QA pass, fixed**
- Messages wiped each other, so an explanation could be lost for good. It now waits for its turn and counts only once it could be read.
- Two names at one spot, a tall tower panel on phones, nearly burnt-out fire that was still passed on, and a Huntress' rain that lit everyone at once.

**Learned (concepts)**
- *Test for "does it ever happen", not only "is it correct":* every rule passed its test while two of them were invisible in play.

---

## 2026-12-31: Four heroes, each with a power you aim

**Asked (Anthony):** choose a hero from the start, four of them, and always something to do. He picked Warden, Huntress, Runekeeper and Captain.

**Built**
- A hero choice in the menu and the lobby. Online, each player brings and trains their own; before, both shared one Warden.
- Powers: press the button (or `C`), then pick the spot. The circle says how many it would catch.
- Stand-in figures from the archer, the elf mage and the Warden. The Huntress runs with the Warden's steps, copied from bone to bone, and the Runekeeper got leg bones.

**Measured with scripted players**
- With the first numbers, a Huntress and a Runekeeper who kept moving won Switchback without a single tower. Both do less damage now. The QA pass then found single spots where a parked Huntress still won Spiral alone, so she was lowered again; now no spot on either river map wins for any hero.
- Training a Runekeeper or a Captain was worse than buying towers. Their levels now give more.

**Learned (concepts)**
- *Cooldown as a question:* a power that is always ready is just clicking. 25 seconds makes you ask "now, or wait for something better?"

---

## 2026-12-31: Join with a code

**Asked (Anthony):** join by code. Every room already had an 8-character code inside its link. The lobby now shows it, and **Play with a friend** has a box to type it in. Small letters, spaces, dashes and a pasted link all work. The code has no I, L, O, 0 or 1, because they are easy to mix up.

---

## 2026-12-30: Online play, and two fixes for uneven teams

**Asked (Anthony):** put the relay online, close a gate when its player leaves, and let each player choose Normal or Easy.

**Built**
- The relay runs in Jon's Cloudflare account. **Play with a friend** now shows in the menu.
- While someone is away, no new wave comes through their gate.
- Easy gives the enemies from your own gate 30% less health. It's in the start menu, works alone too, and is remembered.

**Measured with scripted players** (winning strategies only; they never help each other)

| Team | Switchback | Spiral | Open field |
|---|---|---|---|
| Friend quits in wave 5, before | 1 of 11 | 1 of 11 | 0 of 7 |
| Friend quits in wave 2, 5 or 8, now | 11 of 11 | 11 of 11 | 7 of 7 |
| With a beginner on Normal | 2 of 11 | 4 of 11 | 0 of 7 |
| With a beginner on Easy | 11 of 11 | 11 of 11 | 0 of 7 |

On the open field Easy doesn't save a beginner who never builds a maze.

**Learned (concepts)**
- *Agree before the first tick:* Easy is part of the match's setup, like the map. Every computer starts from the same setup and the same commands, so they all get the same match.

---

## 2026-12-30: Triple speed

**Asked (Anthony):** a 3× speed option.

**Built**
- The speed button and `F` go 1×, 2×, 3× and back. Online it counts for both players, as before.
- The relay hands out turns every 50 ms at most. At 3× it sends two turns, then one, then two, so three arrive in the time of one.
- Anthony also asked for Cannons to hit only ground enemies. They already did: their aim and their blast both skip Flyers.

**Learned (concepts)**
- *Faster, not bigger, steps:* at 3× the game plays three times as many small steps instead of longer ones. So a match has the same result at every speed.

---

## 2026-12-30: A splash screen

**Asked (Jon):** a splash screen with a logo made from the head with sunglasses on his character sheet, ringed in colors, with the name in large letters to its right. Jon approved a picture first.

**Built**
- The logo shows over the blurred live map when the page opens. Any key, click or tap opens the map menu.
- An invitation link skips it, so a friend still lands on the name box. Leaving a match goes to the menu, not back to the splash.
- The logo is one 90 KB picture. The big originals are in `art/splash/`.

**Not tested:** a real phone.

---

## 2026-12-30: A shorter Cloudflare address

**Asked (Jon):** the Cloudflare address becomes https://tdt.semperninjai.workers.dev. GitHub Pages hasn't changed. The co-op server's allowed list has both the new and the old address. Browsers remember a player's settings per address, so they start fresh on the new one.

---

## 2026-12-29: A simpler Cannon, Mage and Wall

**Asked (Jon):** give the other three towers the simple look of the archer tower, check them for clipping and put them live. This replaces the cracked, split and floating Mage's towers Anthony chose on 2026-12-26.

**Built**
- All three have few, big, clean stones, without moss, cracks or rubble.
- Mage: one bold thing per element, bigger with each level. Fire has black claws, and flames between them at level 4. Ice has a huge shard on the back corner. Lightning has two, three, then four copper rods. The top is wider, so two mages can turn around on it.
- Cannon: no fires on the walls. Corner towers come at level 2, slate caps and a glowing furnace at level 3. The gunners stand farther from the gun.
- Wall: a block of big plain stones. A row still reads as one wall.
- Triangles, old and new: Cannon 3,547 to 4,969, now 1,679 to 2,951. Mage 3,836 to 5,168, now 1,992 to 3,062. Wall 3,448, now 1,588. Their files went from 5.6 to 1.7 MB.

**Checked for clipping:** every mage, gunner and gun against its own tower, in each pose and 24 directions, by computer, and then in close-ups. No one passes through the stone, and no tower reaches into its neighbor's ground. While he lights the gun, the gunner's pole touches it, as it should.

**Learned (concepts)**
- *Baked shadow:* the soft shadow is painted once, in Blender. A hidden copy of each tower that helps with it stuck out a hair on the sides facing the middle, which painted them black. Making that copy thinner, not smaller, fixed it. The archer tower still has those dark sides until it is built again.

**Not tested:** a real phone.

---

## 2026-12-28: Jon's changes don't need Anthony's OK

**Decided (Anthony):** he is happy with Jon's pace, and Jon can put his own changes live without his OK. `CLAUDE.md` says so now. Older notes that say "Anthony hasn't reviewed it yet" stay as history and aren't waiting on anything.

---

## 2026-12-29: A wind rune on the piercing tower

**Asked (Jon):** a rune that glows more, floats just off the wall and looks less rigid. Jon chose this one, Gust, from three painted designs and approved a clip of it before it was built in. Anthony hasn't reviewed it yet.

**Built**
- One painted rune hovers in front of the wall that faces you, in place of the straight strokes on all four sides. It sways a little and lights the stones behind it.
- When a tower is upgraded to Piercing arrows, the rune flares up once and then shines steadily.
- `art/paint_rune.py` paints it.

**Learned (concepts)**
- *Painted light:* a rune made of tubes always looks stiff. This one is a flat picture of brush strokes, added to what is behind it like real light, so its dark parts vanish.

---

## 2026-12-29: One torch on the archer tower

**Asked (Jon):** bring a torch back, where it doesn't block the archers. Jon approved a picture first. Anthony hasn't reviewed it yet.

**Built**
- One torch per Bolt tower, at every level, on the back right corner as you see it. On a phone held upright the stair turret stands in that corner at level 3 and on the rune tower, so there the torch is back left.
- The rune tower lost its three iron thorns, which stood where the torch goes.
- Jon then asked for a more subtle flame, so this torch burns about a quarter smaller, dimmer and slower than other fires, with less glow at night.

**Learned (concepts)**
- *Place for the camera:* "back right" depends on where you look from, and the camera is turned a quarter on wide screens. So the torch is its own model, and the game picks the corner.

---

## 2026-12-29: A simpler archer tower

**Asked (Jon):** the archer tower is a little too detailed. Jon chose to put it live before Anthony saw it. It moves the keep away from the weathered stone Anthony decided on 2026-12-26, so he may want to change it back.

**Built**
- Few big stones instead of many small ones. No moss, cracks, iron bands, arrow barrels or loose boulders.
- No fires at any level (Jon, after seeing the first version); it was four from level 2. The elf mage's staff still glows, and so do the runes.
- One large rune per side on the rune tower. Height, crew and what tells the levels apart are the same.
- Triangles, new and old: level 1 2,413 (6,153), level 2 2,808 (8,205), level 3 3,168 (11,527), piercing 3,535 (12,879), volley 3,989 (12,567). The keep's files went from 3.4 to 0.8 MB.
- The Cannon, the Mage's tower and the walls keep their weathered stone.

**Learned (concepts)**
- *Height is only a picture:* the rules measure distance on flat ground. A taller tower doesn't shoot farther; only the numbers in `src/config/gameData.ts` decide that.

**Not tested:** a real phone.

---

## 2026-12-28: The riverbanks are layered rock

**Asked (Jon):** try Patina, a tool that makes textures from short recipes, on the riverbanks. Jon chose to put it live before Anthony reviewed the look.

**Built**
- The banks show beds of stone in the browns they had before, on every river map. The two pictures are 86 KB together.
- The recipe is `art/ground/riverbank.pat`. Changing a number there and exporting again gives a different rock.

**Learned (concepts)**
- *Normal map:* a picture that tells the light which way each spot of a flat wall faces, so it looks bumpy. Programs disagree about which way is up. Get it wrong and every bump turns into a dent.

---

## 2026-12-28: Enemies walk down the middle of the river

**Asked (Jon):** the path seemed to favor one side of the river. It did. Anthony hasn't reviewed it yet.

**Why it happened:** the river is two cells wide and enemies walked from cell center to cell center, so there was no middle to walk on. They took whichever of the two lanes was shorter, which hugs the inside of every bend.

**Built**
- On Switchback and Spiral, for one and for two players, every road now has a line down its exact middle with rounded bends. Enemies, the dots and the "Covers … steps" hint all use it.
- The open field works as before, because there your towers decide the way.
- The routes got a little longer: Switchback 80 steps instead of 77, Spiral 97 instead of 93.
- Towers on the inside of a bend lost half a cell of closeness, so Switchback got slightly harder for the scripted players. Enemy health there went from 70% to 68%. They now win 17 of 48 matches alone (17 before) and 17 of 48 as two (16 before). On Spiral it is 15 (16 before) and 18 (18 before), with nothing changed. Flyers on Switchback for one keep the health they had.

**Learned (concepts)**
- *Grid and path are two things:* the grid decides where you can build. On a road that never changes, the walk doesn't have to follow the grid at all.

---

## 2026-12-28: Flyers sweep across Switchback

**Asked (Jon):** Flyers should take a longer route. Jon chose a big arc over a straight line. Anthony hasn't reviewed it yet.

**Built**
- On Switchback for one player, Flyers curve out over the far bends and back to the crystal: 42 cells instead of 27, about 26 seconds instead of 17.
- Faint dashes on the ground show the way from the start. They brighten when Flyers are next.
- These Flyers have 75% more health. With the old health, the scripted players let half as many through (86 instead of 171 in 48 matches). Now it is 173, and they win 17 matches instead of 18.
- Spiral, the open field and Switchback for two keep the straight line.

**Learned (concepts)**
- *Bézier curve:* two end points and two points that pull the line aside. Moving one of the pulling points reshapes the whole flight, so each map can get its own in one line of `src/config/maps.ts`.

---

## 2026-12-28: Switchback's crystal lines up with the gate

**Asked (Jon):** move the crystal to the same line as the entry gate, and have the river follow. Anthony hasn't reviewed it yet.

**Built**
- On the map for one player, the last bend now runs the full height of the field. The route is 77 steps; it was 70.
- Enemy health stays at 70%. The scripted players win 18 of 48 matches, the same as before.
- The map for two is unchanged: both rivers share one crystal in the middle, so it can't line up with both gates.

---

## 2026-12-28: New Runners, Brutes, Flyers and Warlord

**Asked (Jon):** the last four enemies, each made from Jon's own character sheet. Anthony hasn't reviewed it yet.

**Built**
- All four figures were generated with Tripo Studio. The Brute's club, the Warlord's mace and banners, and all movement were made in Blender.
- The Runner gallops: its back folds and stretches with every stride. The Flyer beats its wings with the tips a little behind the arms.
- Each round of the walk now covers more ground for the Runner, the Brute and the Warlord, to fit their longer legs, so their feet don't slide. Their speed in the rules is the same.
- Triangles, new and old: Runner 1,800 (1,216), Brute 2,496 (1,592), Flyer 1,500 (1,036), Warlord 3,941 (2,476).
- The Warlord now falls along the river, because sideways he is taller than the river is wide and sank into the bank. He falls backward, or forward just after a bend.
- `art/build_warband.py` makes the game's model files. `art/build_enemies.py`, which built the old ones from simple shapes, is gone.

**Learned (concepts)**
- *Pose for the camera:* from above you mostly see the top of a head. Every mask is tilted up a little more than is natural, so that you see a face.

**Not tested:** speed on a real phone.

---

## 2026-12-28: New gunners and Walkers

**Asked (Jon):** new gunners for the Cannon towers and a new Walker, each made from Jon's own character sheet and a sheet of their gear. Anthony hasn't reviewed it yet.

**Built**
- Both figures were generated with Tripo Studio. The dragon-headed lighting pole, the cleaver, the shield and all poses were made in Blender.
- The gunner who fires now turns to the back of the gun and touches it with the ember, one hand over his ear.
- The Walker keeps its eight steps and its stride, so its feet still don't slide. It has 2,140 triangles; the old one had 1,306, and the people on the towers have about 4,700.
- `art/build_gunner.py` and `art/build_walker.py` make the game's model files. The code that built the old ones is gone.

**Learned (concepts)**
- *Turn a weapon toward the camera:* held the natural way, the cleaver showed only its thin back from above. A quarter turn of the blade makes it readable, and nobody notices the odd grip.

**Not tested:** speed on a real phone.

---

## 2026-12-28: The Warden in lion armor

**Asked (Jon):** the Warden should look like a magnificent knight, made from Jon's own character sheet and greatsword sheet. Anthony hasn't reviewed it yet.

**Built**
- The figure was generated with Tripo Studio. The greatsword, the royal blue cape and all eight poses were made in Blender.
- `art/build_warden.py` turns it into the game's model files. The blockier knight it used to build is gone. The trail of a blow is a little wider, to match the longer sword.

**Learned (concepts)**
- *Hands decide if a sword looks heavy:* the pose starts from where the sword is, and the arms are worked out backward from it. That way both fists always close around the grip.

---

## 2026-12-28: Folds and seams on the archers and mages

**Asked (Jon):** make the current models more realistic. Jon liked the first try, but wanted it cleaner, so there is no dirt, cloth grain or wear. Anthony hasn't reviewed it yet.

**Built**
- The archers and all mages show the folds, straps, seams and braided hair of their detailed originals. The shapes themselves have no extra triangles.
- The long capes have darker folds to match.
- `art/surfaces.py` makes the pictures. A new figure needs its original beside it as `original.glb`.

**Learned (concepts)**
- *Bake the detail before you throw it away:* a light model can still look detailed if a picture remembers which way the detailed surface faced (a "normal map") and where its hollows were.

**Not tested:** speed on a real phone. Each figure now reads two pictures instead of one.

---

## 2026-12-27: The elf mage

**Asked (Jon):** a young elf mage from Jon's own character sheet, as the extra mage on the Mage towers and on the piercing Bolt tower. Jon chose to put it live without a playtest first. Anthony hasn't reviewed it yet.

**Built**
- From level 2, every Mage tower has two mages: the bearded one, whose staff the spells leave from, and the elf beside him. Looks only.
- On the piercing Bolt tower she replaces the rune mage, whose picture is gone.

**Learned (concepts)**
- *Colors change in the game's light:* her pale blue skin turned white in the game, because it brightens the pictures. The picture has to be darker than what you want to see.

---

## 2026-12-27: A Warden you can move

**Asked (Jon):** the Warden should be movable on the map instead of stationary. Jon chose to put it live. Anthony hasn't reviewed it yet.

**Built**
- Select the Warden, then click or tap the ground, and he guards that spot. He finds his way around towers.
- `move` is a new command, so it works in replays and online.
- Scripted players that move him: one keeps him on the front enemy, one parks him where most towers shoot.

**Learned (concepts)**
- *Give an order, not a joystick:* he gets a spot to guard and fights by himself there. That works with one tap on a phone, and only one small command travels online.
- *Freedom needs a price:* the farther he stands from the crystal, the less he can do about a leak, and the longer his walk back after a fall. No other number had to change.

**Next:** play it, and see if moving him during a wave is fun or a chore.

---

## 2026-12-27: New mages

**Asked (Jon):** a new mage from Jon's own character sheet, live in the game. Anthony hasn't reviewed it yet.

**Built**
- One figure in five colors, resting and casting, with a staff whose crystal matches the element.
- `art/build_mage.py` makes the game files. What it shares with the archer moved to `art/baking.py`.

**Learned (concepts)**
- *Draw once, color many times:* the robe is one clear blue on the sheet, so a script can find it and repaint it. Five mages for the price of one.

**Next:** the Warden.

---

## 2026-12-27: A new archer

**Asked (Jon):** a new archer from Jon's own character sheet on every Bolt tower: one, two, then three, with long capes once you choose a path at level 4. Jon chose to put it live without a playtest first. Anthony hasn't reviewed it yet.

**Built**
- The figure was generated with Tripo Studio, then brightened and made lighter. The bow, the long cape and the three poses were made in Blender.
- `art/build_archer.py` turns it into the game's small model files. The old ranger and guards are gone.

**Learned (concepts)**
- *Show progress on the figure, not in a number:* a longer cape says "this one is special" from far away.
- *Detail costs drawing time:* each new archer has four to five times the triangles of the old ones.

**Next:** play it on a phone with many Bolt towers and watch for stutter. If it stutters, a lighter archer for phones is the first thing to try.

---

## 2026-12-27: The new look goes live

**Decided (Anthony):** publish everything built since the stone keep: towers, mages, warband, light, the Warden, the Warlord, walls, flyers and weather. Someone is joining to help build, so the README now says how to propose changes.

**Next:** Anthony plays it on real devices and watches for stutter.

---

## 2026-12-26: Walls, flyers and snow (preview only)

**Asked (Anthony):** sent three recordings of Lazerus TD.

**Built**
- Walls for 5 gold that become towers in place, flyers that ignore the maze, snow that announces them, a board that counts down to both, and a forest around the open field.

**Learned (concepts)**
- *Split a big decision in two:* first the shape of the maze, then what goes where. Each half is easier and more fun than both at once.
- *Every strong plan needs a question it can't answer:* mazes had none, until something flew over them.

**Next:** Anthony plays it. Then bigger enemies late in a match, or three Wardens to choose from.

---

## 2026-12-26: The Warden and the Warlord (preview only)

**Asked (Anthony):** take inspiration from a Lazerus TD video, write down what we can use, build some of it and preview it.

**Built**
- The Warden, a knight at the crystal who fights leaks; the Warlord in waves 5 and 10; rain that announces it; interest on saved gold.
- The list of ideas, with what we left out and why: `docs/ideas-from-lazerus-td.md`.

**Learned (concepts)**
- *A second chance is more exciting than a safety net:* a leak used to be over in a blink. Now it's a duel you can watch, win or lose.
- *Warn with the world, not with text:* rain says "boss" without a single word.

**Next:** Anthony plays it. Then walls that become towers, or flyers.

---

## 2026-12-26: Fire, ice and lightning (preview only)

**Decided (Anthony):** a Mage tower: one mage at level 1, fire, ice or lightning at level 2, deeper versions at 3 and 4. He took all of Claude's picks: the Mage replaces Frost, and level 4 spells cast themselves.

**Built** (mode: Just build it)
- The rules for burning, spreading, freezing, bursting, jumping, meteors, stuns and burning ground, all in whole numbers and in the fingerprint.
- Ten towers, four mages, and new fire that has no outline.
- Limits per frame for flames, bolts and splinters, so a big wave stays light.

**Learned (concepts)**
- *Control is stronger than damage:* the first ice mage held wave 10 almost alone, because nobody could move. A pause between freezes fixed it.
- *Many good plans:* fire, lightning, three mages, or Cannon with ice all win on the rivers now. Before, only Cannon with Frost did so reliably.

**Next:** Anthony plays it. Then sound, or elements that react.

---

## 2026-12-26: Arrows that land (preview only)

**Asked (Anthony):** spacing is better; make the arrows cooler and less like a cartoon.

**Built**
- Thin arrows with steel heads and worn feathers, a curved wisp of air in place of the white bar, gravity, spin and a quiver off the bow. Volleys ripple and arc.
- Arrows stick in enemies and fall with them, enemies flinch, misses stand in the ground, and the river swallows its own.
- Bolt shots fly faster: 16 to 20 cells a second, piercing 22 to 28. `npm run balance -- lab` shows hardly any change.

- Limits, so a big wave stays light (Anthony): 3 arrows in a raider, 2 in a hound, 5 in a troll, 80 in all bodies together and 25 in the ground. Stress test with 40 level 4 towers: the stuck arrows are 8,000 of 860,000 triangles. The towers are the heavy part.

**Learned (concepts)**
- *The hit sells the shot:* a flight lasts a quarter of a second, so what you remember is what happens when it lands.
- *Real, but readable:* true-to-size arrows vanish from the normal camera, so they grow a little as you zoom out.

---

## 2026-12-26: Room to breathe, and a choice (preview only)

**Decided (Anthony)**
- Towers side by side were too crowded, so each needs to stand out.
- The Bolt shows 1, 2, then 3 archers. At level 4 you choose piercing arrows or a volley.

**Built** (mode: Just build it, carried over)
- Slimmer, lower towers, each kind on its own ground. The rules still use the full 2 x 2 cells, because on the open field towers are the walls of the maze.
- Level 4 in the rules, online play, the panel (Q and E) and two new buildings.
- `npm run balance -- lab`: how much gold each tower needs to hold a wave.

**Learned (concepts)**
- *Test the test:* the scripted players spread their gold and never reached level 4, so they said nothing about it. The lab puts equal gold in equal spots.
- *A choice needs two good answers:* with the first numbers Volley needed a third less gold than Piercing, so nobody would have picked Piercing.

---

## 2026-12-26: Stone, iron and bone (Milestone 2, preview only)

**Decided (Anthony)**
- Gritty realism, an old stone keep with visible archers for the first tower, with magic later. The archers and mages of the Lord of the Rings films set the mood; every design is our own.
- Keep building overnight.

**Built** (branch `keep-tower`, not on the live site; mode: Just build it, carried over)
- Three towers with three levels each, whose crews aim, draw, fire and recoil.
- Three enemies with a walk of eight pictures, chosen by distance walked, so their feet don't slide.
- Smoke, explosions, ice, falling bodies, four kinds of light, a gatehouse and a shrine.
- Rules and balance are the same.

**Claude's own calls, to confirm or change:** everything in the "Look: the rest" row of the design document, levels 2 and 3 of the keep, and calmer grass colors.

**Learned (concepts)**
- *Outline first:* square, round and slim. You know a tower before you see any detail.
- *Bake it once:* dirt, moss and soft shadow are worked out in Blender and saved as a picture. The game only shows it, so detail costs almost nothing.

**Not tested:** how smoothly it runs on a real computer or phone.

**Next:** Anthony plays the preview and says what to keep.

---

## 2026-12-26: The river (start of Milestone 2)

**Decided (Anthony)**
- The fixed maps become rivers cut into the land, after a Warcraft III custom map he remembered. Same idea, our own art.
- Towers and enemies should look like more realistic fantasy. We work out one tower first.
- Maybe a light that is bright or dark, changing or random.

**Built:** `src/view/river.ts`: water, banks, forest. Only the picture changed; rules and balance are the same.

**Not tested:** how smoothly it runs on a real computer or phone.

**Next:** Anthony answers the questions about the first tower.

---

## 2026-12-25: Maps and playing together (Milestone 1)

**Decided (Anthony)**
- Fixed mazes plus the open field; players pick a map.
- Keep building now, edit afterwards. The playtest gate was skipped: Milestone 0 had not been playtested when this was built.

**Built** (mode: Just build it, carried over)
- Three maps, each for one or two players: Switchback, Spiral, Open field.
- Two-player co-op: own lanes, shared ground, giving gold, pausing and rejoining by the same link.
- The relay, tested on our side only. It goes online when Anthony has set up hosting (`docs/relay-setup.md`); until then the live game hides the button.

**Learned (concepts)**
- *Send the clicks, not the enemies:* the relay numbers tenths of a second and passes on who clicked what. Both computers work out the rest, and end up with exactly the same match.
- *A list of clicks is also the save file:* someone who drops out gets the list and replays it in a moment.
- *Endings are harder than middles:* 150 stormy matches stayed in sync, but rejoining after 8 minutes and matches that ended during a dropout were both broken. The testers found it, not the builder.

**Decide after the playtest:** the open questions in `docs/qa/test-plan.md`.

**Next:** Anthony sets up the relay and plays. Then Milestone 2, the look.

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
