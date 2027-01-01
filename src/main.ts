// MAIN: puts the pieces together. Input becomes commands, the match runs in ticks,
// and the stage draws whatever the match looks like now.

import { isOnHero, towerUnder } from "./view/pick";
import { CELL, ENEMIES, GEAR, HEROES, LESSON, SABOTAGE, WEATHERS, REACTIONS, RELICS, TICKS_PER_SECOND, TOWERS, TOWER_KINDS, hasBoss, hasFlyers, isHeroId, type HeroId, type PathId, type ReactionId, type RelicId, type TowerKind } from "./config/gameData";
import { isMapId, type MapId } from "./config/maps";
import { RELAY_URL } from "./config/online";
import { FixedTickLoop } from "./core/gameLoop";
import { CODE_LENGTH, CODE_LETTERS, SPEEDS, cleanName, isCode, readCode, type ToRelay } from "./net/protocol";
import { Session, type Socket } from "./net/session";
import { Match } from "./sim/match";
import { centerOf, traceRoute, type Spot as Place } from "./sim/paths";
import { hasChoice, towerCenter, type Command, type Tower } from "./sim/sim";
import { fitField, toGround, toScreen, worldX, worldZ, type CameraView } from "./view/cameraMath";
import { WATER } from "./view/river";
import { MOOD_IDS, isMoodId, type MoodId } from "./view/moods";
import { Stage, type Ghost, type Pending } from "./view/stage";
import { HERO_ID } from "./view/heroArt";
import { GIFT, Hud, PATH_KEYS, REFUSALS, REFUSED } from "./ui/hud";
import { directionOf, snap, wallBetween, type Direction, type Spot } from "./ui/placing";

/** Set at build time. Friends need the same version, or their matches would differ. */
declare const __VERSION__: string;

/** `?relay=local` works only on your own computer, so a link can't send anyone to a strange server. */
const isLocal = ["localhost", "127.0.0.1"].includes(location.hostname);
const relay = isLocal && new URLSearchParams(location.search).get("relay") === "local" ? "ws://localhost:8787" : RELAY_URL;

const canvas = document.querySelector<HTMLCanvasElement>("#game")!;
const hudRoot = document.querySelector<HTMLElement>("#hud")!;

let map: MapId = "switchback";
let match = new Match({ map, players: 1 });
/** The online match, or null when playing alone. */
let session: Session | null = null;
let room: string | null = null;
let me = 0;

let stage: Stage;
try {
  stage = new Stage(canvas, match.sim.field);
} catch (error) {
  hudRoot.textContent = "This game needs WebGL, which your browser has switched off or doesn't support.";
  throw error;
}

let speed = 1;
let isPlaying = false;
let isPaused = false;
let endShown = false;

let picked: TowerKind | null = null;
/** A tower's number, 0 for nothing, or HERO_ID. */
let selected = 0;
/** Where the tower in your hand would go. */
let spot: Spot | null = null;
/** Where a wall drag began. */
let wallStart: Spot | null = null;
/** Fixed by the second tower, so a crooked drag doesn't leave stray ones behind. */
let wallDirection: Direction | null = null;
/** Placed during this drag, so a refused spot isn't tried on every mouse move. */
let wallDone = new Set<string>();
/** Towers sent to the relay that haven't come back yet. */
let pending: (Pending & { until: number })[] = [];
let mouse = { x: 0, y: 0, isInside: false };

const hud = new Hud(hudRoot, {
  pick, call, upgrade, train, selectHero, aimPower, raise, sell, toggleSpeed, togglePause, chooseMap, chooseLight, chooseEasy, chooseHero, playAlone, meet, startTogether, give, playAgain, leave, chooseRelic, openOffer, chooseWeather, sendHelp,
  deselect: () => { selected = 0; },
}, relay !== "");

function send(command: Command): void {
  // Time stands still, so nothing would show until later.
  if (!session && command.type !== "relic" && isOfferOpen()) return hud.toast("First choose a relic, or put it off");
  if (!session) return match.send(command);
  session.command(command);
  if (command.type === "build") pending.push({ kind: command.kind, x: command.x, y: command.y, until: performance.now() + 1500 });
}

/** Browser storage can be switched off; the game works without it. */
const memory = {
  read(key: string): string {
    try {
      return localStorage.getItem(`tower-defense-${key}`) ?? "";
    } catch {
      return "";
    }
  },
  write(key: string, value: string): void {
    try {
      localStorage.setItem(`tower-defense-${key}`, value);
    } catch { /* fine */ }
  },
};

// ── Starting, meeting and leaving ────────────────────────────────────────────

/** Shows a match from the start (or, after rejoining, from wherever it is). */
function begin(next: Match, seat: number): void {
  match = next;
  me = seat;
  map = next.setup.map;
  isPlaying = true;
  news.length = 0;
  offerMode = "auto";
  sentRelic = null;
  isPaused = false;
  endShown = false;
  selected = 0;
  pending = [];
  drop();
  stage.setField(match.sim.field);
  stage.setMood(lightFor());
  stage.clear();
  zoom = 1;
  hud.show(null);
  hud.showPaused(null);
  // The bars change size with what's in them, so measure after filling them.
  updateHud();
  resize();
}

/** What the player picked in the menu. "any" means a surprise each match. */
let light: MoodId | "any" = "any";

function chooseLight(next: MoodId | "any"): void {
  light = next;
  memory.write("light", light);
  hud.markLight(light);
  stage.setMood(light === "any" ? "day" : light);
}

/** Weaker enemies from your own gate. Online each player chooses for themselves. */
let isEasy = false;

function chooseEasy(next: boolean): void {
  isEasy = next;
  memory.write("easy", isEasy ? "yes" : "no");
  hud.markEasy(isEasy);
  session?.tell({ t: "easy", isEasy });
}

/** Whether each wave's weather changes the battle. Online it counts for both, so either can switch it. */
let hasWeather = false;

function chooseWeather(isOn: boolean): void {
  if (session) return session.tell({ t: "weather", isOn });
  hasWeather = isOn;
  memory.write("weather", isOn ? "yes" : "no");
  hud.markWeather(isOn);
}

/** Who you bring. */
let heroChoice: HeroId = "warden";

function chooseHero(next: HeroId): void {
  heroChoice = next;
  memory.write("hero", next);
  hud.markHero(next);
  if (session) return session.tell({ t: "hero", hero: next });
  if (!isPlaying) preview();
}

/** A surprise light. Online it follows from the room and the match, so friends see the same one. */
function lightFor(): MoodId {
  if (light !== "any") return light;
  if (!session) return MOOD_IDS[Math.floor(Math.random() * MOOD_IDS.length)]!;
  const text = `${room}${session.matchId}`;
  let sum = 7;
  for (let i = 0; i < text.length; i++) sum = (sum * 31 + text.charCodeAt(i)) >>> 0;
  return MOOD_IDS[(sum >>> 5) % MOOD_IDS.length]!;
}

function playAlone(): void {
  begin(new Match({ map, players: 1, easy: [isEasy], heroes: [heroChoice], seed: Math.floor(Math.random() * 2 ** 31), weather: hasWeather }), 0);
}

function chooseMap(next: MapId): void {
  if (session) return session.tell({ t: "map", map: next });
  map = next;
  memory.write("map", map);
  hud.markMap(map);
  preview();
}

/** The chosen map and hero show behind the menu. */
function preview(): void {
  match = new Match({ map, players: 1, heroes: [heroChoice] });
  stage.setField(match.sim.field);
  resize();
}

function secret(length: number, letters: string): string {
  // 256 isn't a multiple of 31, so skip the few values that would favor some letters.
  const limit = 256 - (256 % letters.length);
  let text = "";
  while (text.length < length) {
    for (const byte of crypto.getRandomValues(new Uint8Array(length * 2))) {
      if (byte < limit && text.length < length) text += letters[byte % letters.length];
    }
  }
  return text;
}

const linkTo = (code: string) => `${location.href.split("#")[0]}#room=${code}`;

/** @param code from a friend, or empty to use the room in the link or open a new one */
function meet(typed: string, code = ""): void {
  if (code.trim()) {
    const read = readCode(code);
    if (!read) return hud.refuseCode();
    room = read;
  }
  const name = cleanName(typed);
  memory.write("name", name);
  let isNew = room === null;
  isGuest = !isNew;
  room ??= secret(CODE_LENGTH, CODE_LETTERS);
  history.replaceState(null, "", linkTo(room));
  // Remembered per room, so reopening the link gives you your own seat back.
  const token = memory.read(`seat-${room}`) || secret(24, CODE_LETTERS);
  memory.write(`seat-${room}`, token);
  const address = `${relay}/room/${room}`;
  session?.close();
  session = new Session(() => new WebSocket(address) as unknown as Socket, { name, token, version: __VERSION__, get isEasy() { return isEasy; }, get hero() { return heroChoice; } }, {
    onLobby: () => {
      // The room's creator brings the map they picked in the menu.
      if (isNew && session!.map !== map) session!.tell({ t: "map", map });
      if (isNew && session!.weather !== hasWeather) session!.tell({ t: "weather", isOn: hasWeather });
      isNew = false;
      showLobby();
      if (isPlaying && match.sim.isOver) return; // look at the result first
      if (isPlaying) hud.toast("The match ended while you were away", 4);
      isPlaying = false;
      hud.show("lobby");
    },
    onMatch: (next) => begin(next, session!.you),
    onState: (by) => {
      const { seats, you } = session!;
      if (isPaused !== session!.paused) {
        isPaused = session!.paused;
        wallStart = null;
        hud.showPaused(isPaused && !match.sim.isOver ? (by === you ? "" : seats[by]?.name ?? "Your friend") : null);
      }
      if (speed !== session!.speed && by !== you) hud.toast(`${seats[by]?.name ?? "Your friend"} set the speed to ${session!.speed}×`);
      speed = session!.speed;
      seats.forEach((seat, i) => {
        const was = here[i] ?? true;
        if (i !== you && was !== seat.isHere) hud.toast(seat.isHere ? `${seat.name} is back` : `${seat.name} lost the connection. Their gate stays shut from the next wave`, 3);
      });
      here = seats.map((seat) => seat.isHere);
    },
    onConnection: (isConnected) => {
      hud.hold(isConnected ? null : isPlaying ? "Connection lost. Trying to get back…" : "Can't reach the server yet. Trying again…");
    },
    onRefused: (reason) => {
      stopSession();
      isPlaying = false;
      hud.showNotice(REFUSED[reason]);
    },
    onResync: () => hud.toast("Your computers disagreed, so the match was replayed", 3),
  });
  here = [];
  hud.show("lobby");
  showLobby();
}
let here: boolean[] = [];
/** Came with a link or a code, so someone should be there already. */
let isGuest = false;

function showLobby(): void {
  if (session && room) hud.updateLobby(linkTo(room), room, isGuest, session.seats, session.you, session.map, session.weather);
}

function startTogether(): void {
  session?.tell({ t: "start" });
}

function stopSession(): void {
  session?.close();
  session = null;
  room = null;
  hud.hold(null);
  history.replaceState(null, "", location.href.split("#")[0]);
}

function leave(): void {
  if (session || room) stopSession();
  isPlaying = false;
  isPaused = false;
  endShown = false;
  speed = 1;
  me = 0;
  pending = [];
  drop();
  selected = 0;
  hud.show("start");
  hud.markWeather(hasWeather);
  chooseMap(map);
}

function playAgain(): void {
  if (!session) return playAlone();
  isPlaying = false;
  endShown = false;
  hud.show("lobby");
  showLobby();
}

function give(): void {
  if (session && match.sim.gold[me]! >= GIFT) send({ type: "give", player: me, to: 1 - me, amount: GIFT });
}

// ── What the player can do ───────────────────────────────────────────────────

function pick(kind: TowerKind): void {
  if (!isPlaying || isPaused || match.sim.isOver) return;
  if (kind === "wall" && match.sim.field.isFixed) return hud.toast(REFUSALS.noWalls);
  const wasPicked = picked === kind;
  drop();
  selected = 0;
  if (!wasPicked) {
    picked = kind;
    if (mouse.isInside) aimAt(mouse.x, mouse.y);
  }
}

function drop(): void {
  picked = null;
  spot = null;
  wallStart = null;
  stopAiming();
}

function call(): void {
  if (!isPlaying || isPaused) return;
  const refusal = match.sim.whyNotCall(me);
  if (refusal) hud.toast(REFUSALS[refusal]);
  else send({ type: "callWave", player: me });
}

function upgrade(path?: PathId): void {
  if (!selected || isPaused) return;
  if (selected === HERO_ID) return train();
  if (match.sim.towers.find((t) => t.id === selected)?.kind === "wall") return hud.toast(`Turn it into a ${PATH_KEYS.map((key, i) => `${TOWERS[TOWER_KINDS[i]!].name} (${key})`).join(", ")}`, 3);
  const refusal = match.sim.whyNotUpgrade(me, selected, path);
  if (refusal === "chosen") return;
  if (refusal) hud.toast(REFUSALS[refusal]);
  else send({ type: "upgrade", player: me, id: selected, ...(path && { path }) });
}

/** Turns the selected wall into a real tower. */
function raise(kind: TowerKind): void {
  const wall = match.sim.towers.find((t) => t.id === selected);
  if (!wall || wall.kind !== "wall" || isPaused) return;
  if (wall.owner !== me) return hud.toast(REFUSALS.notYours);
  const refusal = match.sim.whyNotBuild(me, kind, wall.x, wall.y);
  if (refusal) hud.toast(REFUSALS[refusal]);
  else send({ type: "build", player: me, kind, x: wall.x, y: wall.y });
}

/** `auto`: it opens by itself between waves. Otherwise you opened it, or put it off. */
let offerMode: "auto" | "open" | "later" = "auto";
/** The choice on its way, so the panel doesn't ask twice. */
let sentRelic: { offer: string; at: number } | null = null;

const isOfferWaiting = (): boolean => {
  const offer = match.sim.offers[me]!.join();
  if (!isPlaying || match.sim.isOver || !offer) return false;
  return sentRelic?.offer !== offer || performance.now() - sentRelic.at > 8000;
};
const isOfferOpen = (): boolean =>
  isOfferWaiting() && !isPaused && !wallStart && !isAiming && (offerMode === "open" || (offerMode === "auto" && match.sim.isBetweenWaves));

function openOffer(isOpen: boolean): void {
  offerMode = isOpen ? "open" : "later";
}

function chooseRelic(id: RelicId): void {
  const offer = match.sim.offers[me]!;
  if (!isOfferOpen() || !offer.includes(id)) return;
  sentRelic = { offer: offer.join(), at: performance.now() };
  offerMode = "auto";
  send({ type: "relic", player: me, id });
}

let trainedAt = 0;
function train(): void {
  if (!isPlaying || isPaused) return;
  const hero = match.sim.heroes[me]!;
  const refusal = match.sim.whyNotTrain(me);
  if (refusal) return hud.toast(refusal === "tooEarly" ? `From wave ${HEROES[hero.id].levels[hero.level]!.from} on` : REFUSALS[refusal]);
  // Online the first click is still on its way, so a second one must wait for it.
  if (session && performance.now() - trainedAt < 700) return;
  trainedAt = performance.now();
  send({ type: "train", player: me, level: hero.level + 1 });
}

function selectHero(): void {
  if (!isPlaying || isPaused) return;
  drop();
  if (selected === HERO_ID) selected = 0;
  else pickHero();
}

const myHero = () => HEROES[match.sim.heroes[me]!.id];

/** Says how to move a hero, until the player has done it once. */
let hasMovedHero = false;
function pickHero(): void {
  selected = HERO_ID;
  if (!hasMovedHero) hud.toast(`Now pick a spot for the ${myHero().name} to guard`, 3);
}

/** Sends your hero to the ground under a pixel. */
function moveHero(px: number, py: number, isTouch: boolean): void {
  const { field } = match.sim;
  const at = groundUnder(px, py);
  const [x, y] = [Math.floor(at.x / CELL), Math.floor(at.y / CELL)];
  // Beside the map means "never mind".
  if (x < 0 || y < 0 || x >= field.width || y >= field.length) {
    selected = 0;
    return;
  }
  const refusal = match.sim.whyNotMove(x, y);
  if (refusal) return hud.toast(refusal === "over" ? REFUSALS.over : `The ${myHero().name} can't stand there`);
  hasMovedHero = true;
  send({ type: "move", player: me, x, y });
  // On a phone the panel covers the tower buttons, so give them back.
  if (isTouch) selected = 0;
}

/** Sends your hero to throw a saboteur off a tower: this one, or the closest. */
function sendHelp(id?: number): void {
  if (!isPlaying || isPaused) return;
  if (!session && isOfferOpen()) return hud.toast("First choose a relic, or put it off");
  const { sim } = match;
  const hero = sim.heroes[me]!;
  const gap = (t: Tower) => (towerCenter(t.x) - hero.x) ** 2 + (towerCenter(t.y) - hero.y) ** 2;
  const tower = sim.towers.filter((t) => sim.saboteurOn(t.id) && (id === undefined || t.id === id)).sort((a, b) => gap(a) - gap(b))[0];
  if (!tower) return hud.toast("No saboteur is on a tower right now");
  if (!sim.spotBeside(me, tower)) return hud.toast(`The ${myHero().name} can't get close to it. Use their power on the tower`, 3);
  send({ type: "help", player: me, id: tower.id });
  hud.toast(hero.down > 0 ? `The ${myHero().name} goes there as soon as they stand` : `The ${myHero().name} is on the way, and comes back afterwards`);
}

// ── The hero's power: press the button, then pick the spot ───────────────────

let isAiming = false;
/** A quick second click still belongs to the power, and mustn't select or send anyone. */
let usedAt = -1000;
const hasJustUsed = () => performance.now() - usedAt < 450;
/** Where it would land, in field units. */
let target: { x: number; y: number } | null = null;

function aimPower(): void {
  if (!isPlaying || isPaused) return;
  if (isAiming) return stopAiming();
  const refusal = match.sim.whyNotPower(me);
  if (refusal) return hud.toast(REFUSALS[refusal]);
  drop();
  selected = 0;
  isAiming = true;
  if (mouse.isInside) targetAt(mouse.x, mouse.y);
  else hud.toast(`${myHero().power.name}: ${matchMedia("(pointer: coarse)").matches ? "tap a spot, then tap it again" : "click a spot"}`, 3);
}

function stopAiming(): void {
  isAiming = false;
  target = null;
}

function targetAt(px: number, py: number): void {
  const at = groundUnder(px, py);
  target = { x: Math.round(at.x), y: Math.round(at.y) };
}

function usePower(): void {
  if (!target) return;
  const refusal = match.sim.whyNotPower(me, target);
  // Beside the map means "never mind".
  if (refusal === "outside") return stopAiming();
  if (refusal) return hud.toast(refusal === "occupied" ? `The ${myHero().name} can't land there` : REFUSALS[refusal]);
  send({ type: "power", player: me, ...target });
  usedAt = performance.now();
  stopAiming();
}

/** What the circle would catch right now. */
function caughtBy({ x, y }: { x: number; y: number }): string {
  const { sim } = match;
  const { id } = sim.heroes[me]!;
  const { reach } = HEROES[id].power;
  const count = (spots: { x: number; y: number }[]) => spots.filter((s) => (s.x - x) ** 2 + (s.y - y) ** 2 <= reach * reach).length;
  const [n, what] = id === "captain"
    ? [count(sim.towers.filter((t) => t.kind !== "wall").map((t) => ({ x: towerCenter(t.x), y: towerCenter(t.y) }))), "tower"]
    : [count(sim.enemies.filter((e) => id !== "warden" || !ENEMIES[e.kind].flies)), id === "warden" ? "enemy on the ground" : "enemy"];
  if (what === "tower") return `${n} tower${n === 1 ? "" : "s"}`;
  return n === 1 ? `1 ${what}` : `${n} ${what.replace("enemy", "enemies")}`;
}

/** Q, E and R at the level where a tower offers more than one way to go. */
function choosePath(index: number): void {
  const tower = match.sim.towers.find((t) => t.id === selected);
  if (tower?.kind === "wall") return raise(TOWER_KINDS[index]!);
  if (tower && hasChoice(tower)) upgrade(TOWERS[tower.kind].paths[index]?.id);
}

function sell(): void {
  if (!selected || isPaused || match.sim.whyNotSell(me, selected)) return;
  send({ type: "sell", player: me, id: selected });
  selected = 0;
}

function place(at: Spot, isQuiet: boolean): void {
  if (!picked) return;
  const refusal = match.sim.whyNotBuild(me, picked, at.x, at.y);
  if (pending.some((p) => Math.abs(p.x - at.x) < 2 && Math.abs(p.y - at.y) < 2)) return;
  if (!refusal) send({ type: "build", player: me, kind: picked, x: at.x, y: at.y });
  else if (!isQuiet || refusal === "gold") hud.toast(REFUSALS[refusal]);
}

function toggleSpeed(): void {
  const next = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length]!;
  if (session) session.tell({ t: "speed", speed: next } satisfies ToRelay);
  else speed = next;
}

function togglePause(): void {
  if (!isPlaying || match.sim.isOver) return;
  if (session) return session.tell({ t: "pause", paused: !isPaused });
  isPaused = !isPaused;
  wallStart = null;
  hud.showPaused(isPaused ? "" : null);
}

// ── Camera ───────────────────────────────────────────────────────────────────

let fitted: CameraView;
let view: CameraView;
let zoom = 1; // 1 = the whole field, smaller = closer

function resize(): void {
  stage.resize();
  const width = Math.max(1, window.innerWidth);
  const height = Math.max(1, window.innerHeight);
  const top = hudRoot.querySelector(".top")!.getBoundingClientRect().bottom + 22;
  const bottom = height - hudRoot.querySelector(".bottom")!.getBoundingClientRect().top + 6;
  const before = view as CameraView | undefined;
  fitted = fitField(match.sim.field, width, height, top, bottom);
  view = { ...fitted, distance: fitted.distance * zoom };
  if (before && zoom < 1) {
    view.x = before.x;
    view.z = before.z;
    slide(0, 0); // back inside the field if needed
  }
}

function zoomBy(factor: number): void {
  zoom = Math.max(0.35, Math.min(1, zoom * factor));
  view.distance = fitted.distance * zoom;
  slide(0, 0);
}

/** Moves the camera by meters to the right and up the screen. */
function slide(right: number, up: number): void {
  const x = view.x + right * Math.cos(view.yaw) + up * Math.sin(view.yaw);
  const z = view.z - right * Math.sin(view.yaw) + up * Math.cos(view.yaw);
  const { width, length } = match.sim.field;
  const roomX = (width / 2) * (1 - zoom);
  const roomZ = (length / 2) * (1 - zoom);
  view.x = Math.max(fitted.x - roomX, Math.min(fitted.x + roomX, x));
  view.z = Math.max(fitted.z - roomZ, Math.min(fitted.z + roomZ, z));
}

// ── Mouse and touch ──────────────────────────────────────────────────────────

/** Field position under a pixel, in field units. */
function fieldAt(px: number, py: number, height = 0): { x: number; y: number } {
  const ground = toGround(view, px, py, height);
  const { width, length } = match.sim.field;
  return { x: (ground.x + width / 2) * CELL, y: (length / 2 - ground.z) * CELL };
}

/** The same, but in the river it finds the riverbed, which lies lower. */
function groundUnder(px: number, py: number): { x: number; y: number } {
  const bed = toGround(view, px, py, WATER);
  return fieldAt(px, py, stage.heightAt(bed.x, bed.z) === WATER ? WATER : 0);
}

function aimAt(px: number, py: number): void {
  const at = fieldAt(px, py);
  spot = snap(match.sim.field, at.x, at.y);
  // Over your own wall, a real tower takes exactly its place.
  const wall = picked && match.sim.towerAt(Math.floor(at.x / CELL), Math.floor(at.y / CELL));
  if (wall && match.sim.wallFor(me, picked!, wall.x, wall.y)) spot = { x: wall.x, y: wall.y };
}

function selectAt(px: number, py: number, isTouch = false): void {
  const tower = towerUnder(match.sim, view, px, py);
  if (tower) selected = tower.id;
  else if (isOnHero(stage.heroSpot(me), view, px, py)) {
    if (selected !== HERO_ID) pickHero(); // a double click must not send them anywhere
  } else if (selected === HERO_ID) moveHero(px, py, isTouch);
  else selected = 0;
}

/** A row of real towers takes the places of your own walls in its way, even if it doesn't line up with them. */
function ontoWalls(at: Spot): Spot[] {
  const { sim } = match;
  const under = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([dx, dy]) => sim.towerAt(at.x + dx!, at.y + dy!));
  const walls = under.filter((t) => t && picked && sim.wallFor(me, picked, t.x, t.y)).map((t) => ({ x: t!.x, y: t!.y }));
  return walls.length ? walls : [at];
}

function continueWall(): void {
  if (!wallStart || !spot) return;
  const direction = wallDirection ?? directionOf(wallStart, spot);
  const wall = wallBetween(wallStart, spot, direction);
  if (wall.length > 1) wallDirection = direction;
  for (const at of wall.flatMap(ontoWalls)) {
    const key = `${at.x},${at.y}`;
    if (wallDone.has(key)) continue;
    wallDone.add(key);
    place(at, wallDone.size > 1);
  }
}

const fingers = new Map<number, { x: number; y: number }>();
let travelled = 0;
let wasPinch = false;

canvas.addEventListener("pointerdown", (event) => {
  if (!isPlaying || isPaused || match.sim.isOver) return;
  try {
    canvas.setPointerCapture(event.pointerId);
  } catch { /* a pointer that is already gone */ }
  if (event.pointerType !== "touch") {
    mouse = { x: event.clientX, y: event.clientY, isInside: true };
    if (event.button === 2) {
      // As in other strategy games, a right click sends whoever is selected.
      if (isAiming) return stopAiming();
      if (selected === HERO_ID) return moveHero(event.clientX, event.clientY, false);
      drop();
      selected = 0;
    } else if (event.button === 0) {
      if (isAiming) {
        targetAt(event.clientX, event.clientY);
        return usePower();
      }
      if (!picked) return hasJustUsed() ? undefined : selectAt(event.clientX, event.clientY);
      aimAt(event.clientX, event.clientY);
      if (!spot) return;
      wallStart = spot;
      wallDirection = null;
      wallDone = new Set();
      continueWall();
    }
    return;
  }
  mouse.isInside = false;
  if (fingers.size === 0) {
    travelled = 0;
    wasPinch = false;
  }
  fingers.set(event.pointerId, { x: event.clientX, y: event.clientY });
  if (fingers.size > 1) wasPinch = true;
});

canvas.addEventListener("pointermove", (event) => {
  if (event.pointerType !== "touch") {
    mouse = { x: event.clientX, y: event.clientY, isInside: true };
    // Browsers report a second button as a move, not as a new press.
    if (wallStart && event.buttons & 2) drop();
    if (picked) aimAt(event.clientX, event.clientY);
    if (isAiming) targetAt(event.clientX, event.clientY);
    continueWall();
    return;
  }
  const finger = fingers.get(event.pointerId);
  if (!finger) return;
  const dx = event.clientX - finger.x;
  const dy = event.clientY - finger.y;
  if (fingers.size === 2) {
    const other = [...fingers].find(([id]) => id !== event.pointerId)![1];
    const before = Math.hypot(finger.x - other.x, finger.y - other.y);
    const after = Math.hypot(event.clientX - other.x, event.clientY - other.y);
    if (after > 1) zoomBy(before / after);
  }
  finger.x = event.clientX;
  finger.y = event.clientY;
  travelled += Math.abs(dx) + Math.abs(dy);
  if (travelled > 12) {
    const metersPerPixel = (view.distance * 0.62) / view.height;
    slide((-dx * metersPerPixel) / fingers.size, (dy * metersPerPixel) / fingers.size);
  }
});

const release = (event: PointerEvent) => {
  wallStart = null;
  if (event.pointerType !== "touch" || !fingers.delete(event.pointerId)) return;
  if (event.type !== "pointerup" || travelled > 12 || wasPinch || isPaused) return;
  if (isAiming) {
    const shown = target;
    targetAt(event.clientX, event.clientY);
    // As with towers: the first tap shows it, a second one close by means yes.
    if (shown && Math.hypot(shown.x - target!.x, shown.y - target!.y) < 1.6 * CELL) {
      target = shown;
      usePower();
    }
    return;
  }
  if (!picked) return hasJustUsed() ? undefined : selectAt(event.clientX, event.clientY, true);
  // First tap shows it, a second tap on the same place builds it.
  const before = spot;
  aimAt(event.clientX, event.clientY);
  if (before && spot && Math.abs(before.x - spot.x) <= 1 && Math.abs(before.y - spot.y) <= 1) {
    place(before, false);
    spot = null;
  }
};
canvas.addEventListener("pointerup", release);
canvas.addEventListener("pointercancel", release);
canvas.addEventListener("pointerleave", (event) => {
  if (event.pointerType === "touch") return;
  mouse.isInside = false;
  if (!wallStart) spot = null;
});
window.addEventListener("contextmenu", (event) => event.preventDefault());
canvas.addEventListener("wheel", (event) => {
  event.preventDefault();
  zoomBy(Math.exp(Math.sign(event.deltaY) * Math.min(60, Math.abs(event.deltaY)) * 0.002));
}, { passive: false });

// ── Keyboard ─────────────────────────────────────────────────────────────────

const held = new Set<string>();
window.addEventListener("keydown", (event) => {
  if (event.target instanceof HTMLInputElement) return;
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  if (!isPlaying || match.sim.isOver) return; // the menus use their own buttons
  if (event.code === "Space" || event.code.startsWith("Arrow")) event.preventDefault();
  held.add(event.code);
  if (event.repeat) return;
  const digit = /^(?:Digit|Numpad)([1-4])$/.exec(event.code);
  if (isOfferOpen()) {
    // Meant for the towers, or for pausing: the panel has only just appeared.
    if (hud.isOfferNew && (digit || event.code === "Escape")) return;
    const id = digit && match.sim.offers[me]![Number(digit[1]) - 1];
    if (id) return chooseRelic(id);
    if (event.code === "Escape") return openOffer(false);
    if (digit || (!session && event.code === "Space")) return; // it waits for your choice
  }
  if (digit) return pick(TOWER_KINDS[Number(digit[1]) - 1]!);
  switch (event.code) {
    case "Space": return call();
    case "KeyU": return upgrade();
    case "KeyT": return train();
    case "KeyC": return aimPower();
    case "KeyH": return sendHelp();
    case "KeyQ": case "KeyE": case "KeyR": return choosePath(PATH_KEYS.indexOf(event.code.slice(3)));
    case "KeyX": case "Delete": return sell();
    case "KeyF": return toggleSpeed();
    case "KeyP": return togglePause();
    case "Escape":
      if (isPaused) togglePause();
      else if (picked || isAiming) drop();
      else if (selected) selected = 0;
      else togglePause();
  }
});
window.addEventListener("keyup", (event) => held.delete(event.code));
window.addEventListener("blur", () => {
  held.clear();
  wallStart = null;
});
document.addEventListener("visibilitychange", () => {
  if (document.hidden && !session && isPlaying && !isPaused && !match.sim.isBetweenWaves) togglePause();
});

function moveCamera(seconds: number): void {
  const any = (...codes: string[]) => (codes.some((c) => held.has(c)) ? 1 : 0);
  let right = any("KeyD", "ArrowRight") - any("KeyA", "ArrowLeft");
  let up = any("KeyW", "ArrowUp") - any("KeyS", "ArrowDown");
  // Pushing against the edge of the screen only matters when zoomed in.
  if (mouse.isInside && zoom < 0.98 && !wallStart) {
    const edge = 14;
    if (mouse.x < edge) right -= 1;
    if (mouse.x > window.innerWidth - edge) right += 1;
    if (mouse.y < edge) up += 1;
    if (mouse.y > window.innerHeight - edge) up -= 1;
  }
  if (right || up) slide(right * seconds * 18, up * seconds * 18);
}

// ── The loop ─────────────────────────────────────────────────────────────────

const loop = new FixedTickLoop({
  tickRate: TICKS_PER_SECOND,
  maxTicksPerFrame: 8,
  onTick: () => {
    match.step();
    afterTick();
  },
});

function afterTick(): void {
  const { events, field } = match.sim;
  stage.notice(events);
  for (const event of events) {
    if (event.type === "kill") {
      const at = toScreen(view, worldX(field, event.x), 1, worldZ(field, event.y));
      if (event.lane === me) hud.float(`+${event.gold}`, at.x, at.y);
    } else if (event.type === "reaction") {
      showReaction(event.id, event.x, event.y);
    } else if (event.type === "offer") {
      offerMode = "auto";
      if (!match.sim.isBetweenWaves) hud.toast("A relic is waiting for you", 3);
    } else if (event.type === "relic") {
      const { name, about } = RELICS[event.id];
      hud.toast(event.player === me ? `${name}: ${about}` : `${session?.seats[event.player]?.name ?? "Your friend"} chose the ${name}`, event.player === me ? 4 : 3);
    } else if (event.type === "raid") {
      hud.toast("Saboteurs are among them! Watch your towers", 3);
    } else if (event.type === "sabotage") {
      const tower = match.sim.towers.find((t) => t.id === event.tower);
      if (tower) hud.toast(`A saboteur silenced ${event.owner === me ? "your" : "your friend's"} ${TOWERS[tower.kind].name}! Click the sign to send your hero`, 3);
    } else if (event.type === "freed") {
      if (event.isThrown) {
        const at = toScreen(view, worldX(field, event.x), 2, worldZ(field, event.y));
        hud.float("Thrown off!", at.x, at.y, "reaction freed");
      }
    } else if (event.type === "lesson") {
      const { name, about } = GEAR[event.craft];
      news.unshift({ seconds: 7, text: event.instead
        ? `The Warlord looked again and changed his mind. In wave ${LESSON.strikes} his army comes in ${name}, not ${GEAR[event.instead].name}. ${about}`
        : `The Warlord has watched you. In wave ${LESSON.strikes} his army comes in ${name}. ${about}. He will look once more, and nobody knows when` });
    } else if (event.type === "escape") {
      if (event.lane === me) hud.toast("The Treasure hound got away with its gold");
    } else if (event.type === "waveStart") {
      const sky = match.sim.weather;
      hud.toast(`${event.wave === LESSON.from ? "The Warlord's scouts are watching you. " : hasBoss(event.wave) ? (event.wave === LESSON.strikes ? "The Warlord is back! " : "A Warlord is coming! ") : ""}Wave ${event.wave}${event.bonus ? ` · +${event.bonus} gold for calling early` : ""}${sky === "clear" ? "" : ` · ${WEATHERS[sky].name}: ${WEATHERS[sky].about}`}`, sky === "clear" ? undefined : 4);
    } else if (event.type === "waveClear") {
      const interest = event.interest[me]!;
      hud.toast(`Wave ${event.wave} cleared · +${event.bonus} gold${interest ? `, +${interest} interest` : ""}${hasBoss(event.wave + 1) ? ". The rain brings a Warlord" : hasFlyers(event.wave + 1) ? ". The snow brings flyers" : ""}`, hasBoss(event.wave + 1) || hasFlyers(event.wave + 1) ? 4 : undefined);
    } else if (event.type === "fall") {
      if (event.player === me) hud.toast(event.isLastStand ? `The ${myHero().name} falls, and the crystal answers` : `The ${myHero().name} is down`);
    } else if (event.type === "rise") {
      if (event.player === me) hud.toast(`The ${myHero().name} stands again`);
    } else if (event.type === "power" && event.player !== me) {
      hud.toast(`${session?.seats[event.player]?.name ?? "Your friend"}: ${HEROES[event.hero].power.name}`);
    } else if (event.type === "gift" && session) {
      const { seats } = session;
      hud.toast(event.to === me ? `${seats[event.from]?.name ?? "Your friend"} gave you ${event.amount} gold` : `You gave ${event.amount} gold`);
    }
  }
}

/** Names a reaction where it happens, now and then. */
const namedAt: Partial<Record<ReactionId, number>> = {};
let lastName = { at: -Infinity, x: 0, y: 0 };
function showReaction(id: ReactionId, x: number, y: number): void {
  const now = performance.now();
  if (now - (namedAt[id] ?? -Infinity) < 4000) return;
  namedAt[id] = now;
  const at = toScreen(view, worldX(match.sim.field, x), 2, worldZ(match.sim.field, y));
  // Two at the same moment stand above each other.
  if (now - lastName.at < 400 && Math.abs(at.x - lastName.x) < 120 && Math.abs(at.y - lastName.y) < 18) at.y = lastName.y - 20;
  lastName = { at: now, x: at.x, y: at.y };
  hud.float(REACTIONS[id].name, at.x, at.y, `reaction ${id}`);
  explain(id);
}

/** What must not get lost: it waits until no other message shows, and counts only once it could be read. */
interface News {
  text: string;
  seconds: number;
  isRead?(): void;
}
const news: News[] = [];
let newsSince: number | null = null;
function tellNews(): void {
  const next = news[0];
  if (!next) return;
  const now = performance.now();
  if (hud.message === next.text) {
    // Long messages need longer. Whoever is interrupted before that is told again.
    if (newsSince === null || now - newsSince < next.seconds * 700) return;
    next.isRead?.();
    news.shift();
    newsSince = null;
  } else if (hud.message === null && !isOfferOpen()) {
    hud.toast(next.text, next.seconds);
    newsSince = now;
  }
}

/** The first time ever, a message also says what a reaction does. */
const knownReactions = new Set(memory.read("reactions").split(","));
function explain(id: ReactionId): void {
  const text = `${REACTIONS[id].name}! ${REACTIONS[id].about}`;
  if (knownReactions.has(id) || news.some((item) => item.text === text)) return;
  news.push({ text, seconds: 5, isRead: () => {
    knownReactions.add(id);
    memory.write("reactions", [...knownReactions].filter(Boolean).join());
  } });
}

/** Working out a new route takes a moment, so only do it when something changed. */
let ghostKey = "";
let ghost: Ghost | null = null;
let hintText: string | null = null;
function updateGhost(): void {
  const { sim } = match;
  const { field } = sim;
  if (isAiming && target && !isPaused && !sim.isOver) {
    ghost = null;
    ghostKey = "";
    const refusal = sim.whyNotPower(me, target);
    const at = toScreen(view, worldX(field, target.x), 0, worldZ(field, target.y));
    hud.hint(refusal === "occupied" ? "Can't land here" : refusal === "outside" ? null : refusal ? REFUSALS[refusal] : caughtBy(target), !!refusal, at.x, at.y + (24 * 30) / view.distance + 12);
    return;
  }
  if (!picked || !spot || isPaused || sim.isOver) {
    ghost = null;
    ghostKey = "";
    hud.hint(null);
    return;
  }
  const refusal = sim.whyNotBuild(me, picked, spot.x, spot.y);
  const key = [picked, spot.x, spot.y, refusal, sim.towers.length, sim.routeLength(me)].join();
  if (key !== ghostKey) {
    ghostKey = key;
    let newRoute: Place[] | null = null;
    let lane = me;
    hintText = refusal ? REFUSALS[refusal] : null;
    if (field.isFixed && !refusal) {
      hintText = `Covers ${stepsInReach(picked, spot)} steps of road`;
    } else if (sim.wallFor(me, picked, spot.x, spot.y)) {
      hintText = refusal ? hintText : `In place of the wall · ${sim.priceOf(me, picked, spot.x, spot.y)} gold`;
    } else if (!refusal || refusal === "gold") {
      const distance = sim.distancesWith(spot.x, spot.y);
      const longer = field.gates.map((gate, i) => Math.round(distance[gate[0]!]! / 10) - sim.routeLength(i));
      // In the shared part, a tower can lengthen a friend's path and not yours.
      lane = longer[me]! > 0 ? me : longer.findIndex((steps) => steps > 0);
      if (lane >= 0) {
        newRoute = traceRoute(field, sim.blockedWith(spot.x, spot.y), distance, lane).map((cell) => centerOf(field, cell));
        if (!refusal) hintText = `Path +${longer[lane]}`;
      }
    }
    ghost = { kind: picked, x: spot.x, y: spot.y, isAllowed: !refusal, lane, newRoute };
  }
  const below = toScreen(view, worldX(field, (spot.x + 1) * CELL), 0, worldZ(field, (spot.y + 1) * CELL));
  hud.hint(hintText, !!refusal, below.x, below.y + (24 * 30) / view.distance + 12);
}

/** How much of all roads a tower here would reach. */
function stepsInReach(kind: TowerKind, at: Spot): number {
  const { sim } = match;
  const seen = new Set<string>();
  sim.field.gates.forEach((_, i) => {
    for (const { x, y } of sim.routeSpots(i)) {
      const dx = x - towerCenter(at.x);
      const dy = y - towerCenter(at.y);
      if (dx * dx + dy * dy <= sim.statsNow(kind, 1, null).range ** 2) seen.add(`${x},${y}`);
    }
  });
  return seen.size;
}

function updateHud(): void {
  const { sim } = match;
  hud.showRelics(sim, me, isOfferOpen(), isOfferWaiting());
  const friend = session && sim.players > 1 ? 1 - me : -1;
  hud.showAlerts(isPlaying && !sim.isOver ? sim.climbers.flatMap((climber) => {
    const tower = sim.towers.find((t) => t.id === climber.tower);
    if (!tower || !sim.saboteurOn(tower.id)) return [];
    const at = toScreen(view, worldX(sim.field, towerCenter(tower.x)), 2.6, worldZ(sim.field, towerCenter(tower.y)));
    return [{ id: tower.id, x: at.x, y: at.y, seconds: Math.ceil((SABOTAGE.climb + climber.stays - climber.ticks) / TICKS_PER_SECOND) }];
  }) : []);
  hud.update(sim, me, picked, sim.towers.find((t) => t.id === selected), selected === HERO_ID, isAiming, speed, friend < 0 ? null : {
    name: session!.seats[friend]?.name ?? "Friend", gold: sim.gold[friend]!, isHere: !sim.away[friend], isReady: sim.ready[friend]!,
  });
}

let last = performance.now();
let alpha = 0;
function frame(now: number): void {
  const seconds = Math.min(0.25, Math.max(0, (now - last) / 1000));
  last = now;
  // Online the relay decides about time, so keep up with it even while paused.
  if (session) alpha = session.advance(seconds, afterTick);
  // Alone, time waits while you choose a relic.
  else if (isPlaying && !isPaused && !isOfferOpen()) alpha = loop.advance(seconds * speed);
  const { sim } = match;
  if (selected > 0 && !sim.towers.some((t) => t.id === selected)) selected = 0;
  if (pending.length) pending = pending.filter((p) => now < p.until && sim.towerAt(p.x, p.y)?.kind !== p.kind);
  if (isPlaying && !isPaused) moveCamera(seconds);
  if (isAiming && (sim.isOver || (sim.whyNotPower(me) !== null))) stopAiming(); // the wave ended, or the hero fell
  updateGhost();
  tellNews();
  updateHud();
  hud.setSky(stage.air.fog, stage.air.sun, stage.air.wind);
  stage.draw(sim, view, sim.isOver ? 1 : alpha, isPaused ? 0 : seconds, ghost, selected, pending, me,
    isAiming && target && !isPaused ? { ...target, reach: myHero().power.reach / CELL, isAllowed: sim.whyNotPower(me, target) === null } : null);
  if (sim.isOver && !endShown && isPlaying && !session?.isCatchingUp) {
    endShown = true;
    selected = 0;
    drop();
    hud.showEnd(sim, me, session !== null);
  }
}

const wanted = memory.read("map");
const wantedHero = memory.read("hero");
if (isHeroId(wantedHero)) heroChoice = wantedHero;
hud.markHero(heroChoice);
updateHud();
resize();
chooseMap(isMapId(wanted) ? wanted : "switchback");
hud.markEasy((isEasy = memory.read("easy") === "yes"));
hud.markWeather((hasWeather = memory.read("weather") === "yes"));
const wantedLight = memory.read("light");
chooseLight(isMoodId(wantedLight) ? wantedLight : "any");
const roomInLink = (): string | null => {
  const code = /^#room=(.+)$/.exec(location.hash)?.[1] ?? "";
  return relay && isCode(code) ? code : null;
};
room = roomInLink();
// An invitation pasted into a tab that already has the game open.
window.addEventListener("hashchange", () => {
  const code = roomInLink();
  if (!code || code === room) return;
  leave();
  room = code;
  hud.askName(room, memory.read("name"));
});
// A hidden tab draws nothing, but the match goes on: keep up, so a friend never has to wait for us.
setInterval(() => {
  if (document.hidden) session?.advance(1, () => {});
}, 1000);
if (room) {
  hud.askName(room, memory.read("name"));
} else {
  hud.askName(null, memory.read("name")); // fills in the name for later
  hud.show("splash"); // only when the page opens; an invitation goes straight to the name
}
window.addEventListener("resize", resize);
stage.engine.runRenderLoop(() => frame(performance.now()));

/** For the browser tests in scripts/. */
Object.assign(window, {
  game: {
    get sim() { return match.sim; },
    get match() { return match; },
    stage,
    screenOf: (x: number, y: number) => toScreen(view, worldX(match.sim.field, x * CELL), 0, worldZ(match.sim.field, y * CELL)),
    get speed() { return speed; },
    set speed(value: number) { speed = value; },
    get session() { return session; },
    get me() { return me; },
    get zoom() { return zoom; },
    get isPaused() { return isPaused; },
  },
});
