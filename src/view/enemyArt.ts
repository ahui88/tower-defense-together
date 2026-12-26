// ENEMIES: a warband in bone masks. Each kind has eight pictures of its walk (art/build_enemies.py),
// chosen by how far it has walked, so feet don't slide and a slowed enemy also steps slower.

import { Color3, type StandardMaterial } from "../core/babylon";
import type { EnemyKind } from "../config/gameData";
import type { ModelFiles } from "./modelFiles";
import type { Copies } from "./models";
import type { Glow } from "./towerArt";

const STEPS = 8;

/**
 * What is drawn when. Enemies come after the land and the towers, so that where a tower hides one,
 * its outline shows through in a flat color. You should never lose sight of what you're fighting.
 */
export const LAYER = { hidden: 1, enemies: 2, glow: 3 };
/** WebGL's name for "only where something closer has been drawn already". */
const GREATER = 0x0204;
const HIDDEN: Record<EnemyKind, string> = { walker: "#c8553a", runner: "#d9c08a", brute: "#8f7fb0" };

interface Build {
  size: number;
  /** Cells walked in one full round of the walk. */
  round: number;
  /** Where its eyes are, in cells: up and forward. */
  eyes: [up: number, forward: number];
  /** Where the health bar floats. */
  bar: number;
  /** Seconds to fall over. */
  fall: number;
}

export const BUILDS: Record<EnemyKind, Build> = {
  walker: { size: 0.66, round: 0.86, eyes: [1.05, 0.44], bar: 1.5, fall: 0.4 },
  runner: { size: 0.8, round: 1.14, eyes: [0.92, 0.5], bar: 1.35, fall: 0.3 },
  brute: { size: 0.64, round: 0.93, eyes: [1.36, 0.5], bar: 2.05, fall: 0.7 },
};

interface Track {
  kind: EnemyKind;
  x: number;
  z: number;
  walked: number;
  facing: number;
  seen: number;
}

interface Fallen extends Track {
  y: number;
  age: number;
  side: number;
}

/** How long a body lies before it's gone. */
const LIES = 1.1;

export class EnemyArt {
  private readonly steps: Record<EnemyKind, Copies[]>;
  private readonly hidden: Record<EnemyKind, Copies[]>;
  private readonly tracks = new Map<number, Track>();
  private fallen: Fallen[] = [];
  private frame = 0;

  constructor(files: ModelFiles, hide: StandardMaterial) {
    const walk = (kind: EnemyKind) => Array.from({ length: STEPS }, (_, i) => files.model(`${kind}-${i}`, hide, true));
    this.steps = { walker: walk("walker"), runner: walk("runner"), brute: walk("brute") };
    const outline = (kind: EnemyKind) => {
      const flat = files.material(`${kind}Hidden`);
      flat.disableLighting = true;
      flat.emissiveColor = Color3.FromHexString(HIDDEN[kind]);
      flat.depthFunction = GREATER;
      flat.disableDepthWrite = true;
      return this.steps[kind].map((copies) => {
        copies.mesh.renderingGroupId = LAYER.enemies;
        const ghost = files.ghostOf(copies, flat);
        ghost.mesh.renderingGroupId = LAYER.hidden;
        return ghost;
      });
    };
    this.hidden = { walker: outline("walker"), runner: outline("runner"), brute: outline("brute") };
  }

  clear(): void {
    this.tracks.clear();
    this.fallen = [];
  }

  /** @param fire how dark it is: in the dark their eyes burn */
  draw(id: number, kind: EnemyKind, x: number, y: number, z: number, facing: number, fire: number, glows: Glow[]): void {
    const build = BUILDS[kind];
    let track = this.tracks.get(id);
    // Each starts somewhere else in its walk, or they'd march like toy soldiers.
    if (!track) this.tracks.set(id, (track = { kind, x, z, walked: ((id * 0.618) % 1) * build.round, facing, seen: 0 }));
    track.walked += Math.hypot(x - track.x, z - track.z);
    [track.x, track.z, track.facing, track.seen] = [x, z, facing, this.frame];
    const step = Math.floor((track.walked / build.round) * STEPS) % STEPS;
    const body = this.steps[kind][step]!.next();
    body.position.set(x, y, z);
    body.rotation.set(0, facing, 0);
    body.scaling.setAll(build.size);
    const outline = this.hidden[kind][step]!.next();
    outline.position.set(x, y + 0.14, z); // out of the water, which hides nothing
    outline.rotation.set(0, facing, 0);
    outline.scaling.setAll(build.size);
    if (fire > 0.8) {
      const [up, forward] = build.eyes;
      glows.push({ x: x + Math.sin(facing) * forward, y: y + up, z: z + Math.cos(facing) * forward, isMagic: false, isFlame: false, seed: id, size: kind === "brute" ? 0.32 : 0.22 });
    }
  }

  /** The rules took one away here. It falls where we last drew it. */
  fell(kind: EnemyKind, x: number, z: number, y: number): void {
    let best: number | null = null;
    let nearest = 0.6;
    for (const [id, track] of this.tracks) {
      const gap = Math.hypot(track.x - x, track.z - z);
      if (track.kind === kind && gap < nearest) [best, nearest] = [id, gap];
    }
    if (best === null) return;
    this.fallen.push({ ...this.tracks.get(best)!, y, age: 0, side: best % 2 ? 1 : -1 });
    this.tracks.delete(best);
  }

  endFrame(seconds: number): void {
    for (const body of this.fallen) {
      body.age += seconds;
      const { size, fall, round } = BUILDS[body.kind];
      const t = Math.min(1, body.age / fall);
      const sink = Math.max(0, (body.age - fall - LIES * 0.45) / (LIES * 0.55));
      const copy = this.steps[body.kind][Math.floor((body.walked / round) * STEPS) % STEPS]!.next();
      copy.rotation.set(0, body.facing, body.side * t * t * 1.5);
      copy.position.set(body.x, body.y + t * 0.1 - sink * 0.5, body.z);
      copy.scaling.setAll(size * (1 - sink * 0.25));
    }
    this.fallen = this.fallen.filter((body) => body.age < BUILDS[body.kind].fall + LIES);
    // Forget those who got through.
    this.frame += 1;
    if (this.frame % 60 === 0) for (const [id, track] of this.tracks) if (track.seen < this.frame - 5) this.tracks.delete(id);
  }
}
