// SPELLS: what the mages throw, what it does to the ground, and what it does to whoever it hits.
//
// Nothing here glows for its own sake: fire leaves soot, ice leaves mist and splinters, and
// lightning is gone before you can look at it. Everything has a limit, so a full field stays light.

import { Color3, Color4, DynamicTexture, Mesh, MeshBuilder, StandardMaterial, Vector3, VertexBuffer, type Scene } from "../core/babylon";
import { CELL, statsOf, type EnemyKind } from "../config/gameData";
import type { Enemy, Fire, Shot } from "../sim/sim";
import { chance } from "./arrows";
import { BUILDS, LAYER } from "./enemyArt";
import type { ModelFiles } from "./modelFiles";
import type { Copies } from "./models";
import type { Smoke } from "./smoke";
import type { Glow, TowerArt } from "./towerArt";

const ADD = 1;
const [SOOT, ASH, MIST, STEAM, STORMY] = ["#2e2925", "#5a5048", "#c4e6f5", "#dfe8ec", "#3d4552"].map((hex) => Color3.FromHexString(hex)) as [Color3, Color3, Color3, Color3, Color3];
/** The color of a bolt's core and of the air around it. */
const CORE = [0.92, 0.95, 1] as const;
const AIR = [0.24, 0.32, 0.85] as const;
const ARCANE = [0.42, 0.46, 0.85] as const;

/** Most of each per frame. More can't be told apart anyway. */
const MOST = { flames: 110, bolts: 520, splinters: 170, scorches: 26 };

interface Strike {
  /** From one to the next. */
  path: Vector3[];
  power: number;
  age: number;
  life: number;
  seed: number;
}

interface Shardfly {
  x: number;
  y: number;
  z: number;
  dx: number;
  dy: number;
  dz: number;
  size: number;
  age: number;
}

interface Scorch {
  x: number;
  z: number;
  size: number;
  age: number;
}

const isHound = (kind: EnemyKind) => kind === "runner" || kind === "treasure";

export class Spells {
  private readonly bolt: Copies;
  private readonly scorch: Copies;
  private readonly icicle: Copies;
  private readonly splinter: Copies;
  private readonly casing: Copies;
  private readonly rock: Copies;
  private readonly cloud: Copies;
  private strikes: Strike[] = [];
  private flying: Shardfly[] = [];
  private scorches: Scorch[] = [];
  /** Bursts of flame: where, how big, how old. */
  /** How high the ground is here: the river lies lower than its banks. Set per map. */
  groundAt: (x: number, z: number) => number = () => 0;
  private blazes: { x: number; y: number; z: number; size: number; age: number; isLow: boolean }[] = [];
  /** Ice that shoots out of the ground where a spear lands. */
  private spikes: { x: number; y: number; z: number; reach: number; age: number }[] = [];
  private used = { flames: 0, bolts: 0, splinters: 0 };
  private time = 0;
  private thick = 1;
  private yaw = 0;
  private isPuffing = false;

  constructor(scene: Scene, files: ModelFiles, cloth: StandardMaterial, private readonly smoke: Smoke, private readonly towers: TowerArt) {
    // Lightning: soft across, bright in the middle, on two crossed planes so it shows from every side.
    const line = new DynamicTexture("bolt", { width: 32, height: 4 }, scene, true);
    const pen = line.getContext() as CanvasRenderingContext2D;
    const across = pen.createLinearGradient(0, 0, 32, 0);
    for (const [at, light] of [[0, 0], [0.3, 40], [0.44, 170], [0.5, 255], [0.56, 170], [0.7, 40], [1, 0]] as const) across.addColorStop(at, `rgb(${light},${light},${light})`);
    pen.fillStyle = across;
    pen.fillRect(0, 0, 32, 4);
    line.update();
    const glowing = files.material("lightning");
    glowing.disableLighting = true;
    glowing.emissiveTexture = line;
    glowing.diffuseColor = Color3.Black();
    glowing.alphaMode = ADD;
    glowing.alpha = 0.99;
    glowing.disableDepthWrite = true;
    glowing.backFaceCulling = false;
    const planes = [0, Math.PI / 2].map((roll) => {
      const plane = MeshBuilder.CreatePlane("p", { size: 1 }, scene);
      plane.rotation.set(Math.PI / 2, 0, 0);
      plane.bakeCurrentTransformIntoVertices();
      plane.rotation.set(0, 0, roll);
      return plane;
    });
    this.bolt = this.tinted(files, Mesh.MergeMeshes(planes, true)!, "bolt", glowing);
    this.bolt.mesh.renderingGroupId = LAYER.glow;

    this.scorch = this.tinted(files, MeshBuilder.CreateGround("scorch", { width: 1, height: 1 }, scene), "scorch", this.stain(scene, files));
    const puff = this.smoke.pool.mesh.material as StandardMaterial;
    this.cloud = this.tinted(files, MeshBuilder.CreatePlane("cloud", { size: 1 }, scene), "cloud", puff);
    this.cloud.mesh.renderingGroupId = LAYER.glow;

    const { ice } = towers;
    this.icicle = files.model("icicle", ice, false);
    this.splinter = files.model("splinter", ice, false);
    const clear = files.material("casing");
    clear.diffuseColor = Color3.FromHexString("#b9dcec");
    clear.emissiveColor = Color3.FromHexString("#27465a");
    clear.alpha = 0.55;
    this.casing = files.model("shard", clear, false);
    this.casing.mesh.renderingGroupId = LAYER.enemies;
    this.rock = files.model("rock", cloth, true);
    this.rock.mesh.renderingGroupId = LAYER.enemies; // or the outlines of hidden enemies would show through it
  }

  /** A shape whose copies each have a color of their own. */
  private tinted(files: ModelFiles, mesh: Mesh, name: string, material: StandardMaterial): Copies {
    mesh.name = name;
    mesh.material = material;
    mesh.hasVertexAlpha = true;
    mesh.registerInstancedBuffer(VertexBuffer.ColorKind, 4);
    mesh.instancedBuffers.color = new Color4(1, 1, 1, 1);
    return files.plain(mesh);
  }

  /** Burnt ground: ragged, darkest in the middle. */
  private stain(scene: Scene, files: ModelFiles): StandardMaterial {
    const texture = new DynamicTexture("scorch", 128, scene, true);
    const pen = texture.getContext() as CanvasRenderingContext2D;
    for (let i = 0; i < 46; i++) {
      const angle = chance(i) * Math.PI * 2;
      const far = Math.sqrt(chance(i, 1)) * 40;
      const [x, y, r] = [64 + Math.cos(angle) * far, 64 + Math.sin(angle) * far, 10 + chance(i, 2) * 13];
      const fill = pen.createRadialGradient(x, y, 0, x, y, r);
      fill.addColorStop(0, "rgba(255,255,255,0.32)");
      fill.addColorStop(1, "rgba(255,255,255,0)");
      pen.fillStyle = fill;
      pen.fillRect(0, 0, 128, 128);
    }
    texture.update();
    texture.hasAlpha = true;
    const material = files.material("scorch");
    material.diffuseTexture = texture;
    material.useAlphaFromDiffuseTexture = true;
    material.disableDepthWrite = true;
    return material;
  }

  clear(): void {
    this.strikes = [];
    this.flying = [];
    this.scorches = [];
    this.blazes = [];
    this.spikes = [];
  }

  beginFrame(time: number, distance: number, yaw: number, isPuffing: boolean): void {
    this.time = time;
    this.yaw = yaw;
    this.isPuffing = isPuffing;
    this.thick = Math.min(2.6, Math.max(1, distance / 14));
    this.used = { flames: 0, bolts: 0, splinters: 0 };
  }

  // ── Building blocks ───────────────────────────────────────────────────────

  flame(x: number, y: number, z: number, size: number, seed: number, isLow = false): void {
    if (this.used.flames++ < MOST.flames) this.towers.glows.push({ x, y, z, isMagic: false, isFlame: true, seed, size, isLow, glare: 0.6 } satisfies Glow);
  }

  private shine(x: number, y: number, z: number, size: number, seed = 0): void {
    this.towers.glows.push({ x, y, z, isMagic: true, isFlame: false, seed, size });
  }

  private piece(a: Vector3, b: Vector3, width: number, color: readonly [number, number, number], light: number): void {
    if (this.used.bolts++ >= MOST.bolts) return;
    const way = b.subtract(a);
    const copy = this.bolt.next();
    copy.position.copyFrom(a.add(b).scaleInPlace(0.5));
    copy.rotation.set(-Math.atan2(way.y, Math.hypot(way.x, way.z)), Math.atan2(way.x, way.z), 0);
    copy.scaling.set(width * this.thick, width * this.thick, way.length() * 1.04);
    (copy.instancedBuffers.color as Color4) = new Color4(color[0] * light, color[1] * light, color[2] * light, 1);
  }

  /** One crooked leg of lightning. Its shape changes with `seed`. */
  private zigzag(a: Vector3, b: Vector3, power: number, light: number, seed: number, forks: number): void {
    const long = Vector3.Distance(a, b);
    const steps = Math.min(14, Math.max(3, Math.round(long / 0.3)));
    let last = a;
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const at = Vector3.Lerp(a, b, t);
      if (i < steps) {
        // Wildest halfway, and it always arrives.
        const wild = Math.min(0.28, long * 0.09) * Math.sin(t * Math.PI) ** 0.5;
        at.x += (chance(seed, i) - 0.5) * 2 * wild;
        at.y += (chance(seed, i + 40) - 0.5) * 1.6 * wild;
        at.z += (chance(seed, i + 80) - 0.5) * 2 * wild;
      }
      this.piece(last, at, 0.34 * power, AIR, light * 0.75);
      this.piece(last, at, 0.085 * power, CORE, light);
      if (forks > 0 && i < steps && chance(seed, i + 120) < forks) {
        const out = new Vector3(chance(seed, i + 160) - 0.5, chance(seed, i + 200) * -0.5, chance(seed, i + 240) - 0.5).scaleInPlace(0.9 + power * 0.5);
        const mid = at.add(out.scale(0.5)).addInPlaceFromFloats(0.06, 0.05, -0.06);
        this.piece(at, mid, 0.06 * power, CORE, light * 0.6);
        this.piece(mid, at.add(out), 0.045 * power, CORE, light * 0.35);
      }
      last = at;
    }
  }

  private shardAt(x: number, y: number, z: number, pitch: number, yaw: number, roll: number, size: number): void {
    if (this.used.splinters++ >= MOST.splinters) return;
    const copy = this.splinter.next();
    copy.position.set(x, y, z);
    copy.rotation.set(pitch, yaw, roll);
    copy.scaling.set(size * 0.85, size * 1.1, size * 0.85);
  }

  // ── In the air ────────────────────────────────────────────────────────────

  /** @param t how far along it is, 0 to 1 */
  drawShot(shot: Shot, t: number, from: Vector3, to: Vector3): void {
    const { path, level, id, isGreat } = shot;
    const at = (u: number, rise: number) => {
      const p = Vector3.Lerp(from, to, u);
      p.y += Math.sin(u * Math.PI) * rise;
      return p;
    };
    if (path === "storm") {
      // The small ones are over in an instant. The great one gathers first.
      if (isGreat) this.shine(from.x, from.y, from.z, 1.5 + t * 3, id);
      return;
    }
    if (path === "fire" && isGreat) return this.drawMeteor(to, t, id);
    if (path === "fire") {
      const size = 0.6 + level * 0.16;
      const long = Vector3.Distance(from, to);
      for (let i = 0; i < 4; i++) {
        const p = at(Math.max(0, t - (i * 0.17) / long), 0.35);
        this.flame(p.x, p.y - 0.12, p.z, size * (1 - i * 0.2), id + i * 1.7);
      }
      const p = at(t, 0.35);
      if (this.isPuffing) this.smoke.add({ x: p.x, y: p.y, z: p.z, dx: 0, dy: 0.25, dz: 0, size: 0.14, grow: 0.3, life: 0.55, color: SOOT, alpha: 0.5 });
      return;
    }
    if (path === "ice") {
      const yaw = Math.atan2(to.x - from.x, to.z - from.z);
      const pitch = Math.atan2(from.y - to.y, Math.hypot(to.x - from.x, to.z - from.z));
      for (let i = 0; i < level - 1; i++) {
        // One after another, side by side, together at the end.
        const u = Math.min(1, Math.max(0, t * 1.15 - i * 0.07));
        const p = at(u, 0.2);
        const side = (i - (level - 2) / 2) * 0.24 * (1 - u);
        const spear = this.icicle.next();
        spear.position.set(p.x + Math.cos(yaw) * side, p.y, p.z - Math.sin(yaw) * side);
        spear.rotation.set(pitch - Math.cos(u * Math.PI) * 0.15, yaw, u * 9 + i);
        spear.scaling.setAll((0.85 + level * 0.09) * (1 + (this.thick - 1) * 0.3));
      }
      const p = at(t, 0.2);
      this.shine(p.x, p.y, p.z, 0.75, id);
      if (this.isPuffing) this.smoke.add({ x: p.x, y: p.y, z: p.z, dx: 0, dy: -0.15, dz: 0, size: 0.12, grow: 0.28, life: 0.5, color: MIST, alpha: 0.35 });
      return;
    }
    // Before it has an element: a small cold spark on a thread of light.
    const p = at(t, 0.12);
    this.shine(p.x, p.y, p.z, 0.95, id);
    let last = p;
    for (let i = 1; i <= 4; i++) {
      const next = at(Math.max(0, t - i * 0.05), 0.12);
      if (Vector3.DistanceSquared(last, next) < 1e-4) break;
      this.piece(last, next, 0.1, ARCANE, 0.9 - i * 0.2);
      last = next;
    }
  }

  private drawMeteor(to: Vector3, t: number, id: number): void {
    const turn = chance(id) * 1.2 - 0.6;
    const from = to.add(new Vector3(-3.4 * Math.cos(turn), 10, 2.6 + turn));
    const speed = t * t * 0.45 + t * 0.55; // it gains speed
    const at = (u: number) => Vector3.Lerp(from, to, u);
    const p = at(speed);
    const rock = this.rock.next();
    rock.position.copyFrom(p);
    rock.rotation.set(this.time * 5, id, this.time * 3);
    rock.scaling.setAll(1.15);
    for (let i = 0; i < 8; i++) {
      const q = at(Math.max(0, speed - i * 0.032));
      this.flame(q.x + (chance(id, i) - 0.5) * 0.25, q.y, q.z, 2.1 - i * 0.2, id + i);
    }
    if (this.isPuffing) this.smoke.add({ x: p.x, y: p.y + 0.3, z: p.z, dx: 0.3, dy: 0.3, dz: 0, size: 0.5, grow: 0.9, life: 1.1, color: SOOT, alpha: 0.6 });
    // Its shadow of light on the ground says where to look.
    this.towers.glows.push({ x: to.x, y: to.y - 0.2, z: to.z, isMagic: false, isFlame: false, seed: id, size: 0.6 + t * 1.6, isLow: true });
  }

  // ── Landing ───────────────────────────────────────────────────────────────

  landFire(x: number, y: number, z: number, level: number): void {
    this.blazes.push({ x, y, z, size: 0.65 + level * 0.17, age: 0, isLow: false });
    for (let i = 0; i < 3; i++) {
      const angle = i * 2.1 + x * 3;
      this.smoke.add({ x, y: y + 0.4, z, dx: Math.cos(angle) * 0.8, dy: 0.75, dz: Math.sin(angle) * 0.8, size: 0.25, grow: 0.6, life: 0.8, color: i ? SOOT : ASH, alpha: 0.55 });
    }
  }

  landMeteor(x: number, y: number, z: number, reach: number): void {
    for (let i = 0; i < 7; i++) {
      const angle = i * 0.9;
      const far = i === 0 ? 0 : reach * 0.45;
      const [bx, bz] = [x + Math.cos(angle) * far, z + Math.sin(angle) * far];
      this.blazes.push({ x: bx, y: i ? this.groundAt(bx, bz) + 0.1 : y + 0.1, z: bz, size: i ? 1.3 : 2.4, age: i * -0.02, isLow: true });
    }
  }

  /** Only on land: the river closes over everything. */
  addScorch(x: number, z: number, size: number): void {
    if (this.scorches.length >= MOST.scorches) this.scorches.shift();
    this.scorches.push({ x, z, size, age: 0 });
  }

  landIce(x: number, y: number, z: number, reach: number): void {
    this.spikes.push({ x, y, z, reach, age: 0 });
    for (let i = 0; i < 3; i++) {
      const angle = i * 2.1 + z * 3;
      this.smoke.add({ x, y: y + 0.2, z, dx: Math.cos(angle) * reach * 2, dy: 0.08, dz: Math.sin(angle) * reach * 2, size: 0.3, grow: 0.6, life: 0.7, color: MIST, alpha: 0.4 });
    }
  }

  /** Ice around an enemy flies apart. */
  burst(x: number, y: number, z: number): void {
    for (let i = 0; i < 12; i++) {
      const angle = i * 0.524 + x;
      const push = 2.2 + chance(i, 7) * 2.6;
      this.flying.push({ x, y: y + 0.5, z, dx: Math.cos(angle) * push, dy: 1.6 + chance(i, 8) * 2.8, dz: Math.sin(angle) * push, size: 0.9 + chance(i, 9) * 1.1, age: 0 });
    }
    for (let i = 0; i < 4; i++) {
      const angle = i * 1.57 + z;
      this.smoke.add({ x, y: y + 0.4, z, dx: Math.cos(angle) * 3, dy: 0.2, dz: Math.sin(angle) * 3, size: 0.35, grow: 0.8, life: 0.6, color: STEAM, alpha: 0.5 });
    }
  }

  strike(path: Vector3[], power: number, isGreat: boolean): void {
    if (path.length > 1) this.strikes.push({ path, power, age: 0, life: isGreat ? 0.45 : 0.26, seed: Math.floor(path[0]!.x * 97 + this.time * 131) });
  }

  // ── What enemies suffer ───────────────────────────────────────────────────

  drawSuffering(enemy: Enemy, x: number, y: number, z: number, facing: number): void {
    const { id, kind } = enemy;
    const { chest, girth, bar } = BUILDS[kind];
    const seed = id * 3.7;
    if (enemy.burnTicks > 0) {
      // One tall flame at its shoulders and smaller ones on the side you see, or the body hides them.
      const isBig = kind === "brute" || kind === "boss";
      const big = isBig ? 1.75 : 1.25;
      this.flame(x - Math.sin(this.yaw) * (girth + 0.1), y + chest * 0.95, z - Math.cos(this.yaw) * (girth + 0.1), big + 0.2 * Math.sin(this.time * 7 + seed), seed);
      const count = isBig ? 2 : 1;
      for (let i = 0; i < count; i++) {
        const side = (count === 1 ? 0.5 : i * 2 - 1) * girth;
        const near = girth + 0.22;
        this.flame(x + Math.cos(this.yaw) * side - Math.sin(this.yaw) * near, y + chest * 0.45, z - Math.sin(this.yaw) * side - Math.cos(this.yaw) * near,
          big * 0.6 + 0.12 * Math.sin(this.time * 8 + seed + i * 2), seed + i + 1);
      }
      if (this.isPuffing && chance(id, Math.floor(this.time * 25)) < 0.12) {
        this.smoke.add({ x, y: y + chest, z, dx: 0.2, dy: 0.8, dz: 0, size: 0.16, grow: 0.4, life: 0.8, color: SOOT, alpha: 0.45 });
      }
    }
    if (enemy.frozen > 0) {
      const ice = this.casing.next();
      // It shivers just before it breaks.
      const shake = enemy.frozen < 6 ? Math.sin(this.time * 90) * 0.02 : 0;
      ice.position.set(x + shake, y + bar * 0.42, z);
      ice.rotation.y = facing + (isHound(kind) ? 0 : id);
      // Around a hound it is long and low, around the others tall.
      if (isHound(kind)) {
        ice.position.y = y + 0.46;
        ice.scaling.set(1.5, 1.05, 3.6);
      } else {
        ice.scaling.set(1.3 + girth * 4, bar * 1.02, 1.3 + girth * 4);
      }
      for (let i = 0; i < 5; i++) {
        const angle = i * 1.257 + id;
        this.shardAt(x + Math.cos(angle) * (girth + 0.24), y + 0.1, z + Math.sin(angle) * (girth + 0.24), Math.sin(angle) * 0.5, angle, -Math.cos(angle) * 0.5, 1.9);
      }
    } else if (enemy.slowTicks > 0) {
      // Rime on its legs, more of it the slower it is.
      const count = enemy.slow > 30 ? 6 : 4;
      for (let i = 0; i < count; i++) {
        const angle = (i * Math.PI * 2) / count + id;
        this.shardAt(x + Math.cos(angle) * (girth + 0.16), y + 0.2, z + Math.sin(angle) * (girth + 0.16), Math.sin(angle) * 0.4, angle, -Math.cos(angle) * 0.4, 1.6);
      }
      if (this.isPuffing && chance(id, Math.floor(this.time * 25)) < 0.1) {
        this.smoke.add({ x, y: y + 0.3, z, dx: 0, dy: 0.1, dz: 0, size: 0.25, grow: 0.3, life: 0.6, color: MIST, alpha: 0.35 });
      }
    }
    if (enemy.stunned > 0) {
      const now = Math.floor(this.time * 18) + id;
      const spot = (salt: number) => new Vector3(x + (chance(now, salt) - 0.5) * girth * 3.4, y + chest * (0.3 + chance(now, salt + 1)), z + (chance(now, salt + 2) - 0.5) * girth * 3.4);
      this.zigzag(spot(1), spot(5), 0.45, 0.9, now, 0);
    }
  }

  drawGroundFire(fire: Fire, x: number, y: number, z: number): void {
    const fade = Math.min(1, fire.ticksLeft / 14);
    const reach = fire.reach / CELL;
    for (let i = 0; i < 11; i++) {
      const angle = i * 2.4 + fire.id;
      const far = Math.sqrt((i + 0.4) / 11) * reach * 0.9;
      const [fx, fz] = [x + Math.cos(angle) * far, z + Math.sin(angle) * far];
      this.flame(fx, this.groundAt(fx, fz) + 0.05, fz, (1 + 0.55 * chance(i, fire.id) + 0.2 * Math.sin(this.time * 6 + i * 2)) * fade, fire.id + i * 1.3, true);
    }
    if (this.isPuffing && chance(Math.floor(this.time * 25), fire.id) < 0.3) {
      const angle = this.time * 7;
      this.smoke.add({ x: x + Math.cos(angle) * reach * 0.5, y: y + 0.5, z: z + Math.sin(angle) * reach * 0.5, dx: 0.4, dy: 1, dz: 0, size: 0.35, grow: 0.8, life: 1.1, color: SOOT, alpha: 0.4 });
    }
  }

  // ── Around the towers ─────────────────────────────────────────────────────

  /** A thin spark between two rods, now and then. */
  drawArc(a: Vector3, b: Vector3, seed: number, often: number): void {
    const now = Math.floor(this.time * 14);
    if (chance(now >> 1, seed) < often) this.zigzag(a, b, 0.42, 0.55 + chance(now, seed) * 0.4, now + seed * 17, 0);
  }

  /** @param charge 0 right after the great strike, 1 just before the next */
  drawCloud(x: number, y: number, z: number, charge: number, seed: number): void {
    const flash = charge > 0.7 && chance(Math.floor(this.time * 11), seed) < 0.22 ? 1 : 0;
    for (let i = 0; i < 7; i++) {
      const angle = i * 0.9 + this.time * 0.35 + seed;
      const far = i === 0 ? 0 : 0.42 + 0.16 * Math.sin(i * 2);
      const copy = this.cloud.next();
      copy.position.set(x + Math.cos(angle) * far, y + Math.sin(i * 1.7 + this.time * 0.6) * 0.08, z + Math.sin(angle) * far * 0.8);
      copy.rotation.set(1.02, this.yaw, angle * 0.6);
      copy.scaling.setAll(0.75 + 0.2 * Math.sin(i * 1.3));
      const light = 0.62 - charge * 0.22 + flash * 1.6;
      (copy.instancedBuffers.color as Color4) = new Color4(STORMY.r * light, STORMY.g * light, STORMY.b * light, 0.3 + charge * 0.24);
    }
    if (flash) this.shine(x, y, z, 1.6, seed);
  }

  // ── Every frame ───────────────────────────────────────────────────────────

  draw(seconds: number): void {
    for (const s of this.strikes) {
      s.age += seconds;
      const t = s.age / s.life;
      if (t >= 1) continue;
      // It flickers: a new shape every twentieth of a second, each weaker than the last.
      const shape = s.seed + Math.floor(s.age * 22) * 31;
      const light = Math.min(1, (1 - t) * 1.6) * (0.75 + 0.45 * chance(shape));
      const isGreat = s.life > 0.3;
      for (let i = 1; i < s.path.length; i++) {
        this.zigzag(s.path[i - 1]!, s.path[i]!, s.power * (isGreat ? 1 : 0.9 ** (i - 1)), light, shape + i * 7, isGreat ? 0.55 : i === 1 ? 0.22 : 0.1);
        const { x, y, z } = s.path[i]!;
        this.shine(x, y, z, (isGreat ? 4.5 : 1.7) * s.power * (1 - t), i);
      }
    }
    this.strikes = this.strikes.filter((s) => s.age < s.life);

    for (const b of this.blazes) {
      b.age += seconds;
      const t = b.age / 0.34;
      if (t < 0 || t >= 1) continue;
      for (let i = 0; i < 4; i++) {
        const angle = i * 1.57 + b.x * 5;
        const far = t * 0.42 * b.size;
        this.flame(b.x + Math.cos(angle) * far, b.y + 0.15 + t * 0.35, b.z + Math.sin(angle) * far, b.size * 1.5 * (1 - t) * (0.7 + t), b.x + i, b.isLow);
      }
    }
    this.blazes = this.blazes.filter((b) => b.age < 0.34);

    for (const s of this.spikes) {
      s.age += seconds;
      const t = s.age / 0.7;
      if (t >= 1) continue;
      const count = 7;
      const grown = Math.min(1, t * 9) * Math.min(1, (1 - t) * 3);
      for (let i = 0; i < count; i++) {
        const angle = i * 2.4 + s.x * 4;
        const far = s.reach * (0.25 + 0.6 * Math.sqrt(i / count));
        this.shardAt(s.x + Math.cos(angle) * far, s.y + 0.12 * grown, s.z + Math.sin(angle) * far, Math.sin(angle) * 0.45, angle, -Math.cos(angle) * 0.45, grown * (1.2 + (i % 3) * 0.55));
      }
    }
    this.spikes = this.spikes.filter((s) => s.age < 0.7);

    for (const f of this.flying) {
      f.age += seconds;
      f.dy -= 9 * seconds;
      f.x += f.dx * seconds;
      f.y += f.dy * seconds;
      f.z += f.dz * seconds;
      this.shardAt(f.x, f.y, f.z, f.age * 9, f.dx, f.age * 7, f.size * (1 - f.age / 0.6));
    }
    this.flying = this.flying.filter((f) => f.age < 0.6).slice(-80);

    for (const s of this.scorches) {
      s.age += seconds;
      const copy = this.scorch.next();
      copy.position.set(s.x, 0.035, s.z);
      copy.rotation.y = s.x * 3;
      copy.scaling.set(s.size, 1, s.size);
      (copy.instancedBuffers.color as Color4) = new Color4(0.09, 0.075, 0.065, Math.min(1, (9 - s.age) / 3) * 0.9);
    }
    this.scorches = this.scorches.filter((s) => s.age < 9);
  }
}

/** How far a mage's spell reaches around where it lands, in cells. */
export const reachOf = (shot: { level: number; path: Shot["path"]; isGreat: boolean }): number => {
  const stats = statsOf("mage", shot.level, shot.path);
  return (shot.isGreat ? stats.greatSplash : stats.splash) / CELL;
};
