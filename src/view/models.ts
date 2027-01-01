// MODELS: small things made from plain blocks, and simple stand-ins for the towers and enemies
// until their detailed models have loaded. Kinds differ by shape first and color second.

import { Color3, Color4, Mesh, MeshBuilder, StandardMaterial, VertexBuffer, type InstancedMesh, type Scene, type ShadowGenerator } from "../core/babylon";
import type { EnemyKind, TowerKind } from "../config/gameData";

/** Blue and orange: easy to tell apart, also for color-blind players. */
export const PLAYER_COLORS = ["#2f6fe0", "#f08a24"];

type Part = [mesh: Mesh, color: string, x?: number, y?: number, z?: number, pitch?: number];

/** Many copies of one mesh, drawn in one go. Each frame: `reset`, `next` for each copy, `finish`. */
export class Copies {
  private readonly all: InstancedMesh[] = [];
  private used = 0;

  constructor(readonly mesh: Mesh, private readonly shadows?: ShadowGenerator) {
    mesh.isVisible = false;
  }

  reset(): void {
    this.used = 0;
  }

  next(): InstancedMesh {
    let copy = this.all[this.used];
    if (!copy) {
      copy = this.mesh.createInstance(`${this.mesh.name}-${this.used}`);
      copy.isPickable = false;
      copy.alwaysSelectAsActiveMesh = true;
      this.shadows?.addShadowCaster(copy);
      this.all.push(copy);
    }
    copy.isVisible = true;
    this.used += 1;
    return copy;
  }

  finish(): void {
    for (let i = this.used; i < this.all.length; i++) this.all[i]!.isVisible = false;
  }
}

export class Models {
  readonly towers: Record<TowerKind, { base: Copies; head: Copies }[]>;
  readonly enemies: Record<EnemyKind, Copies>;
  readonly shots: Record<TowerKind, Copies>;
  readonly snow: Copies;
  readonly leaf: Copies;
  readonly rain: Copies;
  readonly crumbs: Copies;
  readonly dirt: Copies;
  /** What a gun shoots. */
  readonly ball: Copies;
  readonly dot: Copies;
  readonly newDot: Copies;
  readonly ring: Copies;
  readonly chill: Copies;
  readonly barBack: Copies;
  readonly barFill: Copies;
  /** The bar of someone burning, and of someone slowed or frozen: easy to spot from far away. */
  readonly barHot: Copies;
  readonly barCold: Copies;
  /** The Warden's. */
  readonly barHero: Copies;
  /** He himself, while the detailed models aren't in. */
  readonly hero: Copies;
  /** One color per player, to see whose tower is whose. */
  readonly flags: Copies[];
  readonly pools: Copies[] = [];

  private readonly painted: StandardMaterial;

  constructor(private readonly scene: Scene, private readonly shadows: ShadowGenerator) {
    this.painted = new StandardMaterial("painted", scene);
    this.painted.specularColor = Color3.Black();

    const levels = [1, 2, 3];
    this.towers = {
      bolt: levels.map((level) => ({ base: this.base("bolt", level, "#c9b48a"), head: this.boltHead(level) })),
      cannon: levels.map((level) => ({ base: this.base("cannon", level, "#a5836b"), head: this.cannonHead(level) })),
      mage: levels.map((level) => ({ base: this.base("mage", level, "#b4b0c6"), head: this.mageHead(level) })),
      wall: levels.map((level) => ({ base: this.painted3d(`wallBase${level}`, [[this.box(1.96, 0.7, 1.96), "#8b8474", 0, 0.35]]), head: this.painted3d(`wallHead${level}`, [[this.box(0.5, 0.2, 0.5), "#9b9484", 0, 0]]) })),
    };
    this.enemies = { walker: this.walker(), runner: this.runner(), brute: this.brute(), boss: this.brute(), treasure: this.runner(), saboteur: this.walker(), flyer: this.painted3d("flyer", [[this.box(0.3, 0.25, 0.9), "#4a3f3c", 0, 0.8], [this.box(1.7, 0.06, 0.5), "#7a3b33", 0, 0.9]]) };
    this.shots = {
      bolt: this.solid("boltShot", this.sphere(0.24), "#ffd83d"),
      cannon: this.solid("cannonShot", this.sphere(0.42), "#33302e"),
      mage: this.solid("mageShot", this.sphere(0.3), "#b9c4ff"),
      wall: this.solid("wallShot", this.sphere(0.1), "#999999"),
    };
    this.flags = PLAYER_COLORS.map((color, i) => this.painted3d(`flag${i}`, [
      [this.box(0.08, 1.5, 0.08), "#f4ead2", 0, 0.75],
      [this.box(0.06, 0.36, 0.6), color, 0, 1.3, 0.32],
    ]));
    this.rain = this.solid("rain", this.box(0.018, 0.7, 0.018), "#c3d2dc");
    (this.rain.mesh.material as StandardMaterial).alpha = 0.4;
    this.leaf = this.solid("leaf", this.box(0.13, 0.015, 0.08), "#a87a38");
    this.snow = this.solid("snow", this.sphere(0.075), "#f4f8fc");
    this.crumbs = this.painted3d("crumb", [[this.box(0.05, 0.05, 0.17), "#c2b591"]]);
    this.dirt = this.painted3d("dirt", [[this.box(0.12, 0.1, 0.11), "#4d3d2b"]]);
    this.ball = this.painted3d("ball", [[this.sphere(0.26), "#2b2a2b"]]);
    this.dot = this.solid("dot", this.disc(0.13), "#fff6d6");
    this.newDot = this.solid("newDot", this.disc(0.2), "#ff9d2e");
    this.ring = this.solid("ring", this.torus(0.05), "#ff8a3c");
    this.chill = this.solid("chill", this.torus(0.22), "#49c6ff");
    this.barBack = this.solid("barBack", this.plane(), "#2a1a1a");
    this.barFill = this.solid("barFill", this.plane(), "#62e05a");
    this.barHot = this.solid("barHot", this.plane(), "#ff8a1f");
    this.barCold = this.solid("barCold", this.plane(), "#6fd0ff");
    this.barHero = this.solid("barHero", this.plane(), "#f2d36b");
    this.hero = this.painted3d("hero", [[this.box(0.5, 1.2, 0.4), "#4a6fa8", 0, 0.6], [this.sphere(0.42), "#d9dde4", 0, 1.4], [this.box(0.08, 1.3, 0.08), "#e8eef5", 0.42, 0.9]]);
  }

  // ── Towers ────────────────────────────────────────────────────────────────

  private base(kind: string, level: number, color: string): Copies {
    const height = 0.35 + level * 0.25;
    const parts: Part[] = [
      [this.box(1.84, 0.3, 1.84), "#7d7466", 0, 0.15],
      [this.box(1.5, height, 1.5), color, 0, 0.3 + height / 2],
    ];
    // Upgrades show in the outline: corner posts at level 2, taller ones at level 3.
    if (level > 1) {
      for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
        const post = 0.55 + level * 0.3;
        parts.push([this.box(0.3, post, 0.3), level === 3 ? "#f2c14e" : "#efe6d0", x * 0.72, 0.3 + post / 2, z * 0.72]);
      }
    }
    return this.painted3d(`${kind}Base${level}`, parts);
  }

  private boltHead(level: number): Copies {
    const parts: Part[] = [
      [this.cylinder(0.3, 0.3, 0.7), "#8a5a34", 0, 0.35],
      [this.box(0.28, 0.24, 1.3), "#8a5a34", 0, 0.75, 0.15],
      [this.box(0.9 + level * 0.25, 0.14, 0.18), "#e8b93a", 0, 0.8, 0.55],
      [this.cone(0.26, 0.4), "#ffe27a", 0, 0.78, 0.95, Math.PI / 2],
    ];
    if (level === 3) parts.push([this.box(1.3, 0.14, 0.18), "#e8b93a", 0, 1.02, 0.25]);
    return this.painted3d(`boltHead${level}`, parts);
  }

  private cannonHead(level: number): Copies {
    const width = 0.5 + level * 0.1;
    return this.painted3d(`cannonHead${level}`, [
      [this.sphere(1), "#55504e", 0, 0.35],
      [this.cylinder(width, width * 1.15, 1.25), "#3d3a3a", 0, 0.5, 0.5, Math.PI / 2],
      [this.cylinder(width * 1.3, width * 1.3, 0.2), "#e2702f", 0, 0.5, 1.05, Math.PI / 2],
    ]);
  }

  private mageHead(level: number): Copies {
    const size = 0.6 + level * 0.16;
    const parts: Part[] = [
      [this.cone(size, size * 1.5, 4), "#7fdcff", 0, size * 0.55 + size * 0.75],
      [this.cone(size, size * 0.55, 4), "#4fb7ec", 0, size * 0.275, 0, Math.PI],
    ];
    for (let i = 1; i < level; i++) {
      const side = i === 1 ? 0.55 : -0.55;
      parts.push([this.cone(0.3, 0.7, 4), "#c6f3ff", side, 0.45, side]);
    }
    return this.painted3d(`mageHead${level}`, parts);
  }

  // ── Enemies ───────────────────────────────────────────────────────────────

  private walker(): Copies {
    return this.painted3d("walker", [
      [this.cylinder(0.42, 0.6, 0.6), "#c84b5b", 0, 0.38],
      [this.sphere(0.46), "#e87b84", 0, 0.82],
      [this.box(0.09, 0.09, 0.06), "#ffffff", -0.1, 0.86, 0.21],
      [this.box(0.09, 0.09, 0.06), "#ffffff", 0.1, 0.86, 0.21],
    ]);
  }

  private runner(): Copies {
    return this.painted3d("runner", [
      [this.cone(0.46, 0.95), "#8b4fd0", 0, 0.32, 0, Math.PI / 2],
      [this.box(0.07, 0.36, 0.4), "#c79cff", 0, 0.6, -0.2],
      [this.box(0.16, 0.07, 0.07), "#ffffff", 0, 0.45, 0.16],
    ]);
  }

  private brute(): Copies {
    return this.painted3d("brute", [
      [this.box(0.95, 0.85, 0.7), "#4e6b3a", 0, 0.65],
      [this.box(0.42, 0.36, 0.4), "#6f9450", 0, 1.2, 0.12],
      [this.box(0.28, 0.75, 0.34), "#6f9450", -0.62, 0.6, 0.1],
      [this.box(0.28, 0.75, 0.34), "#6f9450", 0.62, 0.6, 0.1],
      [this.cone(0.14, 0.3), "#fff3d6", -0.16, 1.48, 0.12],
      [this.cone(0.14, 0.3), "#fff3d6", 0.16, 1.48, 0.12],
    ]);
  }

  // ── Building blocks ───────────────────────────────────────────────────────

  private readonly box = (width: number, height: number, depth: number) =>
    MeshBuilder.CreateBox("p", { width, height, depth }, this.scene);
  private readonly sphere = (diameter: number) => MeshBuilder.CreateSphere("p", { diameter, segments: 5 }, this.scene);
  private readonly cylinder = (diameterTop: number, diameterBottom: number, height: number) =>
    MeshBuilder.CreateCylinder("p", { diameterTop, diameterBottom, height, tessellation: 10 }, this.scene);
  private readonly cone = (diameterBottom: number, height: number, tessellation = 8) =>
    MeshBuilder.CreateCylinder("p", { diameterTop: 0, diameterBottom, height, tessellation }, this.scene);
  private readonly plane = () => MeshBuilder.CreatePlane("p", { size: 1 }, this.scene);
  private disc(radius: number): Mesh {
    const disc = MeshBuilder.CreateDisc("p", { radius, tessellation: 12 }, this.scene);
    disc.rotation.x = Math.PI / 2;
    return disc;
  }
  private readonly torus = (thickness: number) =>
    MeshBuilder.CreateTorus("p", { diameter: 2, thickness, tessellation: 28 }, this.scene);

  /** Glues parts into one mesh, with the colors painted onto the corners: one material for everything. */
  private painted3d(name: string, parts: Part[]): Copies {
    for (const [mesh, color, x = 0, y = 0, z = 0, pitch = 0] of parts) {
      mesh.position.set(x, y, z);
      mesh.rotation.x = pitch;
      mesh.convertToFlatShadedMesh();
      const { r, g, b } = Color3.FromHexString(color);
      const paint = new Color4(r, g, b, 1).asArray();
      mesh.setVerticesData(VertexBuffer.ColorKind, Array.from({ length: mesh.getTotalVertices() }, () => paint).flat());
    }
    const merged = Mesh.MergeMeshes(parts.map((p) => p[0]), true)!;
    merged.name = name;
    merged.material = this.painted;
    return this.pool(new Copies(merged, this.shadows));
  }

  /** One flat, unlit color. */
  private solid(name: string, mesh: Mesh, color: string): Copies {
    mesh.bakeCurrentTransformIntoVertices();
    mesh.name = name;
    const material = new StandardMaterial(name, this.scene);
    material.disableLighting = true;
    material.emissiveColor = Color3.FromHexString(color);
    material.backFaceCulling = false;
    mesh.material = material;
    return this.pool(new Copies(mesh));
  }

  private pool(copies: Copies): Copies {
    this.pools.push(copies);
    return copies;
  }
}
