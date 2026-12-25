// HUD: the numbers, buttons and messages on top of the game.

import "./style.css";
import { ENEMIES, RULES, TICKS_PER_SECOND, TOWERS, TOWER_KINDS, WAVES, type TowerKind } from "../config/gameData";
import { MAX_LEVEL, upgradeCost, type Refusal, type Sim, type Tower } from "../sim/sim";

export interface HudActions {
  pick(kind: TowerKind): void;
  call(): void;
  upgrade(): void;
  sell(): void;
  deselect(): void;
  toggleSpeed(): void;
  togglePause(): void;
  start(): void;
}

export const REFUSALS: Record<Refusal, string> = {
  outside: "Can't build here",
  occupied: "There's a tower here",
  enemy: "An enemy is in the way",
  sealed: "This would close the path",
  trapped: "This would trap an enemy",
  gold: "Not enough gold",
  over: "The match is over",
  missing: "That's gone",
  notYours: "That's not your tower",
  maxLevel: "Fully upgraded",
  spawning: "This wave is still arriving",
  lastWave: "This is the last wave",
};

export class Hud {
  private readonly root: HTMLElement;
  private toastUntil = 0;
  private floats: { el: HTMLElement; until: number }[] = [];
  private shownTower = "";

  constructor(root: HTMLElement, actions: HudActions) {
    this.root = root;
    root.innerHTML = `
      <div class="top">
        <div class="stats panel">
          <span class="lives" title="Lives">♥ <b></b> <small>lives</small></span>
          <span class="gold" title="Gold">● <b></b> <small>gold</small></span>
          <span class="route" title="Steps from the gate to the core">↝ <b></b> <small>steps</small></span>
        </div>
        <div class="wave panel"><b></b><small></small></div>
        <div class="tools panel">
          <button class="speed" title="Speed (F)">1×</button>
          <button class="pause" title="Pause (P)" aria-label="Pause">❚❚</button>
        </div>
      </div>
      <div class="toast panel" role="status" style="opacity:0"></div>
      <div class="tower panel" hidden></div>
      <div class="hint" hidden></div>
      <div class="bottom">
        ${TOWER_KINDS.map((kind, i) => `
          <button class="card panel" data-kind="${kind}">
            <span class="row"><span><kbd>${i + 1}</kbd> ${TOWERS[kind].name}</span><span class="cost">${TOWERS[kind].cost}</span></span>
            <small class="job">${TOWERS[kind].job}</small>
          </button>`).join("")}
        <button class="call panel"><span></span><small></small></button>
      </div>
      <div class="cover start"><div class="panel">
        <h1>Tower Defense Together</h1>
        <p>Enemies walk from the gate to your core. Your towers are the walls, so <b>build a maze</b>: the longer they walk, the longer you shoot.</p>
        <ul>
          <li>You can never close the path completely.</li>
          <li>Between waves you can sell for a full refund, so try things. During a wave you get half.</li>
          <li>Calling a wave early earns extra gold.</li>
        </ul>
        <p class="keys mouse-only"><kbd>1</kbd> <kbd>2</kbd> <kbd>3</kbd> pick a tower · click to place, <b>drag for a whole wall</b> · right click or <kbd>Esc</kbd> to stop · click a tower, then <kbd>U</kbd> upgrade or <kbd>X</kbd> sell · <kbd>Space</kbd> next wave · <kbd>F</kbd> speed · <kbd>P</kbd> pause · wheel and <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> look around</p>
        <p class="keys touch-only">Pick a tower, tap where it goes, and tap again to place it. Tap a tower to upgrade or sell. Drag to look around, pinch to zoom.</p>
        <button class="play">Play</button>
      </div></div>
      <div class="cover paused" hidden><div class="panel"><h1>Paused</h1><p>Take your time.</p><button class="play">Continue</button></div></div>
      <div class="cover end" hidden><div class="panel"><h1></h1><p></p><button class="play">Play again</button></div></div>`;

    const on = (selector: string, action: () => void) =>
      root.querySelectorAll<HTMLButtonElement>(selector).forEach((button) => button.addEventListener("click", () => {
        button.blur(); // so Space keeps calling waves instead of pressing this button again
        action();
      }));
    for (const kind of TOWER_KINDS) on(`.card[data-kind=${kind}]`, () => actions.pick(kind));
    on(".call", actions.call);
    on(".speed", actions.toggleSpeed);
    on(".pause", actions.togglePause);
    on(".start .play", actions.start);
    on(".end .play", actions.start);
    on(".paused .play", actions.togglePause);
    this.find(".tower").addEventListener("click", (event) => {
      const action = (event.target as HTMLElement).closest("button")?.dataset.do;
      if (action === "upgrade") actions.upgrade();
      if (action === "sell") actions.sell();
      if (action === "close") actions.deselect();
    });
  }

  private find(selector: string): HTMLElement {
    return this.root.querySelector<HTMLElement>(selector)!;
  }

  /** Writing to the page is slow, so only write what changed. */
  private set(selector: string, text: string): void {
    const el = this.find(selector);
    if (el.textContent !== text) el.textContent = text;
  }

  update(sim: Sim, picked: TowerKind | null, selected: Tower | undefined, speed: number): void {
    const gold = sim.gold[0]!;
    this.set(".lives b", `${sim.lives}`);
    this.find(".lives").classList.toggle("low", sim.lives <= 5);
    this.set(".gold b", `${gold}`);
    this.set(".route b", `${sim.routeLength}`);
    this.set(".speed", `${speed}×`);

    this.set(".wave b", sim.wave === 0 ? `${RULES.waves} waves` : `Wave ${sim.wave} of ${RULES.waves}`);
    this.set(".wave small", sim.wave < RULES.waves ? `Next: ${describeWave(sim.wave + 1)}` : "The last one. Hold on!");

    const call = this.find(".call") as HTMLButtonElement;
    const refusal = sim.whyNotCall();
    call.disabled = refusal !== null;
    const label = sim.phase === "ready" ? "Start wave 1" : sim.wave >= RULES.waves ? "Last wave" : `Call wave ${sim.wave + 1}`;
    this.set(".call span", label);
    const wait = Math.ceil(sim.breakLeft / TICKS_PER_SECOND);
    this.set(".call small",
      refusal === "spawning" ? "still arriving"
      : refusal ? ""
      : sim.phase === "ready" ? "when you're ready"
      : `${sim.phase === "break" ? `in ${wait} s · ` : ""}+${sim.earlyBonus} gold now`);

    for (const kind of TOWER_KINDS) {
      const card = this.find(`.card[data-kind=${kind}]`);
      card.classList.toggle("on", picked === kind);
      card.classList.toggle("poor", gold < TOWERS[kind].cost);
    }
    this.updateTower(sim, selected);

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

  private updateTower(sim: Sim, tower: Tower | undefined): void {
    const box = this.find(".tower");
    if (!tower) {
      box.hidden = true;
      this.shownTower = "";
      return;
    }
    const cost = upgradeCost(tower);
    const isMax = tower.level >= MAX_LEVEL;
    const refund = sim.refundFor(tower);
    const canPay = sim.gold[0]! >= cost;
    // Rebuild only on a change, or a click could land on a button that was just replaced.
    const key = [tower.id, tower.level, refund, canPay].join();
    if (key === this.shownTower) return;
    this.shownTower = key;

    const data = TOWERS[tower.kind];
    const now = tower.level - 1;
    const step = (values: number[], unit = "") =>
      `${values[now]}${unit}${isMax ? "" : ` <span class="up">→ ${values[now + 1]}${unit}</span>`}`;
    box.innerHTML = `
      <h2><span>${data.name} · level ${tower.level}</span><button class="close" data-do="close" aria-label="Close">✕</button></h2>
      <dl>
        <dt>Damage</dt><dd>${step(data.damage)}</dd>
        ${data.slowTicks ? `<dt>Slows by</dt><dd>${step(data.slow, "%")}</dd>` : ""}
        <dt>Range</dt><dd>${data.range / 1000}</dd>
        <dt>Every</dt><dd>${(data.cooldown / TICKS_PER_SECOND).toFixed(2).replace(/0$/, "")} s</dd>
      </dl>
      <button data-do="upgrade" ${isMax || !canPay ? "disabled" : ""}><span>${isMax ? "Fully upgraded" : "Upgrade"} <kbd class="mouse-only">U</kbd></span><span>${isMax ? "" : `−${cost}`}</span></button>
      <button data-do="sell"><span>Sell${sim.isBetweenWaves ? "" : " (half)"} <kbd class="mouse-only">X</kbd></span><span>+${refund}</span></button>`;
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
    const el = this.find(".toast");
    el.textContent = text;
    el.style.opacity = "1";
    this.toastUntil = performance.now() + seconds * 1000;
  }

  /** A little number that rises from a spot on the screen. */
  float(text: string, x: number, y: number): void {
    if (this.floats.length > 24) return;
    const el = document.createElement("div");
    el.className = "float";
    el.textContent = text;
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
    this.root.prepend(el);
    el.animate?.([{ opacity: 1 }, { opacity: 0, marginTop: "-34px" }], { duration: 800, easing: "ease-out" });
    this.floats.push({ el, until: performance.now() + 780 });
  }

  showStart(isShown: boolean): void {
    this.find(".start").hidden = !isShown;
  }

  showPaused(isShown: boolean): void {
    this.find(".paused").hidden = !isShown;
  }

  showEnd(sim: Sim | null): void {
    this.find(".end").hidden = !sim;
    if (!sim) return;
    const minutes = Math.max(1, Math.round(sim.tick / TICKS_PER_SECOND / 60));
    this.set(".end h1", sim.phase === "won" ? "The core is safe!" : `The core fell in wave ${sim.wave}`);
    this.set(".end p", `${sim.kills} enemies stopped with ${sim.towers.length} towers in ${minutes} min. ` +
      `${sim.phase === "won" ? `${sim.lives} of ${RULES.startLives} lives left. ` : ""}Your maze was ${sim.routeLength} steps long.`);
  }
}

function describeWave(wave: number): string {
  return WAVES[wave - 1]!.map((g) => `${g.count} ${ENEMIES[g.kind].name}s`).join(", ");
}
