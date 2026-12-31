// HEROES: how the four of them look and move. Each has a set of still poses (art/build_warden.py,
// art/build_heroes.py), and those with a blade leave a trail when they strike.

import { Color3, Mesh, VertexData, type Scene, type StandardMaterial } from "../core/babylon";
import { HERO, HERO_IDS, HEROES, type HeroId } from "../config/gameData";
import type { Hero, Sim } from "../sim/sim";
import { LAYER } from "./enemyArt";
import type { ModelFiles } from "./modelFiles";
import type { Copies } from "./models";
import type { Glow } from "./towerArt";

type Pose = "rest" | "run0" | "run1" | "run2" | "run3" | "raise" | "strike" | "fallen" | "draw" | "loose" | "cast";
const RUN: Pose[] = ["run0", "run1", "run2", "run3"];

/** Stands for your hero where a tower's number is expected. */
export const HERO_ID = -1;

interface Look {
  /** Names of the model files, their picture, and the picture of its folds. */
  figure: string;
  paint: string;
  relief: string;
  poses: Pose[];
  size: number;
}
const BLADE: Pose[] = ["rest", ...RUN, "raise", "strike", "fallen"];
const LOOKS: Record<HeroId, Look> = {
  warden: { figure: "knight", paint: "knight", relief: "knight", poses: BLADE, size: 0.8 },
  captain: { figure: "captain", paint: "captain", relief: "knight", poses: BLADE, size: 0.8 },
  huntress: { figure: "huntress", paint: "huntress", relief: "archer", poses: ["rest", ...RUN, "draw", "loose"], size: 0.86 },
  runekeeper: { figure: "runekeeper", paint: "runekeeper", relief: "elf-mage", poses: ["rest", ...RUN, "cast"], size: 0.84 },
};

/** Cells per full round of their run. */
const ROUND = 1.1;
/** Where the health bar floats. */
export const HERO_BAR = 2.15;
/** Seconds the trail of a blow hangs in the air. */
const TRAIL = 0.24;

export type Figures = Record<HeroId, Partial<Record<Pose, Copies>>>;

/** The poses of all four, shared by everyone who picks the same hero. */
export function loadFigures(files: ModelFiles, cloth: StandardMaterial): Figures {
  return Object.fromEntries(HERO_IDS.map((id) => {
    const { figure, paint, relief, poses } = LOOKS[id];
    const wear = files.wearing(paint, relief);
    wear.emissiveColor = cloth.emissiveColor; // the same light as everybody else
    return [id, Object.fromEntries(poses.map((pose) => {
      const copies = files.model(`${figure}-${pose}`, wear, true);
      copies.mesh.renderingGroupId = LAYER.enemies; // or the outline of an enemy behind them would show through
      return [pose, copies];
    }))];
  })) as Figures;
}

export class HeroArt {
  private readonly trail: Mesh;
  private readonly trailPaint: StandardMaterial;
  private readonly ring: Mesh;
  private facing = 0;
  private walked = 0;
  /** Where they were last drawn. */
  readonly spot = { x: 0, y: 0, z: 0 };
  /** Seconds since the last blow or shot. */
  private since = 9;
  private lastWait = 0;
  private isSweep = false;
  private aim = 0;
  /** Seconds since they rose again. */
  private risen = 9;

  constructor(scene: Scene, files: ModelFiles, private readonly figures: Figures) {
    const paint = (this.trailPaint = files.material("trail"));
    paint.disableLighting = true;
    paint.emissiveColor = Color3.FromHexString("#9fd4ff");
    paint.alphaMode = 1;
    paint.alpha = 0.99;
    paint.disableDepthWrite = true;
    paint.backFaceCulling = false;
    this.trail = crescent(scene, paint, 2.5);
    this.ring = crescent(scene, paint, Math.PI * 2);
  }

  clear(): void {
    [this.since, this.risen, this.walked, this.lastWait] = [9, 9, 0, 0];
    this.trail.isVisible = this.ring.isVisible = false;
  }

  /** @param yaw the way they strike */
  struck(isSweep: boolean, yaw: number): void {
    [this.since, this.isSweep, this.aim] = [0, isSweep, yaw];
  }

  rose(): void {
    this.risen = 0;
  }

  /** @param home the way they look when nobody comes @param wanted toward the opponent, if there is one */
  draw(sim: Sim, hero: Hero, x: number, y: number, z: number, wanted: number | null, home: number, seconds: number, glows: Glow[]): void {
    const isArcher = HEROES[hero.id].shot !== undefined;
    const { cooldown } = sim.heroStats(hero);
    if (isArcher && hero.wait > this.lastWait) [this.since, this.isSweep, this.aim] = [0, false, wanted ?? this.facing];
    this.lastWait = hero.wait;
    const moved = Math.hypot(x - this.spot.x, z - this.spot.z);
    const isRunning = Math.abs(hero.x - hero.lastX) + Math.abs(hero.y - hero.lastY) > 20;
    const way = this.since < 0.3 ? this.aim : isRunning && moved > 1e-4 ? Math.atan2(x - this.spot.x, z - this.spot.z) : wanted ?? home;
    this.walked += moved;
    Object.assign(this.spot, { x, y, z });
    this.since += seconds;
    this.risen += seconds;
    const gap = Math.atan2(Math.sin(way - this.facing), Math.cos(way - this.facing));
    this.facing += gap * Math.min(1, seconds * (this.since < 0.3 ? 30 : 12));

    const isReady = wanted !== null && hero.wait < cooldown * 0.6;
    const pose: Pose = hero.down > 0 ? "fallen"
      : this.since < 0.28 ? (hero.id === "huntress" ? "loose" : isArcher ? "cast" : "strike")
      : isRunning ? RUN[Math.floor((this.walked / ROUND) * 4) % 4]!
      : isReady && hero.id === "huntress" ? "draw"
      : isReady && !isArcher ? "raise"
      : "rest";
    const body = this.figures[hero.id][pose]!.next();
    // A sweep takes them once around.
    const spin = this.isSweep && this.since < 0.3 ? (this.since / 0.3) * Math.PI * 2 : 0;
    body.position.set(x, y, z);
    body.rotation.set(0, this.facing - spin, 0);
    body.scaling.setAll(LOOKS[hero.id].size);

    const t = isArcher && !this.isSweep ? 1 : this.since / (this.isSweep ? TRAIL * 1.5 : TRAIL);
    for (const mesh of [this.trail, this.ring]) mesh.isVisible = t < 1 && (mesh === this.ring) === this.isSweep;
    if (t < 1) {
      const mesh = this.isSweep ? this.ring : this.trail;
      const reach = this.isSweep ? (HERO.sweep / 1000) * (0.75 + 0.35 * t) : 1.36 + 0.12 * t;
      mesh.position.set(x, Math.max(y + 0.72, 0.18), z); // above the banks of the river
      mesh.rotation.set(this.isSweep ? 0 : 0.22, this.facing + (this.isSweep ? -spin : 0.5 - t * 0.9), this.isSweep ? 0 : 0.18);
      mesh.scaling.set(reach, 1, reach);
      this.trailPaint.emissiveColor = Color3.FromHexString(hero.id === "captain" ? "#ffd9a0" : "#a8d8ff").scale((1 - t) * 1.7);
      glows.push({ x, y: y + 0.8, z, isMagic: hero.id !== "captain", isFlame: false, seed: 77, size: (this.isSweep ? 3.4 : 1.6) * (1 - t) });
    }
    // The crystal lifts them up again.
    if (this.risen < 0.8) glows.push({ x, y: y + 0.7, z, isMagic: true, isFlame: false, seed: 78, size: 4 * (1 - this.risen / 0.8) });
  }

  /** Where arrows and spells leave from. */
  hand(): { x: number; y: number; z: number } {
    const { x, y, z } = this.spot;
    return { x: x + Math.sin(this.facing) * 0.4, y: y + 1.25, z: z + Math.cos(this.facing) * 0.4 };
  }

  /** Leaves the picture when there are fewer heroes than before. */
  hide(): void {
    this.trail.isVisible = this.ring.isVisible = false;
  }
}

/** A curved, soft streak in the ground plane, bright at its outer edge and fading at both ends. Radius 1. */
function crescent(scene: Scene, paint: StandardMaterial, wide: number): Mesh {
  const mesh = new Mesh("trail", scene);
  const data = new VertexData();
  const [positions, colors, indices, normals]: [number[], number[], number[], number[]] = [[], [], [], []];
  const steps = 36;
  const rows = [[0.5, 0], [0.82, 0.35], [0.96, 1], [1.02, 0]] as const;
  const isRing = wide > 6;
  for (let i = 0; i <= steps; i++) {
    const angle = (i / steps - 0.5) * wide;
    const fade = isRing ? 1 : Math.sin((i / steps) * Math.PI) ** 0.8 * (0.35 + (0.65 * i) / steps);
    for (const [r, light] of rows) {
      positions.push(Math.sin(angle) * r, 0, Math.cos(angle) * r);
      normals.push(0, 1, 0);
      const k = light * fade;
      colors.push(k, k, k, 1);
    }
  }
  for (let i = 0; i < steps; i++) for (let r = 0; r < rows.length - 1; r++) {
    const a = i * rows.length + r;
    const b = a + rows.length;
    indices.push(a, a + 1, b + 1, a, b + 1, b);
  }
  Object.assign(data, { positions, colors, indices, normals });
  data.applyToMesh(mesh);
  mesh.material = paint;
  mesh.renderingGroupId = LAYER.glow;
  mesh.isPickable = false;
  mesh.isVisible = false;
  mesh.alwaysSelectAsActiveMesh = true;
  return mesh;
}
