// ENEMIES: a warband in bone masks. Each kind has eight still meshes of its walk (art/build_walker.py
// and art/build_warband.py),
// chosen by how far it has walked, so feet don't slide and a slowed enemy also steps slower.

import { Color3, Quaternion, Vector3, type StandardMaterial } from "../core/babylon";
import type { EnemyKind } from "../config/gameData";
import { chance, type Arrows } from "./arrows";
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
const HIDDEN: Record<EnemyKind, string> = { walker: "#c8553a", runner: "#d9c08a", brute: "#8f7fb0", boss: "#e0402c", flyer: "#c98a5a", treasure: "#ffd24a", saboteur: "#e0452c" };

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
  /** Too tall to fall across the river: its height, in cells, and how high its middle lies. It falls along its way. */
  tall?: [height: number, lies: number];
  /** Where arrows hit: height and thickness of the body, in cells. */
  chest: number;
  girth: number;
  /** How far a hit shoves it. */
  shove: number;
  /** Arrows it can carry before the oldest breaks off. */
  arrows: number;
}

export const BUILDS: Record<EnemyKind, Build> = {
  walker: { size: 0.66, round: 0.86, eyes: [1.11, 0.18], bar: 1.5, fall: 0.4, chest: 0.78, girth: 0.17, shove: 0.1, arrows: 3 },
  runner: { size: 0.8, round: 1.88, eyes: [0.76, 0.64], bar: 1.45, fall: 0.3, chest: 0.6, girth: 0.12, shove: 0.13, arrows: 2 },
  brute: { size: 0.64, round: 0.97, eyes: [1.38, 0.24], bar: 1.75, fall: 0.7, chest: 0.98, girth: 0.28, shove: 0.035, arrows: 5 },
  boss: { size: 0.88, round: 1.74, eyes: [2.18, 0.37], bar: 3.3, fall: 1.1, tall: [3.1, 0.3], chest: 1.6, girth: 0.42, shove: 0.012, arrows: 9 },
  flyer: { size: 0.7, round: 1, eyes: [0.81, 0.72], bar: 1.5, fall: 0.55, chest: 0.66, girth: 0.16, shove: 0.12, arrows: 2 },
  treasure: { size: 0.9, round: 2.1, eyes: [0.85, 0.72], bar: 1.6, fall: 0.3, chest: 0.68, girth: 0.14, shove: 0.1, arrows: 3 },
  saboteur: { size: 0.62, round: 0.9, eyes: [1.05, 0.17], bar: 1.45, fall: 0.4, chest: 0.74, girth: 0.16, shove: 0.11, arrows: 3 },
};

export const isHound = (kind: EnemyKind) => kind === "runner" || kind === "treasure";

/** An arrow in a body, measured from its feet as if it faced forward. */
interface Stuck {
  spot: Vector3;
  yaw: number;
  pitch: number;
}

interface Track {
  stuck: Stuck[];
  /** The last hit: which way it pushes, and seconds since. */
  push: number;
  hurt: number;
  isFrozen: boolean;
  kind: EnemyKind;
  x: number;
  /** The height it is drawn at. */
  y: number;
  z: number;
  walked: number;
  facing: number;
  /** The way it has kept since its last bend, and how far that was. */
  course: number;
  straight: number;
  seen: number;
}

interface Fallen extends Track {
  /** Where it comes to lie. */
  ground: number;
  age: number;
  side: number;
}

/** Most arrows in all bodies together, so a huge wave stays light to draw. The oldest go first. */
export const MOST_STUCK = 80;

/** How long a body lies before it's gone. */
const LIES = 1.1;

export class EnemyArt {
  private readonly steps: Record<EnemyKind, Copies[]>;
  private readonly hidden: Record<EnemyKind, Copies[]>;
  private readonly tracks = new Map<number, Track>();
  private fallen: Fallen[] = [];
  /** Every arrow in a body, oldest first, with the list it belongs to. */
  private carried: { all: Stuck[]; it: Stuck }[] = [];
  private frame = 0;

  /** Set by the stage: the arrows need the enemies' layer, and the enemies carry the arrows. */
  arrows!: Arrows;

  constructor(files: ModelFiles, hide: StandardMaterial) {
    // Each wears a picture of its own, in the same light as everybody else.
    const walk = (name: string, body = name) => {
      const skin = files.wearing(name, body);
      skin.emissiveColor = hide.emissiveColor;
      return Array.from({ length: STEPS }, (_, i) => files.model(`${body}-step${i}`, skin, true));
    };
    this.steps = { walker: walk("raider"), runner: walk("runner"), brute: walk("brute"), boss: walk("warlord"), flyer: walk("flyer"), treasure: walk("treasure", "runner"), saboteur: walk("saboteur", "raider") };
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
    this.hidden = { walker: outline("walker"), runner: outline("runner"), brute: outline("brute"), boss: outline("boss"), flyer: outline("flyer"), treasure: outline("treasure"), saboteur: outline("saboteur") };
  }

  clear(): void {
    this.tracks.clear();
    this.fallen = [];
    this.carried = [];
  }

  /** @param fire how dark it is: in the dark their eyes burn */
  draw(id: number, kind: EnemyKind, x: number, y: number, z: number, facing: number, fire: number, glows: Glow[], isFrozen = false): void {
    const build = BUILDS[kind];
    let track = this.tracks.get(id);
    // Each starts somewhere else in its walk, or they'd march like toy soldiers.
    if (!track) this.tracks.set(id, (track = { kind, stuck: [], push: 0, hurt: 9, isFrozen, x, y, z, walked: ((id * 0.618) % 1) * build.round, facing, course: facing, straight: 0, seen: 0 }));
    track.isFrozen = isFrozen;
    const moved = Math.hypot(x - track.x, z - track.z);
    track.walked += moved;
    track.straight += moved;
    if (Math.cos(facing - track.course) < 0.95) [track.course, track.straight] = [facing, 0];
    [track.x, track.y, track.z, track.facing, track.seen] = [x, y, z, facing, this.frame];
    const step = Math.floor((track.walked / build.round) * STEPS) % STEPS;
    const body = this.steps[kind][step]!.next();
    // Struck, it lurches with the blow and catches itself.
    const jolt = track.hurt < 0.3 ? Math.sin((track.hurt / 0.3) * Math.PI) * (1 - track.hurt / 0.3) : 0;
    const [px, pz] = [Math.sin(track.push) * jolt * build.shove * 1.6, Math.cos(track.push) * jolt * build.shove * 1.6];
    const turn = track.push - facing;
    const pose = Quaternion.RotationYawPitchRoll(facing, Math.cos(turn) * jolt * build.shove * 3.2, -Math.sin(turn) * jolt * build.shove * 3.2);
    body.position.set(x + px, y, z + pz);
    body.rotationQuaternion = pose;
    body.scaling.setAll(build.size);
    for (const { spot, yaw, pitch } of track.stuck) this.arrows.drawStuck(pose, x + px, y, z + pz, spot, yaw, pitch);
    const outline = this.hidden[kind][step]!.next();
    outline.position.set(x, y + 0.14, z); // out of the water, which hides nothing
    outline.rotation.set(0, facing, 0);
    outline.scaling.setAll(build.size);
    // Gold catches the light, day and night.
    if (kind === "treasure") glows.push({ x, y: y + 0.7, z, isMagic: false, isFlame: false, seed: id, size: 1.5 });
    if (fire > 0.8) {
      const [up, forward] = build.eyes;
      glows.push({ x: x + Math.sin(facing) * forward, y: y + up, z: z + Math.cos(facing) * forward, isMagic: false, isFlame: false, seed: id, size: kind === "boss" ? 0.5 : kind === "brute" ? 0.32 : 0.22 });
    }
  }

  /** An arrow hits. @param yaw the way it flew @param sticks or went right through */
  struck(id: number, yaw: number, pitch: number, seed: number, sticks: boolean): void {
    const track = this.tracks.get(id);
    if (!track) return;
    const { chest, girth, arrows } = BUILDS[track.kind];
    track.push = yaw;
    track.hurt = 0;
    if (!sticks) return;
    const turn = yaw - track.facing + (chance(seed, 2) - 0.5) * 0.5;
    const side = (chance(seed, 3) - 0.5) * girth;
    const back = girth + 0.13; // most of the shaft stands out toward the archer
    const spot = new Vector3(
      -Math.sin(turn) * back + Math.cos(turn) * side,
      chest * (0.86 + chance(seed, 4) * 0.3) + Math.sin(pitch) * back,
      -Math.cos(turn) * back - Math.sin(turn) * side,
    );
    const it: Stuck = { spot, yaw: turn, pitch };
    track.stuck.push(it);
    this.carried.push({ all: track.stuck, it });
    if (track.stuck.length > arrows) this.breakOff(track.stuck, track.stuck[0]!);
    if (this.carried.length > MOST_STUCK) this.breakOff(this.carried[0]!.all, this.carried[0]!.it);
  }

  private breakOff(all: Stuck[], it: Stuck): void {
    all.splice(all.indexOf(it), 1);
    this.carried = this.carried.filter((c) => c.it !== it);
  }

  /** They leave with the body that carries them. */
  private drop(all: Stuck[]): void {
    this.carried = this.carried.filter((c) => c.all !== all);
  }

  /** Where it was last drawn. */
  spotOf(id: number): { x: number; y: number; z: number; kind: EnemyKind } | undefined {
    return this.tracks.get(id);
  }

  /** How high to aim at one. */
  chestOf(kind: EnemyKind): number {
    return BUILDS[kind].chest;
  }

  /** The rules took one away here. It falls where we last drew it, unless it was ice: then true, and it is gone. */
  fell(kind: EnemyKind, x: number, z: number, y: number): boolean {
    let best: number | null = null;
    let nearest = 0.6;
    for (const [id, track] of this.tracks) {
      const gap = Math.hypot(track.x - x, track.z - z);
      if (track.kind === kind && gap < nearest) [best, nearest] = [id, gap];
    }
    if (best === null) return false;
    const track = this.tracks.get(best)!;
    if (track.isFrozen) {
      this.drop(track.stuck);
      this.tracks.delete(best);
      return true;
    }
    this.fallen.push({ ...this.tracks.get(best)!, ground: y, age: 0, side: best % 2 ? 1 : -1 });
    this.tracks.delete(best);
    return false;
  }

  endFrame(seconds: number): void {
    for (const track of this.tracks.values()) track.hurt += seconds;
    for (const body of this.fallen) {
      body.age += seconds;
      const { size, fall, round, tall } = BUILDS[body.kind];
      const t = Math.min(1, body.age / fall);
      const sink = Math.max(0, (body.age - fall - LIES * 0.45) / (LIES * 0.55));
      const copy = this.steps[body.kind][Math.floor((body.walked / round) * STEPS) % STEPS]!.next();
      const lean = t * t * 1.5;
      // Behind it lies the river it came along. Just after a bend there is a bank instead, so it falls forward.
      const pose = tall
        ? Quaternion.RotationYawPitchRoll(body.facing, body.straight > tall[0] ? -lean : lean, 0)
        : Quaternion.RotationYawPitchRoll(body.facing, 0, body.side * lean);
      copy.rotationQuaternion = pose;
      copy.position.set(body.x, body.y + (body.ground - body.y) * t * t + t * (tall ? tall[1] : 0.1) - sink * 0.5, body.z); // what flew drops out of the sky
      copy.scaling.setAll(size * (1 - sink * 0.25));
      const { x, y, z } = copy.position;
      for (const { spot, yaw, pitch } of body.stuck) this.arrows.drawStuck(pose, x, y, z, spot, yaw, pitch);
    }
    this.fallen = this.fallen.filter((body) => {
      const stays = body.age < BUILDS[body.kind].fall + LIES;
      if (!stays) this.drop(body.stuck);
      return stays;
    });
    // Forget those who got through.
    this.frame += 1;
    if (this.frame % 60 === 0) for (const [id, track] of this.tracks) {
      if (track.seen >= this.frame - 5) continue;
      this.drop(track.stuck);
      this.tracks.delete(id);
    }
  }
}
