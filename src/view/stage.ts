// STAGE: draws the match. It only ever reads the simulation, never changes it.
// Every frame it puts a copy of the right model wherever something is.

import {
  Color3, Color4, DirectionalLight, DynamicTexture, Engine, HemisphericLight, Mesh, MeshBuilder, Quaternion,
  Scene, ShadowGenerator, StandardMaterial, TargetCamera, Vector3, type InstancedMesh,
} from "../core/babylon";
import { CELL, ENEMIES, FIELD, TOWERS, type TowerKind } from "../config/gameData";
import { cellX, cellY, traceRoute } from "../sim/paths";
import { towerCenter, type Enemy, type Sim, type SimEvent } from "../sim/sim";
import { FOV, eye, worldX, worldZ, type CameraView } from "./cameraMath";
import { Models } from "./models";

export interface Ghost {
  kind: TowerKind;
  x: number;
  y: number;
  isAllowed: boolean;
  /** The route enemies would take, if it changes. */
  newRoute: number[] | null;
}

interface Effect {
  kind: "splash" | "frost" | "crumbs";
  x: number;
  z: number;
  age: number;
}

const HEAD_HEIGHT = (level: number) => 0.65 + level * 0.25;
const GREEN = Color3.FromHexString("#4be07a");
const RED = Color3.FromHexString("#ff4a4a");

export class Stage {
  readonly engine: Engine;
  private readonly scene: Scene;
  private readonly camera: TargetCamera;
  private readonly models: Models;
  private readonly core: Mesh;
  private readonly tile: Mesh;
  private readonly tilePaint: StandardMaterial;
  private readonly reach: Mesh;
  private effects: Effect[] = [];
  /** Which way things face, so they turn instead of snapping. */
  private readonly facing = new Map<number, number>();
  private route: number[] = [];
  private routeSource: Int32Array | null = null;
  private time = 0;
  private coreHurt = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.engine = new Engine(canvas, true, { stencil: false }, false);
    this.engine.setHardwareScalingLevel(1 / Math.min(2, window.devicePixelRatio || 1));
    const scene = (this.scene = new Scene(this.engine));
    scene.clearColor = Color4.FromHexString("#8fcdf0ff");
    scene.skipPointerMovePicking = true;
    scene.detachControl();
    this.camera = new TargetCamera("camera", new Vector3(0, 30, -20), scene);
    this.camera.fov = FOV;
    this.camera.minZ = 1;
    this.camera.maxZ = 300;

    const sky = new HemisphericLight("sky", new Vector3(0, 1, 0), scene);
    sky.intensity = 0.62;
    sky.groundColor = Color3.FromHexString("#8a9a7a");
    const sun = new DirectionalLight("sun", new Vector3(-0.5, -1, -0.35), scene);
    sun.position = new Vector3(20, 40, 14);
    sun.intensity = 0.62;
    // One fixed box around the field, so shadows don't shimmer as things come and go.
    sun.autoUpdateExtends = false;
    [sun.orthoLeft, sun.orthoRight, sun.orthoTop, sun.orthoBottom] = [-20, 20, 20, -20];
    sun.shadowMinZ = 20;
    sun.shadowMaxZ = 75;
    const shadows = new ShadowGenerator(2048, sun);
    shadows.bias = 0.002;
    shadows.usePercentageCloserFiltering = true;
    shadows.setDarkness(0.45);

    this.models = new Models(scene, shadows);
    this.core = this.buildField();

    this.tile = MeshBuilder.CreateGround("tile", { width: 2.5, height: 2.5 }, scene);
    this.tile.position.y = 0.06;
    this.tilePaint = this.glass("tile", GREEN, 0.5);
    this.tile.material = this.tilePaint;
    this.reach = MeshBuilder.CreateDisc("reach", { radius: 1, tessellation: 48 }, scene);
    this.reach.rotation.x = Math.PI / 2;
    this.reach.position.y = 0.05;
    this.reach.material = this.glass("reach", Color3.White(), 0.22);
  }

  private glass(name: string, color: Color3, alpha: number): StandardMaterial {
    const material = new StandardMaterial(name, this.scene);
    material.disableLighting = true;
    material.emissiveColor = color;
    material.alpha = alpha;
    material.backFaceCulling = false;
    return material;
  }

  private buildField(): Mesh {
    const { scene } = this;
    const { width, length, clearRows } = FIELD;
    const paint = (name: string, hex: string) => {
      const m = new StandardMaterial(name, scene);
      m.diffuseColor = Color3.FromHexString(hex);
      m.specularColor = Color3.Black();
      return m;
    };

    const land = MeshBuilder.CreateGround("land", { width: 260, height: 260 }, scene);
    land.position.y = -0.35;
    land.material = paint("land", "#5b9950");
    const rim = MeshBuilder.CreateBox("rim", { width: width + 1, height: 0.6, depth: length + 1 }, scene);
    rim.position.y = -0.32;
    rim.material = paint("rim", "#8d7a5c");

    const px = 32;
    const texture = new DynamicTexture("grid", { width: width * px, height: length * px }, scene, true);
    const pen = texture.getContext() as CanvasRenderingContext2D;
    for (let y = 0; y < length; y++) {
      for (let x = 0; x < width; x++) {
        const isClear = y < clearRows || y >= length - clearRows;
        const isEven = (x + y) % 2 === 0;
        pen.fillStyle = isClear ? (isEven ? "#cdb486" : "#c6ac7d") : isEven ? "#93cf6f" : "#8ac766";
        pen.fillRect(x * px, y * px, px, px);
      }
    }
    texture.update();
    texture.anisotropicFilteringLevel = 8;
    const field = MeshBuilder.CreateGround("field", { width, height: length }, scene);
    const grass = paint("grass", "#ffffff");
    grass.diffuseTexture = texture;
    field.material = grass;
    field.receiveShadows = true;

    const stone = paint("stone", "#6d6780");
    const gateZ = length / 2 + 0.2;
    for (const x of [-1.6, 1.6]) {
      const pillar = MeshBuilder.CreateBox("pillar", { width: 0.9, height: 2.6, depth: 0.9 }, scene);
      pillar.position.set(x, 1.3, gateZ);
      pillar.material = stone;
    }
    const arch = MeshBuilder.CreateBox("arch", { width: 4.4, height: 0.6, depth: 1 }, scene);
    arch.position.set(0, 2.8, gateZ);
    arch.material = stone;

    const pedestal = MeshBuilder.CreateCylinder("pedestal", { diameter: 3, height: 0.5, tessellation: 8 }, scene);
    pedestal.position.set(0, 0.1, -length / 2 - 0.6);
    pedestal.material = stone;
    const core = MeshBuilder.CreatePolyhedron("core", { type: 1, size: 0.85 }, scene);
    core.position.set(0, 1.9, -length / 2 - 0.6);
    const glow = paint("core", "#36c9ff");
    glow.emissiveColor = Color3.FromHexString("#1a7fb0");
    core.material = glow;
    return core;
  }

  resize(): void {
    this.engine.resize();
  }

  /** Forget the last match. */
  clear(): void {
    this.effects = [];
    this.facing.clear();
    this.routeSource = null;
  }

  /** Called after each tick with what happened in it. */
  notice(events: readonly SimEvent[]): void {
    for (const event of events) {
      if (event.type === "hit" && event.kind !== "bolt") {
        this.effects.push({ kind: event.kind === "cannon" ? "splash" : "frost", x: worldX(event.x), z: worldZ(event.y), age: 0 });
      } else if (event.type === "kill") {
        this.effects.push({ kind: "crumbs", x: worldX(event.x), z: worldZ(event.y), age: 0 });
      } else if (event.type === "leak") {
        this.coreHurt = 1;
      }
    }
  }

  /**
   * @param alpha how far we are between the last tick and the next, 0 to 1
   * @param seconds since the last frame
   */
  draw(sim: Sim, view: CameraView, alpha: number, seconds: number, ghost: Ghost | null, selected: number): void {
    this.time += seconds;
    const [ex, ey, ez] = eye(view);
    this.camera.position.set(ex, ey, ez);
    this.camera.setTarget(new Vector3(view.x, 0, view.z));
    for (const pool of this.models.pools) pool.reset();

    this.drawRoute(sim, ghost);
    this.drawTowers(sim, ghost, selected);
    this.drawEnemies(sim, alpha, seconds, view.yaw);
    this.drawShots(sim, alpha);
    this.drawEffects(seconds);
    this.drawCore(seconds);

    for (const pool of this.models.pools) pool.finish();
    this.scene.render();
  }

  private drawRoute(sim: Sim, ghost: Ghost | null): void {
    if (this.routeSource !== sim.distance) {
      this.routeSource = sim.distance;
      this.route = traceRoute(sim.blocked, sim.distance);
    }
    const isNew = !!ghost?.newRoute;
    const route = ghost?.newRoute ?? this.route;
    const pool = isNew ? this.models.newDot : this.models.dot;
    route.forEach((cell, i) => {
      const dot = pool.next();
      dot.position.set(cellX(cell) + 0.5 - FIELD.width / 2, 0.04, FIELD.length / 2 - cellY(cell) - 0.5);
      // A ripple that runs from the gate to the core.
      const phase = (((i - this.time * 9) % 9) + 9) % 9;
      dot.scaling.setAll(1 + Math.max(0, phase - 6) * 0.45);
    });
  }

  private drawTowers(sim: Sim, ghost: Ghost | null, selected: number): void {
    for (const tower of sim.towers) {
      const model = this.models.towers[tower.kind][tower.level - 1]!;
      const x = worldX(towerCenter(tower.x));
      const z = worldZ(towerCenter(tower.y));
      model.base.next().position.set(x, 0, z);
      const target = sim.enemy(tower.aim);
      const wanted = target ? Math.atan2(worldX(target.x) - x, worldZ(target.y) - z) : null;
      this.placeHead(model.head.next(), tower.kind, tower.level, tower.id, x, z, wanted);
    }

    const shown = ghost ?? sim.towers.find((t) => t.id === selected) ?? null;
    this.reach.isVisible = !!shown;
    this.tile.isVisible = !!shown;
    if (!shown) return;
    const x = worldX(towerCenter(shown.x));
    const z = worldZ(towerCenter(shown.y));
    const reach = TOWERS[shown.kind].range / CELL;
    this.reach.position.set(x, 0.05, z);
    this.reach.scaling.set(reach, reach, 1);
    this.tile.position.set(x, 0.06, z);
    this.tilePaint.emissiveColor = ghost && !ghost.isAllowed ? RED : GREEN;
    if (ghost) {
      const model = this.models.towers[ghost.kind][0]!;
      model.base.next().position.set(x, 0, z);
      this.placeHead(model.head.next(), ghost.kind, 1, 0, x, z, null);
    }
  }

  private placeHead(head: InstancedMesh, kind: TowerKind, level: number, id: number, x: number, z: number, wanted: number | null): void {
    head.position.set(x, HEAD_HEIGHT(level), z);
    if (kind === "frost") head.rotation.y = this.time * 0.8 + id;
    else head.rotation.y = wanted === null ? this.facing.get(id) ?? 0 : this.turn(id, wanted, 0.3);
  }

  private turn(id: number, wanted: number, speed: number): number {
    const now = this.facing.get(id) ?? wanted;
    const gap = Math.atan2(Math.sin(wanted - now), Math.cos(wanted - now));
    const next = now + gap * speed;
    this.facing.set(id, next);
    return next;
  }

  private drawEnemies(sim: Sim, alpha: number, seconds: number, yaw: number): void {
    const towardCamera = Quaternion.RotationYawPitchRoll(yaw, 1.02, 0);
    const along = [Math.cos(yaw), -Math.sin(yaw)] as const;
    for (const enemy of sim.enemies) {
      const { x, z } = this.enemySpot(enemy, alpha);
      const body = this.models.enemies[enemy.kind].next();
      const heading = Math.atan2(cellX(enemy.to) - cellX(enemy.from), cellY(enemy.from) - cellY(enemy.to));
      body.rotation.y = this.turn(enemy.id, heading, Math.min(1, seconds * 12));
      const pace = ENEMIES[enemy.kind].speed / 12;
      body.position.set(x, Math.abs(Math.sin(this.time * pace + enemy.id)) * 0.12, z);

      if (enemy.slowTicks > 0) {
        const chill = this.models.chill.next();
        chill.position.set(x, 0.1, z);
        chill.scaling.setAll(enemy.kind === "brute" ? 0.62 : 0.42);
      }
      if (enemy.health < enemy.maxHealth) {
        const width = enemy.kind === "brute" ? 1.1 : 0.8;
        const height = enemy.kind === "brute" ? 2 : 1.4;
        const part = enemy.health / enemy.maxHealth;
        this.placeBar(this.models.barBack.next(), x, height, z, width + 0.08, 0.2, towardCamera);
        const shift = (-width * (1 - part)) / 2;
        // A touch closer to the camera, so it always sits on top of its background.
        this.placeBar(this.models.barFill.next(), x + along[0] * shift - Math.sin(yaw) * 0.04, height + 0.05,
          z + along[1] * shift - Math.cos(yaw) * 0.04, width * part, 0.12, towardCamera);
      }
    }
  }

  private placeBar(bar: InstancedMesh, x: number, y: number, z: number, width: number, height: number, turn: Quaternion): void {
    bar.position.set(x, y, z);
    bar.scaling.set(width, height, 1);
    bar.rotationQuaternion = turn;
  }

  private enemySpot(enemy: Enemy, alpha: number): { x: number; z: number } {
    return {
      x: worldX(enemy.lastX + (enemy.x - enemy.lastX) * alpha),
      z: worldZ(enemy.lastY + (enemy.y - enemy.lastY) * alpha),
    };
  }

  private drawShots(sim: Sim, alpha: number): void {
    for (const shot of sim.shots) {
      const t = Math.min(1, (shot.ticks - shot.ticksLeft + alpha) / shot.ticks);
      const x = shot.fromX + (shot.toX - shot.fromX) * t;
      const y = shot.fromY + (shot.toY - shot.fromY) * t;
      const start = HEAD_HEIGHT(shot.level) + 0.7;
      const arc = shot.kind === "cannon" ? Math.sin(t * Math.PI) * 1.6 : 0;
      this.models.shots[shot.kind].next().position.set(worldX(x), start + (0.5 - start) * t + arc, worldZ(y));
    }
  }

  private drawEffects(seconds: number): void {
    for (const effect of this.effects) {
      effect.age += seconds * (effect.kind === "crumbs" ? 2 : 3.2);
      if (effect.age >= 1) continue;
      if (effect.kind === "crumbs") {
        for (let i = 0; i < 5; i++) {
          const angle = i * 1.26 + effect.x * 7;
          const crumb = this.models.crumbs.next();
          const out = effect.age * 0.9;
          crumb.position.set(effect.x + Math.cos(angle) * out, 0.4 + effect.age * (1 - effect.age) * 4, effect.z + Math.sin(angle) * out);
          crumb.rotation.y = angle + effect.age * 6;
          crumb.scaling.setAll(1 - effect.age);
        }
      } else {
        const reach = TOWERS[effect.kind === "splash" ? "cannon" : "frost"].splash / CELL;
        const ring = (effect.kind === "splash" ? this.models.ring : this.models.frostRing).next();
        ring.position.set(effect.x, 0.25, effect.z);
        const size = reach * Math.sqrt(effect.age);
        ring.scaling.set(size, 1 - effect.age, size);
      }
    }
    this.effects = this.effects.filter((e) => e.age < 1);
  }

  private drawCore(seconds: number): void {
    this.coreHurt = Math.max(0, this.coreHurt - seconds * 1.5);
    this.core.rotation.y = this.time * 0.6;
    this.core.position.y = 1.9 + Math.sin(this.time * 1.7) * 0.12;
    this.core.scaling.setAll(1 + this.coreHurt * 0.35);
    (this.core.material as StandardMaterial).emissiveColor = Color3.Lerp(
      Color3.FromHexString("#1a7fb0"), Color3.FromHexString("#ff2a2a"), this.coreHurt);
  }
}
