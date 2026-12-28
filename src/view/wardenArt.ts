// THE WARDEN: the knight in lion armor who guards the crystal. Eight poses (art/build_warden.py), and the trail his sword leaves.

import { Color3, Mesh, VertexData, type Scene, type StandardMaterial } from "../core/babylon";
import { WARDEN } from "../config/gameData";
import type { Sim } from "../sim/sim";
import { LAYER } from "./enemyArt";
import type { ModelFiles } from "./modelFiles";
import type { Copies } from "./models";
import type { Glow } from "./towerArt";

type Pose = "rest" | "run0" | "run1" | "run2" | "run3" | "raise" | "strike" | "fallen";
const POSES: Pose[] = ["rest", "run0", "run1", "run2", "run3", "raise", "strike", "fallen"];

/** Stands for the Warden where a tower's number is expected. */
export const WARDEN_ID = -1;

/** A head taller than the raiders. */
const SIZE = 0.8;
/** Cells per full round of his run. */
const ROUND = 1.1;
/** Where the health bar floats. */
export const WARDEN_BAR = 2.15;
/** Seconds the trail of a blow hangs in the air. */
const TRAIL = 0.24;

export class WardenArt {
  private readonly poses: Record<Pose, Copies>;
  private readonly trail: Mesh;
  private readonly trailPaint: StandardMaterial;
  private readonly ring: Mesh;
  private facing = 0;
  private walked = 0;
  /** Where he was last drawn. */
  readonly spot = { x: 0, y: 0, z: 0 };
  /** Seconds since his last blow. */
  private since = 9;
  private isSweep = false;
  private aim = 0;
  /** Seconds since he rose again. */
  private risen = 9;

  constructor(scene: Scene, files: ModelFiles, cloth: StandardMaterial) {
    const armor = files.wearing("knight", "knight");
    armor.emissiveColor = cloth.emissiveColor; // the same light as everybody else
    this.poses = Object.fromEntries(POSES.map((pose) => {
      const copies = files.model(`knight-${pose}`, armor, true);
      copies.mesh.renderingGroupId = LAYER.enemies; // or the outline of an enemy behind him would show through him
      return [pose, copies];
    })) as Record<Pose, Copies>;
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
    [this.since, this.risen, this.walked] = [9, 9, 0];
  }

  /** @param yaw the way he strikes */
  struck(isSweep: boolean, yaw: number): void {
    [this.since, this.isSweep, this.aim] = [0, isSweep, yaw];
  }

  rose(): void {
    this.risen = 0;
  }

  /** @param home the way he looks when nobody comes @param wanted toward his opponent, if he has one */
  draw(sim: Sim, x: number, y: number, z: number, wanted: number | null, home: number, seconds: number, glows: Glow[]): void {
    const { warden } = sim;
    const moved = Math.hypot(x - this.spot.x, z - this.spot.z);
    const isRunning = Math.abs(warden.x - warden.lastX) + Math.abs(warden.y - warden.lastY) > 20;
    const way = this.since < 0.3 ? this.aim : isRunning && moved > 1e-4 ? Math.atan2(x - this.spot.x, z - this.spot.z) : wanted ?? home;
    this.walked += moved;
    Object.assign(this.spot, { x, y, z });
    this.since += seconds;
    this.risen += seconds;
    const gap = Math.atan2(Math.sin(way - this.facing), Math.cos(way - this.facing));
    this.facing += gap * Math.min(1, seconds * (this.since < 0.3 ? 30 : 12));

    const pose: Pose = warden.down > 0 ? "fallen"
      : this.since < 0.28 ? "strike"
      : isRunning ? POSES[1 + (Math.floor((this.walked / ROUND) * 4) % 4)]!
      : wanted !== null && warden.wait < WARDEN.cooldown * 0.6 ? "raise"
      : "rest";
    const body = this.poses[pose].next();
    // A sweep takes him once around.
    const spin = this.isSweep && this.since < 0.3 ? (this.since / 0.3) * Math.PI * 2 : 0;
    body.position.set(x, y, z);
    body.rotation.set(0, this.facing - spin, 0);
    body.scaling.setAll(SIZE);

    const t = this.since / (this.isSweep ? TRAIL * 1.5 : TRAIL);
    for (const mesh of [this.trail, this.ring]) mesh.isVisible = t < 1 && (mesh === this.ring) === this.isSweep;
    if (t < 1) {
      const mesh = this.isSweep ? this.ring : this.trail;
      const reach = this.isSweep ? (WARDEN.sweep / 1000) * (0.75 + 0.35 * t) : 1.36 + 0.12 * t;
      mesh.position.set(x, Math.max(y + 0.72, 0.18), z); // above the banks of the river
      mesh.rotation.set(this.isSweep ? 0 : 0.22, this.facing + (this.isSweep ? -spin : 0.5 - t * 0.9), this.isSweep ? 0 : 0.18);
      mesh.scaling.set(reach, 1, reach);
      this.trailPaint.emissiveColor = Color3.FromHexString("#a8d8ff").scale((1 - t) * 1.7);
      glows.push({ x, y: y + 0.8, z, isMagic: true, isFlame: false, seed: 77, size: (this.isSweep ? 3.4 : 1.6) * (1 - t) });
    }
    // The crystal lifts him up again.
    if (this.risen < 0.8) glows.push({ x, y: y + 0.7, z, isMagic: true, isFlame: false, seed: 78, size: 4 * (1 - this.risen / 0.8) });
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
