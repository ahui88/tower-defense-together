// HUD: the numbers, buttons and messages on top of the game.

import "./style.css";
import "./scroll/scroll.css";
import splashLogo from "./splash-logo.webp";
import { MAPS, MAP_IDS, ROAD, ROCK, fieldFor, type MapId } from "../config/maps";
import { BURN_BEAT, ENEMIES, GEAR, LESSON, SABOTAGE, WEATHERS, HERO, HEROES, HERO_IDS, REACTIONS, REACTION_IDS, RELICS, RELIC_IDS, RULES, TICKS_PER_SECOND, TOWERS, TOWER_KINDS, WAVES, costOf, hasBoss, hasFlyers, maxLevel, nextWith, pathOf, type EnemyKind, type HeroId, type HeroLevel, type PathId, type ReactionData, type RelicId, type TowerKind, type TowerPath } from "../config/gameData";
import { MOODS, MOOD_IDS, type MoodId } from "../view/moods";
import { COIN, choiceIcon, factIcon, type FactIcon } from "./towerIcons";
import { weatherIcon } from "./weatherIcons";
import { relicIcon } from "./relicIcons";
import { showCode, type RefusalReason, type Seat } from "../net/protocol";
import { hasChoice, type Refusal, type Sim, type Tower } from "../sim/sim";

export interface HudActions {
  pick(kind: TowerKind): void;
  call(): void;
  /** @param path the choice at the last level, where there is one */
  upgrade(path?: PathId): void;
  /** Makes your hero stronger. */
  train(): void;
  selectHero(): void;
  /** Starts or stops picking a spot for your hero's power. */
  aimPower(): void;
  chooseRelic(id: RelicId): void;
  /** Opens the choice again, or puts it off. */
  openOffer(isOpen: boolean): void;
  /** Turns the selected wall into a real tower. */
  raise(kind: TowerKind): void;
  sell(): void;
  deselect(): void;
  toggleSpeed(): void;
  togglePause(): void;
  chooseMap(map: MapId): void;
  chooseLight(light: MoodId | "any"): void;
  chooseEasy(isEasy: boolean): void;
  chooseHero(hero: HeroId): void;
  chooseWeather(isOn: boolean): void;
  /** Sends your hero to throw a saboteur off this tower. */
  sendHelp(tower: number): void;
  playAlone(): void;
  /** Opens a new room, or joins the one in the link. */
  meet(name: string, code: string): void;
  startTogether(): void;
  give(): void;
  playAgain(): void;
  leave(): void;
}

/** What the top bar shows about the friend you play with. */
export interface Partner {
  name: string;
  gold: number;
  isHere: boolean;
  isReady: boolean;
}

export const GIFT = 25;
/** For the choices a tower offers, in their order. */
export const PATH_KEYS = ["Q", "E", "R"];

export const REFUSED: Record<RefusalReason, string> = {
  full: "This room is full.",
  version: "You two have different versions of the game. Reload the page on both computers and try again.",
  started: "This match has already started without you.",
  replaced: "You opened this match in another window, so this one stopped.",
  busy: "The connection was closed because it sent too much. Try again.",
};

export const REFUSALS: Record<Refusal, string> = {
  outside: "Can't build here",
  road: "Keep the road clear",
  theirLane: "That's your friend's lane",
  occupied: "There's a tower here",
  enemy: "An enemy is in the way",
  sealed: "This would close the path",
  trapped: "This would trap an enemy",
  gold: "Not enough gold",
  over: "The match is over",
  missing: "That's gone",
  notYours: "That's not your tower",
  maxLevel: "Fully upgraded",
  noWalls: "Walls only help on the open field",
  choose: "Choose one of the upgrades",
  chosen: "Already chosen",
  tooEarly: "Not yet",
  spawning: "This wave is still arriving",
  lastWave: "This is the last wave",
  voted: "Waiting for your friend",
  down: "Your hero is down",
  recharging: "The power isn't ready yet",
  noWave: "Save it for the wave",
};

// The pieces of the scroll that opens when you pick a tower, a wall or your hero.
const fact = (icon: FactIcon, title: string, value: string | number) => `<div>${factIcon(icon)}<dt>${title}</dt><dd>${value}</dd></div>`;
const price = (gold: number, sign = "") => `<span class="cost">${COIN}${sign}${gold}</span>`;
const choiceCard = (does: string, id: TowerKind | PathId, name: string, key: string, about: string, gold: number) => `
      <button class="choice" data-tint="${id}" ${does}>
        ${choiceIcon(id)}<b>${name} <kbd class="mouse-only">${key}</kbd></b><small>${about}</small>${price(gold)}</button>`;

export class Hud {
  private readonly root: HTMLElement;
  private toastUntil = 0;
  private held: string | null = null;
  private floats: { el: HTMLElement; until: number }[] = [];
  private shownTower = "";
  /** The tower and level in the panel, and when that level appeared. */
  private shownLevel = "";
  private levelSince = 0;
  private justChose = false;
  private shownOffer = "";
  private offerSince = 0;
  private shownRelics = "";

  constructor(root: HTMLElement, actions: HudActions, canMeet: boolean) {
    this.root = root;
    root.innerHTML = `
      <div class="top">
        <div class="stats panel">
          <span class="lives" title="Lives">♥ <b></b> <small>lives</small></span>
          <span class="gold" title="Gold">● <b></b> <small>gold</small></span>
          <span class="route" title="Steps from the gate to the core">↝ <b></b> <small>steps</small></span>
        </div>
        <button class="hero panel" title="Your hero. Click, then click the ground to send them there. Right click to deselect"><span><b></b> <small></small></span><i><i></i></i></button>
        <div class="partner panel" hidden>
          <span class="who"></span><span class="gold">● <b></b></span>
          <button class="give" title="Give gold">Give ${GIFT}</button>
        </div>
        <div class="wave panel"><b></b><small class="next"></small><small class="soon"></small><button class="forecast" hidden></button></div>
        <div class="tools panel">
          <button class="speed" title="Speed (F)">1×</button>
          <button class="pause" title="Pause (P)" aria-label="Pause">❚❚</button>
        </div>
      </div>
      <div class="toast panel" role="status" style="opacity:0"></div>
      <div class="tower panel" hidden></div>
      <div class="hint" hidden></div>
      <div class="alerts"></div>
      <div class="sky"></div>
      <div class="offer panel" role="dialog" aria-label="Choose a relic" hidden></div>
      <div class="side"><div class="relics" aria-label="Your relics"></div><button class="relic-call panel" hidden>Choose a relic</button></div>
      <button class="power panel"><i></i><b></b><small></small><kbd class="mouse-only">C</kbd></button>
      <div class="bottom">
        ${TOWER_KINDS.map((kind, i) => `
          <button class="card panel" data-kind="${kind}">
            <span class="row"><span><kbd>${i + 1}</kbd> ${TOWERS[kind].name}</span><span class="cost">${costOf(kind)}</span></span>
            <small class="job">${TOWERS[kind].job}</small>
          </button>`).join("")}
        <button class="call panel"><span></span><small></small></button>
      </div>
      <button class="cover splash" hidden>
        <img src="${splashLogo}" width="1500" height="739" alt="Tower Defense Together" />
        <span class="mouse-only">Press any key or click to start</span><span class="touch-only">Tap to start</span>
      </button>
      <div class="cover start"><div class="panel">
        <h1>Tower Defense Together</h1>
        <p>Enemies walk from the gate to your core. Stop them with towers.</p>
        <div class="maps">${MAP_IDS.map((map) => `
          <button class="map" data-map="${map}"><img alt="" src="${drawMap(map)}" /><b>${MAPS[map].name}</b><small>${MAPS[map].about}</small></button>`).join("")}
        </div>
        <fieldset class="light heroes"><legend>Your hero</legend>
          ${HERO_IDS.map((id) => `<button data-hero="${id}">${HEROES[id].name}</button>`).join("")}
          <p class="hero-about"></p>
        </fieldset>
        <fieldset class="light"><legend>Light</legend>
          ${(["any", ...MOOD_IDS] as const).map((id) => `<button data-light="${id}">${id === "any" ? "Surprise me" : MOODS[id].name}</button>`).join("")}
        </fieldset>
        <div class="pair">${weatherChoice}
        <fieldset class="light level"><legend>Your enemies</legend>
          <button data-easy="no">Normal</button><button data-easy="yes" title="${100 - RULES.easyHealth}% less health">Easy</button>
        </fieldset></div>
        ${weatherAbout}
        <div class="row">
          <button class="play alone">Play alone</button>
          ${canMeet ? `<button class="play second friends">Play with a friend</button>` : ""}
        </div>
        <details><summary>How to play</summary>
          <ul>
            <li>New here? Choose Easy: your enemies have ${100 - RULES.easyHealth}% less health. With a friend, each of you chooses for your own gate.</li>
            <li>Choose a hero to fit your plan. Each has a power: press its button during a wave, then pick the spot. It takes ${HERO.recharge / TICKS_PER_SECOND} seconds to come back, so wait for a good moment.</li>
            <li>If your friend leaves, no new waves come through their gate until they're back.</li>
            <li>A Mage picks its element at level 2. Fire wears down tough enemies, ice stops them, and lightning jumps through crowds.</li>
            <li>Cannon and an ice Mage work well together: slowed enemies bunch up.</li>
            <li>Towers react to each other, and to your friend's. In the middle you can build side by side:
              <ul>${REACTION_IDS.map((id) => `<li><b>${REACTIONS[id].name}.</b> ${REACTIONS[id].about}.</li>`).join("")}</ul></li>
            <li>After waves ${RULES.relicWaves.join(", ").replace(/, (?=\d+$)/, " and ")} you choose one of three relics. Each lasts the whole match, and no two matches offer the same. There are ${RELIC_IDS.length}.</li>
            <li>The golden Treasure hound is worth ${ENEMIES.treasure.gold} gold. It runs fast, but takes no lives if it gets away.</li>
            <li>A Bolt gets one more archer per level. At level 4 you choose: arrows that go through everyone in line, or a volley at five enemies.</li>
            <li>On the open field, build a long maze from cheap walls. Then turn walls into towers: click one, or drag a tower along them. You can never close the way.</li>
            <li>When it snows, flyers are next. They go straight over any maze, and Cannons can't hit them. Where they fly in a curve, a faint line shows the way.</li>
            <li>A tower loses worth with every level. Level 1 sells for ${RULES.resale[0]}% of the gold you put in, then ${RULES.resale.slice(1).join("%, ").replace(/, (?=\d+$)/, " and ")}%. During a wave you get half of that.</li>
            <li>Your hero guards a spot. Select them, then pick a place on the map to send them there. They start at your crystal, and that's where they stand up again after a fall.</li>
            <li>Train your hero with gold. Everyone who gets past your hero and your towers costs lives.</li>
            <li>From wave ${SABOTAGE.from} on, saboteurs can hide in any wave. They leave the road, climb a tower near it and keep it from shooting for ${SABOTAGE.least / TICKS_PER_SECOND} to ${SABOTAGE.most / TICKS_PER_SECOND} seconds. Nobody knows when they come or how many, and your most valuable towers are in the most danger. Your hero throws them off and comes back: click the sign over the tower. A hero who sees one in reach goes for it first: a bow or a staff from afar, the others on foot.</li>
            <li>The Warlord's scouts watch how you fight in waves ${LESSON.from} to ${LESSON.until}. In wave ${LESSON.strikes} he comes back with an army that is ready for whatever hurt it most, so don't rely on one kind of tower. Or fool him, but not for too short a time: in one secret wave from ${LESSON.again[0]} to ${LESSON.again.at(-1)} he looks again, and can change his mind.</li>
            <li>With weather on, the signs under the wave show what's coming. Click them to read what it does.</li>
            <li>When it starts to rain, or a storm grows heavier, a Warlord is next. It can't be frozen or stunned, and its roar makes the others run.</li>
            <li>After each wave you earn ${RULES.interest}% interest on the gold you kept, ${RULES.interestMost} at most. Calling a wave early earns extra gold too.</li>
          </ul>
          <p class="keys mouse-only"><kbd>1</kbd> <kbd>2</kbd> <kbd>3</kbd> <kbd>4</kbd> pick a tower · click to place, drag for a row · right click or <kbd>Esc</kbd> to stop · click your hero, then the ground, to move them, and right click to deselect · click a tower, then <kbd>U</kbd> upgrade (<kbd>Q</kbd> <kbd>E</kbd> <kbd>R</kbd> where you choose) or <kbd>X</kbd> sell · <kbd>T</kbd> train your hero · <kbd>C</kbd> their power · <kbd>H</kbd> send them to a saboteur · <kbd>Space</kbd> next wave · <kbd>F</kbd> speed · <kbd>P</kbd> pause · wheel and <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> look around</p>
          <p class="keys touch-only">Pick a tower, tap where it goes, and tap again to place it. Tap a tower to upgrade or sell. Tap your hero, then the ground, to move them. For their power, press its button, tap a spot, and tap it again. Drag to look around, pinch to zoom.</p>
        </details>
      </div></div>
      <div class="cover name" hidden><form class="panel">
        <h1></h1>
        <label>Your name <input maxlength="16" autocomplete="nickname" spellcheck="false" /></label>
        <label class="code">Room code <input maxlength="200" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="ABCD-2345" aria-describedby="code-help" /></label>
        <p class="code-help" id="code-help" role="status"></p>
        <div class="row"><button class="play">Continue</button><button type="button" class="play second leave">Back</button></div>
      </form></div>
      <div class="cover lobby" hidden><div class="panel">
        <h1>Playing together</h1>
        <p class="status" role="status"></p>
        <div class="invite"><input readonly aria-label="Link for your friend" /><button class="play second copy">Copy link</button></div>
        <p class="room-code">Or tell them the code: <b></b></p>
        <ol class="seats"></ol>
        <div class="maps">${MAP_IDS.map((map) => `
          <button class="map" data-map="${map}"><img alt="" src="${drawMap(map, 2)}" /><b>${MAPS[map].name}</b></button>`).join("")}
        </div>
        <fieldset class="light heroes"><legend>Your hero</legend>
          ${HERO_IDS.map((id) => `<button data-hero="${id}">${HEROES[id].name}</button>`).join("")}
          <p class="hero-about"></p>
        </fieldset>
        <div class="pair">${weatherChoice}
        <fieldset class="light level"><legend>Your gate</legend>
          <button data-easy="no">Normal</button><button data-easy="yes" title="${100 - RULES.easyHealth}% less health">Easy</button>
        </fieldset></div>
        ${weatherAbout}
        <div class="row"><button class="play together">Start</button><button class="play second leave">Leave</button></div>
      </div></div>
      <div class="cover paused" hidden><div class="panel"><h1>Paused</h1><p></p>
        <div class="row"><button class="play resume">Continue</button><button class="play second leave">Leave match</button></div></div></div>
      <div class="cover end" hidden><div class="panel"><h1></h1><p></p>
        <div class="row"><button class="play again">Play again</button><button class="play second leave">Choose a map</button></div></div></div>
      <div class="cover notice" hidden><div class="panel"><h1>Can't play together</h1><p></p>
        <div class="row"><button class="play leave">Back</button></div></div></div>`;

    const on = (selector: string, action: () => void) =>
      root.querySelectorAll<HTMLButtonElement>(selector).forEach((button) => button.addEventListener("click", () => {
        button.blur(); // so Space keeps calling waves instead of pressing this button again
        action();
      }));
    for (const kind of TOWER_KINDS) on(`.card[data-kind=${kind}]`, () => actions.pick(kind));
    on(".hero", actions.selectHero);
    on(".power", actions.aimPower);
    for (const id of HERO_IDS) on(`[data-hero=${id}]`, () => actions.chooseHero(id));
    on("[data-weather=no]", () => actions.chooseWeather(false));
    on("[data-weather=yes]", () => actions.chooseWeather(true));
    on(".forecast", () => this.toast(this.outlook, 6));
    this.find(".alerts").addEventListener("click", (event) => {
      const id = (event.target as HTMLElement).closest("button")?.dataset.help;
      if (id) actions.sendHelp(Number(id));
    });
    on(".relic-call", () => actions.openOffer(true));
    this.find(".offer").addEventListener("click", (event) => {
      const { relic, do: action } = (event.target as HTMLElement).closest("button")?.dataset ?? {};
      // It can open right under a click that was meant for the map.
      if (this.isOfferNew) return;
      if (relic) actions.chooseRelic(relic as RelicId);
      if (action === "later") actions.openOffer(false);
    });
    this.find(".relics").addEventListener("click", (event) => {
      const id = (event.target as HTMLElement).closest("button")?.dataset.own as RelicId | undefined;
      if (id) this.toast(`${RELICS[id].name}: ${RELICS[id].about}`, 4);
    });
    on(".call", actions.call);
    on(".speed", actions.toggleSpeed);
    on(".pause", actions.togglePause);
    on(".splash", () => this.show("start"));
    window.addEventListener("keydown", (event) => {
      if (this.find(".splash").hidden || event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
      event.preventDefault(); // Space or Enter would also press the button
      this.show("start");
    });
    on(".alone", actions.playAlone);
    for (const id of ["any", ...MOOD_IDS] as const) on(`[data-light=${id}]`, () => actions.chooseLight(id));
    on("[data-easy=no]", () => actions.chooseEasy(false));
    on("[data-easy=yes]", () => actions.chooseEasy(true));
    on(".friends", () => this.askName(null));
    on(".together", actions.startTogether);
    on(".give", actions.give);
    on(".again", actions.playAgain);
    on(".resume", actions.togglePause);
    on(".leave", actions.leave);
    for (const map of MAP_IDS) on(`.map[data-map=${map}]`, () => actions.chooseMap(map));
    this.find(".name form").addEventListener("submit", (event) => {
      event.preventDefault();
      actions.meet(this.nameBox.value, this.codeBox.value);
    });
    this.codeBox.addEventListener("input", () => this.explainCode());
    on(".copy", async () => {
      const box = this.find(".invite input") as HTMLInputElement;
      box.select();
      try {
        await navigator.clipboard.writeText(box.value);
        this.find(".copy").textContent = "Copied";
      } catch {
        this.find(".copy").textContent = "Press Ctrl+C";
      }
      setTimeout(() => (this.find(".copy").textContent = "Copy link"), 1800);
    });
    // On a phone the panel can open under your finger, and the click that follows the tap would
    // land on a button. Only a press that began on the panel counts, or the keyboard (detail 0).
    let beganHere = false;
    window.addEventListener("pointerdown", (event) => (beganHere = this.find(".tower").contains(event.target as Node)), true);
    this.find(".tower").addEventListener("click", (event) => {
      if (!beganHere && event.detail > 0) return;
      const { do: action, path, kind } = (event.target as HTMLElement).closest("button")?.dataset ?? {};
      // The buttons just moved: a second quick tap on Upgrade must not sell or
      // choose for good, and one on Lightning must not buy level 3, which appears in its place.
      const isNew = performance.now() - this.levelSince < 700;
      if (isNew && (action === "sell" || path || this.justChose)) return;
      if (action === "upgrade") actions.upgrade(path as PathId | undefined);
      if (action === "raise") actions.raise(kind as TowerKind);
      if (action === "train") actions.train();
      if (action === "sell") actions.sell();
      if (action === "close") actions.deselect();
    });
  }

  private get codeBox(): HTMLInputElement {
    return this.find(".code input") as HTMLInputElement;
  }

  private get nameBox(): HTMLInputElement {
    return this.find(".name input") as HTMLInputElement;
  }

  private find(selector: string): HTMLElement {
    return this.root.querySelector<HTMLElement>(selector)!;
  }

  /** Writing to the page is slow, so only write what changed. */
  private set(selector: string, text: string): void {
    const el = this.find(selector);
    if (el.textContent !== text) el.textContent = text;
  }

  update(sim: Sim, me: number, picked: TowerKind | null, selected: Tower | undefined, isHero: boolean, isAiming: boolean, speed: number, partner: Partner | null): void {
    const gold = sim.gold[me]!;
    this.set(".lives b", `${sim.lives}`);
    this.find(".lives").classList.toggle("low", sim.lives <= 5);
    this.set(".gold b", `${gold}`);
    this.set(".route b", `${sim.routeLength(me)}`);
    this.set(".speed", `${speed}×`);

    this.set(".wave b", sim.wave === 0 ? `${RULES.waves} waves` : `Wave ${sim.wave} of ${RULES.waves}${sim.enemiesLeft ? ` · ${sim.enemiesLeft} left` : ""}`);
    const raids = sim.wave >= RULES.waves && !sim.enemiesLeft ? [] : [sim.wave < SABOTAGE.from ? `Saboteurs from wave ${SABOTAGE.from}` : "Saboteurs any time"];
    this.set(".wave .soon", [...[["Flyers", hasFlyers], ["Warlord", hasBoss]].flatMap(([name, has]) => {
      const at = nextWith(has as (wave: number) => boolean, sim.wave);
      const gear = has === hasBoss && at === LESSON.strikes && sim.lesson ? `, ${GEAR[sim.lesson].name}${sim.isLessonFinal ? "" : " so far"}` : "";
      return at ? [`${name as string} ${at === sim.wave + 1 ? "next" : `in ${at - sim.wave}`}${gear}`] : [];
    }), ...raids].join(" · "));
    this.showForecast(sim);
    this.find(".wave").classList.toggle("boss", sim.isBossHere || (sim.isBetweenWaves && hasBoss(sim.wave + 1)));
    this.set(".wave .next", sim.wave < RULES.waves ? `Next: ${describeWave(sim.wave + 1)}` : "The last one. Hold on!");

    const call = this.find(".call") as HTMLButtonElement;
    const refusal = sim.whyNotCall(me);
    call.disabled = refusal !== null;
    const label = refusal === "voted" ? `Ready for wave ${sim.wave + 1}` : sim.phase === "ready" ? "Start wave 1" : sim.wave >= RULES.waves ? "Last wave" : `Call wave ${sim.wave + 1}`;
    this.set(".call span", label);
    const wait = Math.ceil(sim.breakLeft / TICKS_PER_SECOND);
    this.set(".call small",
      refusal === "voted" ? `waiting for ${partner?.name ?? "your friend"}`
      : refusal === "spawning" ? "still arriving"
      : refusal ? ""
      : partner?.isReady ? `${partner.name} is ready`
      : sim.phase === "ready" ? "when you're ready"
      : `${sim.phase === "break" ? `in ${wait} s · ` : ""}+${sim.earlyBonus} gold now`);

    for (const kind of TOWER_KINDS) {
      const card = this.find(`.card[data-kind=${kind}]`);
      card.classList.toggle("on", picked === kind);
      card.hidden = kind === "wall" && sim.field.isFixed;
      card.classList.toggle("poor", gold < costOf(kind));
    }
    if (isHero) this.showHero(sim, me);
    else this.updateTower(sim, me, selected);
    this.updateHero(sim, me, isHero, isAiming);
    this.find(".partner").hidden = !partner;
    if (partner) {
      this.set(".partner .who", partner.isHere ? partner.name : `${partner.name} (away)`);
      this.set(".partner .gold b", `${partner.gold}`);
      (this.find(".give") as HTMLButtonElement).disabled = gold < GIFT;
    }

    const now = performance.now();
    if (this.toastUntil && now > this.toastUntil) {
      this.find(".toast").style.opacity = "0";
      this.toastUntil = 0;
    }
    this.floats = this.floats.filter((f) => {
      if (now < f.until) return true;
      f.el.remove();
      return false;
    });
  }

  private outlook = "";
  private shownForecast = "";
  /** The weather of this wave and those to come, as little signs. A click says what it does. */
  private showForecast(sim: Sim): void {
    const isOn = sim.setup.weather === true;
    const key = isOn ? `${sim.wave} ${sim.isBetweenWaves}` : "";
    if (key === this.shownForecast) return;
    this.shownForecast = key;
    const box = this.find(".forecast");
    box.hidden = !isOn;
    if (!isOn) return;
    const from = Math.max(1, sim.isBetweenWaves ? sim.wave + 1 : sim.wave);
    const say = (wave: number) => `Wave ${wave}: ${WEATHERS[sim.forecast[wave - 1]!].name}. ${WEATHERS[sim.forecast[wave - 1]!].about}`;
    this.outlook = [from, from + 1].filter((wave) => wave <= RULES.waves).map(say).join(" · ");
    box.innerHTML = sim.forecast.map((id, i) => `<span class="${i + 1 === from ? "now" : i + 1 < from ? "past" : ""}" title="${say(i + 1)}">${weatherIcon(id)}</span>`).join("");
    box.setAttribute("aria-label", `Weather. ${this.outlook}`);
  }

  private alerts = new Map<number, HTMLElement>();
  /** A sign over every silenced tower. Click it, and your hero goes there. */
  showAlerts(all: readonly { id: number; x: number; y: number; seconds: number }[]): void {
    for (const [id, el] of this.alerts) if (!all.some((a) => a.id === id)) {
      el.remove();
      this.alerts.delete(id);
    }
    // Clear of a message that is showing, and of each other.
    const highest = (this.toastUntil || this.held ? this.find(".toast").getBoundingClientRect().bottom : 40) + 34;
    const placed: { x: number; y: number }[] = [];
    for (const { id, x: towerX, y: towerY, seconds } of all) {
      const x = Math.min(window.innerWidth - 64, Math.max(64, towerX));
      let y = Math.min(window.innerHeight - 120, Math.max(highest, towerY));
      for (const other of placed) if (Math.abs(other.x - x) < 104 && Math.abs(other.y - y) < 30) y = other.y + 32;
      placed.push({ x, y });
      let el = this.alerts.get(id);
      if (!el) {
        el = document.createElement("button");
        el.dataset.help = `${id}`;
        el.title = "A saboteur keeps this tower from shooting. Click to send your hero (H)";
        el.innerHTML = "<b>!</b> <i>Silenced</i> <span></span>";
        this.find(".alerts").append(el);
        this.alerts.set(id, el);
      }
      const text = `${seconds}`;
      const label = el.querySelector("span")!;
      if (label.textContent !== text) label.textContent = text;
      el.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px) translate(-50%, -100%)`;
    }
  }

  /** Fog, sunlight and dust lie over the picture. 0 to 1 each. */
  setSky(fog: number, sun: number, wind: number): void {
    const { style } = this.find(".sky");
    for (const [name, value] of [["--fog", fog], ["--sun", sun], ["--wind", wind]] as const) {
      const text = value.toFixed(2);
      if (style.getPropertyValue(name) !== text) style.setProperty(name, text);
    }
  }

  get isOfferNew(): boolean {
    return performance.now() - this.offerSince < 600;
  }

  /** The relics you have, and those you can choose from. */
  showRelics(sim: Sim, me: number, isOpen: boolean, isWaiting: boolean): void {
    const own = sim.relics[me]!.join();
    if (own !== this.shownRelics) {
      this.shownRelics = own;
      this.find(".relics").innerHTML = sim.relics[me]!.map((id) => `<button data-own="${id}" title="${RELICS[id].name}: ${RELICS[id].about}" aria-label="${RELICS[id].name}">${relicIcon(id)}</button>`).join("");
    }
    this.find(".relic-call").hidden = !isWaiting || isOpen;
    const box = this.find(".offer");
    const key = isOpen ? sim.offers[me]!.join() : "";
    if (key === this.shownOffer) return;
    this.shownOffer = key;
    box.hidden = !isOpen;
    if (!isOpen) return;
    this.offerSince = performance.now();
    box.innerHTML = `<h2>Choose a relic</h2><div class="cards">${sim.offers[me]!.map((id, i) => {
      const { name, about, suits } = RELICS[id];
      const fits = sim.towers.filter((t) => t.owner === me && (suits.includes(t.kind) || (t.path && suits.includes(t.path)))).length;
      return `<button data-relic="${id}">${relicIcon(id)}<span><b>${name} <kbd class="mouse-only">${i + 1}</kbd></b><small>${about}</small>${fits ? `<em>Helps ${fits} of your towers</em>` : ""}</span></button>`;
    }).join("")}</div><button class="later" data-do="later">Later <kbd class="mouse-only">Esc</kbd></button>`;
  }

  /** The button in the top bar, and the big one for the power. */
  private updateHero(sim: Sim, me: number, isOn: boolean, isAiming: boolean): void {
    const hero = sim.heroes[me]!;
    const { name, power } = HEROES[hero.id];
    const most = sim.heroStats(hero).health;
    const button = this.find(".hero");
    button.classList.toggle("on", isOn);
    button.classList.toggle("down", hero.down > 0);
    button.classList.toggle("ready", sim.whyNotTrain(me) === null);
    this.set(".hero b", name);
    this.set(".hero small", hero.down > 0 ? `back in ${Math.ceil(hero.down / TICKS_PER_SECOND)} s` : `level ${hero.level}`);
    this.fill(".hero i i", "width", hero.down > 0 ? 1 - hero.down / HERO.downTicks : most ? hero.health / most : 1);

    const big = this.find(".power");
    const isReady = hero.recharge === 0 && hero.down === 0;
    big.classList.toggle("ready", isReady && sim.phase === "wave");
    big.classList.toggle("on", isAiming);
    if (big.title !== `${power.about} (C)`) big.title = `${power.about} (C)`;
    this.set(".power b", power.name);
    this.set(".power small", isAiming ? "pick a spot" : hero.down > 0 ? "down" : hero.recharge ? `${Math.ceil(hero.recharge / TICKS_PER_SECOND)} s` : "ready");
    this.fill(".power i", "height", 1 - hero.recharge / sim.rechargeOf(me));
  }

  private fill(selector: string, side: "width" | "height", part: number): void {
    const size = `${Math.round(part * 100)}%`;
    const { style } = this.find(selector);
    if (style[side] !== size) style[side] = size;
  }

  private showHero(sim: Sim, me: number): void {
    const hero = sim.heroes[me]!;
    const { level } = hero;
    const { name, job, power, shot, levels } = HEROES[hero.id];
    const next = levels[level];
    const canPay = sim.whyNotTrain(me) === null;
    const shown = Math.ceil(hero.health / 10) * 10; // not on every scratch
    const now = sim.heroStats(hero);
    const isEarly = sim.whyNotTrain(me) === "tooEarly";
    const key = ["hero", hero.id, level, canPay, isEarly].join();
    const wounds = !shot && shown < now.health ? `${shown} / ` : "";
    // Health changes all the time. It gets its own place, so the button isn't replaced under a click.
    if (key === this.shownTower) return shot ? undefined : this.set(".tower .health", wounds);
    this.shownTower = key;
    this.shownLevel = "";
    const row = (icon: FactIcon, title: string, of: (stats: HeroLevel) => number, unit = "") => {
      const [value, then] = [of(now), next && of(next)];
      return !value && !then ? "" : fact(icon, title, `${title === "Health" ? `<span class="health">${wounds}</span>` : ""}${value}${unit}${then === undefined || then === value ? "" : ` <span class="up">→ ${then}${unit}</span>`}`);
    };
    const box = this.find(".tower");
    box.innerHTML = `
      <h2><span>${name} <small>Level ${level}</small></span><button class="close" data-do="close" aria-label="Close">✕</button></h2>
      <p class="about">${job}. Pick a spot on the map to guard.</p>
      <dl>
        ${row("heart", "Health", (l) => l.health)}
        ${row("damage", now.arrows > 1 ? `Damage, ${now.arrows} arrows` : "Damage", (l) => l.damage)}
        ${row("shield", "Stops at once", (l) => l.holds)}
        ${shot ? row("range", "Range", (l) => l.range / 1000) : ""}
        ${row("slow", "Slows up to", (l) => l.slowMax, "%")}
        ${row("slow", "Freezes for", (l) => l.freezeTicks / TICKS_PER_SECOND, " s")}
        ${row("faster", "Towers faster", (l) => l.faster, "%")}
      </dl>
      <p class="about"><b>${power.name}</b> ${power.about}.</p>
      <button class="path" data-do="train" ${canPay ? "" : "disabled"}><span>${next ? `Train <kbd class="mouse-only">T</kbd><small>${next.about}</small>` : "Fully trained"}</span><span>${!next ? "" : isEarly ? `from wave ${next.from}` : price(next.cost)}</span></button>`;
    box.hidden = false;
  }

  private updateTower(sim: Sim, me: number, tower: Tower | undefined): void {
    const box = this.find(".tower");
    if (!tower) {
      box.hidden = true;
      this.shownTower = "";
      this.shownLevel = "";
      return;
    }
    if (tower.kind === "wall") return this.showWall(sim, me, tower);
    const cost = sim.upgradePrice(tower);
    const isMax = tower.level >= maxLevel(tower.kind);
    const refund = sim.refundFor(tower);
    const canPay = sim.gold[me]! >= cost;
    const isMine = tower.owner === me;
    // Rebuild only on a change, or a click could land on a button that was just replaced.
    const key = [tower.id, tower.level, refund, canPay, sim.relics[tower.owner]!.length, sim.lesson, sim.isLessonFinal, sim.weather].join();
    if (key === this.shownTower) return;
    this.shownTower = key;
    const level = `${tower.id} ${tower.level}`;
    // Only when it grew while you were looking at it, not when you select another tower.
    if (this.shownLevel === `${tower.id} ${tower.level - 1}`) {
      this.levelSince = performance.now();
      this.justChose = tower.path !== null && tower.level === TOWERS[tower.kind].levels.length + 1;
    }
    this.shownLevel = level;

    const data = TOWERS[tower.kind];
    const choice = hasChoice(tower);
    const now = sim.statsNow(tower.kind, tower.level, tower.path);
    const next = isMax || choice ? null : sim.statsNow(tower.kind, tower.level + 1, tower.path);
    const step = (value: number, then: number | undefined, unit = "") =>
      `${value}${unit}${then === undefined || then === value ? "" : ` <span class="up">→ ${then}${unit}</span>`}`;
    const [worth, then] = [sim.resaleOf(tower), sim.resaleOf(tower, tower.level + 1)];
    const damage = now.arrows > 1 ? `${now.arrows} × ${now.damage}` : step(now.damage, next?.damage);
    const option = (path: TowerPath, key: string) => {
      const first = path.levels[0]!;
      return choiceCard(`data-do="upgrade" data-path="${path.id}" ${canPay ? "" : "disabled"}`, path.id, path.name, key,
        `${first.arrows > 1 ? `${first.arrows} × ` : ""}${first.damage} damage. ${first.about}`, sim.upgradePrice(tower, path.id));
    };
    const upgrades = choice ? `<div class="choices">${data.paths.map((path, i) => option(path, PATH_KEYS[i]!)).join("")}</div>`
      : isMax ? `<p class="full">Fully upgraded</p>`
      : `<button class="path" data-do="upgrade" data-tint="${tower.path ?? tower.kind}" ${canPay ? "" : "disabled"}><span>Upgrade <kbd class="mouse-only">U</kbd>${next?.about ? `<small>${next.about}</small>` : ""}</span><span>${price(cost)}</span></button>`;
    const name = tower.kind === "mage" && tower.path ? `${pathOf(tower.kind, tower.path)!.name} mage` : pathOf(tower.kind, tower.path)?.name ?? data.name;
    box.innerHTML = `
      <h2><span>${name} <small>Level ${tower.level}</small></span><button class="close" data-do="close" aria-label="Close">✕</button></h2>
      <dl>
        ${fact("damage", "Damage", damage)}
        ${fact("range", "Range", now.range / 1000)}
        ${fact("every", "Every", `${(now.cooldown / TICKS_PER_SECOND).toFixed(2).replace(/0$/, "")}&nbsp;s`)}
        ${now.burn ? fact("burn", "Burn damage", step(perBurn(now), next ? perBurn(next) : undefined)) : ""}
        ${now.slow ? fact("slow", "Slows up to", step(now.slowMax, next?.slowMax, "%")) : ""}
        ${now.freezeTicks ? fact("slow", "Freezes for", `${now.freezeTicks / TICKS_PER_SECOND}&nbsp;s`) : ""}
        ${now.shatter ? fact("burst", "Burst", now.shatter) : ""}
        ${now.jumps ? fact("jumps", "Jumps", step(now.jumps, next?.jumps)) : ""}
        ${now.greatEvery ? fact("great", now.groundTicks ? "Meteor" : "Great strike", now.greatDamage) : ""}
      </dl>
      ${sim.lesson && sim.lesson === craftOfTower(tower) ? `<p class="reacts warn"><b>Wave ${LESSON.strikes}${sim.isLessonFinal ? "" : ", so far"}: ${GEAR[sim.lesson].name}</b> <span>${GEAR[sim.lesson].about}</span></p>` : ""}
      ${reactionsOf(tower).map(([other, { name, about }]) => `<p class="reacts"><b>With ${other}: ${name}</b> <span>${about}</span></p>`).join("")}
      ${sim.relics[tower.owner]!.filter((id) => RELICS[id].suits.some((it) => it === tower.kind || it === tower.path)).map((id) => `<p class="reacts"><b>Relic: ${RELICS[id].name}</b> <span>${RELICS[id].about}</span></p>`).join("")}
      ${isMine ? `${choice ? `<p class="choose">Level ${tower.level + 1}: choose one</p>` : ""}${upgrades}
      <button class="sell" data-do="sell"><span>Sell for ${worth}% <kbd class="mouse-only">X</kbd>${isMax ? "" : `<small class="then">${then}% once upgraded</small>`}</span><span>${price(refund, "+")}</span></button>` : `<p class="full">Your friend's tower</p>`}`;
    box.hidden = false;
  }

  /** A wall can become any real tower. */
  private showWall(sim: Sim, me: number, wall: Tower): void {
    const kinds = TOWER_KINDS.filter((kind) => kind !== "wall");
    const refund = sim.refundFor(wall);
    const key = ["wall", wall.id, refund, ...kinds.map((kind) => sim.whyNotBuild(me, kind, wall.x, wall.y))].join();
    if (key === this.shownTower) return;
    this.shownTower = key;
    // Counts as level 0, so the tower it becomes is "new" and a second quick click can't choose for good.
    this.shownLevel = `${wall.id} 0`;
    const box = this.find(".tower");
    box.innerHTML = `
      <h2><span>Wall</span><button class="close" data-do="close" aria-label="Close">✕</button></h2>
      ${wall.owner !== me ? `<p class="full">Your friend's wall</p>` : `<p class="choose">Turn it into</p>
      <div class="choices">${kinds.map((kind, i) => choiceCard(`data-do="raise" data-kind="${kind}" ${sim.whyNotBuild(me, kind, wall.x, wall.y) ? "disabled" : ""}`,
        kind, TOWERS[kind].name, PATH_KEYS[i]!, TOWERS[kind].job, sim.priceOf(me, kind, wall.x, wall.y))).join("")}</div>
      <button class="sell" data-do="sell"><span>Sell for ${sim.resaleOf(wall)}% <kbd class="mouse-only">X</kbd></span><span>${price(refund, "+")}</span></button>`}`;
    box.hidden = false;
  }

  hint(text: string | null, isBad = false, x = 0, y = 0): void {
    const el = this.find(".hint");
    el.hidden = !text;
    if (!text) return;
    if (el.textContent !== text) el.textContent = text;
    el.classList.toggle("bad", isBad);
    el.style.left = `${Math.max(90, Math.min(window.innerWidth - 90, x))}px`;
    el.style.top = `${y}px`;
  }

  toast(text: string, seconds = 1.8): void {
    if (this.held) return;
    const el = this.find(".toast");
    el.textContent = text;
    el.style.top = `${this.find(".top").getBoundingClientRect().bottom + 8}px`;
    el.style.opacity = "1";
    this.toastUntil = performance.now() + seconds * 1000;
  }

  /** What the message says now, or null. */
  get message(): string | null {
    return this.held ?? (this.toastUntil ? this.find(".toast").textContent : null);
  }

  /** A little number that rises from a spot on the screen. */
  float(text: string, x: number, y: number, look = ""): void {
    if (this.floats.length > 24) return;
    const el = document.createElement("div");
    el.className = `float ${look}`;
    el.textContent = text;
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
    this.root.prepend(el);
    el.animate?.([{ opacity: 1 }, { opacity: 0, marginTop: "-34px" }], { duration: look ? 1500 : 800, easing: look ? "ease-in" : "ease-out" });
    this.floats.push({ el, until: performance.now() + (look ? 1480 : 780) });
  }

  /** Shows one full-screen card, or none. */
  show(cover: "splash" | "start" | "name" | "lobby" | "notice" | "end" | null): void {
    for (const name of ["splash", "start", "name", "lobby", "notice", "end"]) this.find(`.cover.${name}`).hidden = name !== cover;
    if (cover !== null) this.showPaused(null);
  }

  /** @param by who paused, "" for yourself, null to continue */
  showPaused(by: string | null): void {
    this.find(".cover.paused").hidden = by === null;
    this.set(".paused p", by ? `${by} paused the match.` : "Take your time.");
  }

  markMap(map: MapId): void {
    this.root.querySelectorAll<HTMLElement>(".map").forEach((card) => {
      card.classList.toggle("on", card.dataset.map === map);
      card.setAttribute("aria-pressed", `${card.dataset.map === map}`);
    });
  }

  markLight(light: MoodId | "any"): void {
    this.root.querySelectorAll<HTMLElement>("[data-light]").forEach((button) => button.setAttribute("aria-pressed", `${button.dataset.light === light}`));
  }

  markEasy(isEasy: boolean): void {
    this.root.querySelectorAll<HTMLElement>("[data-easy]").forEach((button) => button.setAttribute("aria-pressed", `${(button.dataset.easy === "yes") === isEasy}`));
  }

  markWeather(isOn: boolean): void {
    this.root.querySelectorAll<HTMLElement>("[data-weather]").forEach((button) => button.setAttribute("aria-pressed", `${(button.dataset.weather === "yes") === isOn}`));
  }

  markHero(hero: HeroId): void {
    this.root.querySelectorAll<HTMLElement>("[data-hero]").forEach((button) => button.setAttribute("aria-pressed", `${button.dataset.hero === hero}`));
    const { job, power } = HEROES[hero];
    this.root.querySelectorAll<HTMLElement>(".hero-about").forEach((el) => (el.textContent = `${job}. ${power.name}: ${power.about.charAt(0).toLowerCase()}${power.about.slice(1)}.`));
  }

  /** @param room the room in the link, or null to open a new one */
  askName(room: string | null, known = this.nameBox.value): void {
    this.set(".name h1", room ? "Join your friend" : "Play with a friend");
    this.nameBox.value = known;
    this.codeBox.value = "";
    this.find(".code").hidden = this.find(".code-help").hidden = room !== null;
    this.explainCode();
    this.show("name");
    this.nameBox.focus();
  }

  private explainCode(): void {
    const isJoining = this.codeBox.value.trim() !== "";
    this.find(".code-help").classList.remove("bad");
    this.set(".code-help", isJoining ? "" : "Got a code from a friend? Type it here. Leave it empty to open a new room.");
    this.set(".name .play:not(.leave)", !this.find(".code").hidden && !isJoining ? "Open a room" : "Join");
  }

  refuseCode(): void {
    this.find(".code-help").classList.add("bad");
    this.set(".code-help", "That code doesn't look right. It has 8 letters and numbers, like ABCD-2345, and never I, L, O, 0 or 1.");
    this.codeBox.focus();
  }

  updateLobby(link: string, code: string, isGuest: boolean, seats: readonly Seat[], you: number, map: MapId, weather: boolean): void {
    this.markWeather(weather);
    (this.find(".invite input") as HTMLInputElement).value = link;
    this.set(".room-code b", showCode(code));
    this.find(".seats").replaceChildren(...seats.map((seat, i) => {
      const item = document.createElement("li");
      item.textContent = seat.name + (i === you ? " (you)" : "") + ` · ${HEROES[seat.hero]?.name ?? "Warden"}` + (seat.isEasy ? " · Easy" : ""); // other people's text, so never as HTML
      return item;
    }));
    const isFull = seats.length > 1;
    this.set(".lobby .status", seats.length === 0 ? "Connecting…" : isFull ? "Everyone's here. Either of you can start." : isGuest ? "Nobody else is in this room right now. Check the code with your friend, or wait for them." : "Send this link to a friend. The match starts when you both are here.");
    (this.find(".together") as HTMLButtonElement).disabled = !isFull;
    this.markMap(map);
  }

  showNotice(text: string): void {
    this.set(".notice p", text);
    this.show("notice");
  }

  /** A message that stays until it's cleared, for a lost connection. */
  hold(text: string | null): void {
    this.held = text;
    const el = this.find(".toast");
    if (text) el.textContent = text;
    el.style.opacity = text ? "1" : "0";
    this.toastUntil = 0;
  }

  showEnd(sim: Sim, me: number, isTogether: boolean): void {
    this.show("end");
    this.set(".end .again", isTogether ? "Back to the lobby" : "Play again");
    this.set(".end .leave", isTogether ? "Leave" : "Choose a map");
    const minutes = Math.max(1, Math.round(sim.tick / TICKS_PER_SECOND / 60));
    this.set(".end h1", sim.phase === "won" ? "The core is safe!" : `The core fell in wave ${sim.wave}`);
    this.set(".end p", `${sim.kills} enemies stopped with ${sim.towers.length} towers in ${minutes} min. ` +
      `${sim.phase === "won" ? `${sim.lives} of ${sim.startLives} lives left. ` : ""}${sim.field.isFixed ? "" : `The path was ${sim.routeLength(me)} steps long.`}` + reactionsIn(sim) + (sim.relics[me]!.length ? ` Your relics: ${sim.relics[me]!.map((id) => RELICS[id].name).join(", ")}.` : ""));
  }
}

/** What the Warlord calls this tower. */
const craftOfTower = ({ kind, path }: Tower): string | null => (kind === "mage" ? path : kind);

const weatherChoice = `<fieldset class="light" title="With weather, every wave brings its own, which helps some towers and hurts others"><legend>Weather</legend>
            <button data-weather="no">Off</button><button data-weather="yes">On</button>
          </fieldset>`;
const weatherAbout = `<p class="sky-about">With weather, every wave brings its own, which helps some towers and hurts others.</p>`;

/** What a tower does together with others, and with which. */
function reactionsOf({ kind, path }: Tower): [string, ReactionData][] {
  const own = kind === "mage" ? path : kind;
  return REACTION_IDS.map((id) => REACTIONS[id]).filter(({ of }) => own !== null && of.includes(own)).map((reaction) => {
    const other = reaction.of.find((it) => it !== own)!;
    return [other in TOWERS ? TOWERS[other as TowerKind].name : pathOf("mage", other as PathId)!.name, reaction];
  });
}

/** All the damage of one fire, from first to last. */
const perBurn = (stats: { burn: number; burnTicks: number }) => (stats.burn * stats.burnTicks) / BURN_BEAT;

function reactionsIn(sim: Sim): string {
  const seen = REACTION_IDS.filter((id) => sim.reactions[id] > 0);
  return seen.length === 0 ? "" : ` Your towers reacted: ${seen.map((id) => `${REACTIONS[id].name} ${sim.reactions[id]}×`).join(", ")}.`;
}

function describeWave(wave: number): string {
  // Two groups of the same kind in a row read as one.
  const counts = new Map<EnemyKind, number>();
  for (const { kind, count } of WAVES[wave - 1]!) counts.set(kind, (counts.get(kind) ?? 0) + count);
  return [...counts].map(([kind, count]) => (kind === "boss" ? "a Warlord" : kind === "treasure" ? "a Treasure hound" : `${count} ${ENEMIES[kind].name}s`)).join(", ");
}

/** A little picture of a map, drawn from the real thing. */
function drawMap(map: MapId, players = 1): string {
  const field = fieldFor(map, players);
  const canvas = document.createElement("canvas");
  // As on a wide screen: a long field lies on its side, with the gate at the left.
  const isTurned = field.length > field.width;
  const px = 6;
  canvas.width = (isTurned ? field.length : field.width) * px;
  canvas.height = (isTurned ? field.width : field.length) * px;
  const pen = canvas.getContext("2d")!;
  const box = (cell: number, color: string, grow = 0) => {
    const x = cell % field.width;
    const y = Math.trunc(cell / field.width);
    pen.fillStyle = color;
    pen.fillRect((isTurned ? y : x) * px - grow, (isTurned ? x : y) * px - grow, px + grow * 2, px + grow * 2);
  };
  field.ground.forEach((ground, cell) => box(cell, ground === ROAD ? "#dcc597" : ground === ROCK ? "#77717f" : "#8ac766"));
  for (const gate of field.gates) for (const cell of gate) box(cell, "#6d4a7f", 1);
  for (const cell of field.core) box(cell, "#1f9fd8", 1);
  return canvas.toDataURL();
}
