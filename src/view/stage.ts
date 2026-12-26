// STAGE: draws the match. It only ever reads the simulation, never changes it.
// Every frame it puts a copy of the right model wherever something is.

import {
  Color3, Color4, DirectionalLight, DynamicTexture, Engine, HemisphericLight, Mesh, MeshBuilder, Quaternion,
  Scene, ShadowGenerator, StandardMaterial, TargetCamera, Vector3, type InstancedMesh,
} from "../core/babylon";
import { CELL, ENEMIES, TOWERS, type TowerKind } from "../config/gameData";
import { ROAD, ROCK, SHARED, type Field } from "../config/maps";
import { cellX, cellY, traceRoute } from "../sim/paths";
import { towerCenter, type Enemy, type Sim, type Shot, type SimEvent } from "../sim/sim";
import { Fires } from "./fires";
import { FOV, eye, worldX, worldZ, type CameraView } from "./cameraMath";
import { KeepArt } from "./keep";
import { Models } from "./models";
import { MOODS, type Mood, type MoodId } from "./moods";
import { WATER, buildRiver } from "./river";

export interface Ghost {
  kind: TowerKind;
  x: number;
  y: number;
  isAllowed: boolean;
  /** The route enemies of this lane would take, if it changes. */
  lane: number;
  newRoute: number[] | null;
}

/** A tower on its way through the network: shown at once, real a moment later. */
export interface Pending {
  kind: TowerKind;
  x: number;
  y: number;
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
  private core!: Mesh;
  /** The height enemies walk at: 0 on a road, lower in a river. */
  private low = 0;
  private coreHeight = 1.9;
  private water: DynamicTexture | null = null;
  private readonly shadows: ShadowGenerator;
  private readonly keep: KeepArt;
  /** Done when the detailed models are in. */
  readonly loaded: Promise<void>;
  private readonly fires: Fires;
  private readonly sky: HemisphericLight;
  private mood: Mood = MOODS.day;
  private field!: Field;
  /** Everything that belongs to the current map, to throw away when it changes. */
  private scenery: { dispose(): void }[] = [];
  private readonly sun: DirectionalLight;
  private readonly tile: Mesh;
  private readonly tilePaint: StandardMaterial;
  private readonly reach: Mesh;
  private effects: Effect[] = [];
  /** Which way things face, so they turn instead of snapping. */
  private readonly facing = new Map<number, number>();
  private routes: number[][] = [];
  private routeSource: Int32Array | null = null;
  private time = 0;
  private coreHurt = 0;

  constructor(canvas: HTMLCanvasElement, field: Field) {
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

    const sky = (this.sky = new HemisphericLight("sky", new Vector3(0, 1, 0), scene));
    sky.intensity = 0.62;
    sky.groundColor = Color3.FromHexString("#8a9a7a");
    const sun = (this.sun = new DirectionalLight("sun", new Vector3(-0.5, -1, -0.35), scene));
    sun.intensity = 0.62;
    // One fixed box around the field, so shadows don't shimmer as things come and go.
    sun.autoUpdateExtends = false;
    const shadows = new ShadowGenerator(2048, sun);
    shadows.bias = 0.002;
    shadows.usePercentageCloserFiltering = true;
    shadows.setDarkness(0.45);

    this.shadows = shadows;
    this.models = new Models(scene, shadows);
    this.keep = new KeepArt(scene, shadows);
    this.models.pools.push(...this.keep.pools);
    this.fires = new Fires(scene);
    this.models.pools.push(...this.fires.pools);
    // The game works without the pictures, so a failed download only means plainer towers.
    this.loaded = this.keep.load("./models/").catch((error) => console.warn(error));
    this.setField(field);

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

  /** Sets the light: day, evening, storm or night. */
  setMood(id: MoodId): void {
    const mood = (this.mood = MOODS[id]);
    this.scene.clearColor = Color4.FromHexString(`${mood.back}ff`);
    this.sky.diffuse = Color3.FromHexString(mood.sky);
    this.sky.intensity = mood.skyPower;
    this.sky.groundColor = Color3.FromHexString(mood.ground);
    this.sun.diffuse = Color3.FromHexString(mood.sun);
    this.sun.intensity = mood.sunPower;
    const [x, y, z] = mood.sunFrom;
    this.sun.direction = new Vector3(-x, -y, -z);
    this.shadows.setDarkness(mood.shadows);
    this.keep.setMood(mood.people);
    this.aimSun();
  }

  /** The shadows cover exactly this field. */
  private aimSun(): void {
    const reach = Math.hypot(this.field.width, this.field.length) / 2 + 3;
    const { sun } = this;
    sun.position = sun.direction.normalizeToNew().scale(-reach * 1.6);
    [sun.orthoLeft, sun.orthoRight, sun.orthoTop, sun.orthoBottom] = [-reach, reach, reach, -reach];
    sun.shadowMinZ = reach * 0.4;
    sun.shadowMaxZ = reach * 2.8;
  }

  /** Builds the ground of a map. */
  setField(field: Field): void {
    if (this.field === field) return;
    this.field = field;
    this.scenery.forEach((thing) => thing.dispose());
    this.scenery = [];
    this.clear();
    const { scene } = this;
    const { width, length } = field;
    const keep = <T extends { dispose(): void }>(thing: T): T => {
      this.scenery.push(thing);
      return thing;
    };
    const paint = (name: string, hex: string) => {
      const m = keep(new StandardMaterial(name, scene));
      m.diffuseColor = Color3.FromHexString(hex);
      m.specularColor = Color3.Black();
      return m;
    };

    this.aimSun();

    const stone = paint("stone", "#7d7690");
    this.water = null;
    this.low = 0;
    if (field.isFixed) {
      this.low = WATER;
      this.water = buildRiver(scene, field, this.shadows, keep).water;
    } else {
      this.buildFlatField(field, keep, paint);
    }
    this.placeRocks(field, stone, keep);

    for (const gate of field.gates) {
      // Between the gate's two cells, at its far edge.
      const x = (cellX(field, gate[0]!) + cellX(field, gate[1]!) + 1) / 2 - width / 2;
      const z = length / 2 - cellY(field, gate[0]!) + 0.1;
      for (const side of [-1.35, 1.35]) {
        const pillar = keep(MeshBuilder.CreateBox("pillar", { width: 0.6, height: 2.3, depth: 0.6 }, scene));
        pillar.position.set(x + side, 1.15, z);
        pillar.material = stone;
      }
      const arch = keep(MeshBuilder.CreateBox("arch", { width: 3.6, height: 0.5, depth: 0.7 }, scene));
      arch.position.set(x, 2.5, z);
      arch.material = stone;
    }

    const first = field.core[0]!;
    const atEdge = cellY(field, first) === length - 1;
    const coreX = (cellX(field, first) + cellX(field, field.core[1]!) + 1) / 2 - width / 2;
    const coreZ = length / 2 - cellY(field, first) - (atEdge ? 1.6 : 0);
    const pedestal = keep(MeshBuilder.CreateCylinder("pedestal", { diameter: atEdge ? 3 : 2, height: 0.5, tessellation: 8 }, scene));
    pedestal.position.set(coreX, atEdge ? 0.1 : this.low + 0.1, coreZ);
    this.coreHeight = atEdge ? 1.9 : this.low + 1.7;
    pedestal.material = stone;
    this.core = keep(MeshBuilder.CreatePolyhedron("core", { type: 1, size: atEdge ? 0.85 : 0.65 }, scene));
    this.core.position.set(coreX, 1.9, coreZ);
    const glow = paint("core", "#36c9ff");
    glow.emissiveColor = Color3.FromHexString("#1a7fb0");
    this.core.material = glow;
  }

  /** The open field: a meadow without a river, because there the way is yours to make. */
  private buildFlatField(
    field: Field, keep: <T extends { dispose(): void }>(thing: T) => T, paint: (name: string, hex: string) => StandardMaterial,
  ): void {
    const { scene } = this;
    const { width, length } = field;
    const land = keep(MeshBuilder.CreateGround("land", { width: 300, height: 300 }, scene));
    land.position.y = -0.35;
    land.material = paint("land", "#56813f");
    const rim = keep(MeshBuilder.CreateBox("rim", { width: width + 1, height: 0.6, depth: length + 1 }, scene));
    rim.position.y = -0.32;
    rim.material = paint("rim", "#8d7a5c");

    const px = 32;
    const texture = keep(new DynamicTexture("grid", { width: width * px, height: length * px }, scene, true));
    const pen = texture.getContext() as CanvasRenderingContext2D;
    const colors = { grass: ["#7fa957", "#79a252"], shared: ["#90b563", "#8aae5e"], road: ["#d6bd8f", "#cfb587"], rock: ["#8f8a94", "#88838d"] };
    const isRoad = (x: number, y: number) =>
      x < 0 || y < 0 || x >= width || y >= length || field.ground[y * width + x] === ROAD;
    for (let y = 0; y < length; y++) {
      for (let x = 0; x < width; x++) {
        const cell = y * width + x;
        const ground = field.ground[cell];
        const shades = ground === ROAD ? colors.road : ground === ROCK ? colors.rock
          : field.lane[cell] === SHARED && field.gates.length > 1 ? colors.shared : colors.grass;
        pen.fillStyle = shades[(x + y) % 2]!;
        pen.fillRect(x * px, y * px, px, px);
        if (ground !== ROAD) continue;
        // A darker edge where the road meets the grass.
        pen.fillStyle = "#a88a5c";
        const edge = 4;
        if (!isRoad(x - 1, y)) pen.fillRect(x * px, y * px, edge, px);
        if (!isRoad(x + 1, y)) pen.fillRect((x + 1) * px - edge, y * px, edge, px);
        if (!isRoad(x, y - 1)) pen.fillRect(x * px, y * px, px, edge);
        if (!isRoad(x, y + 1)) pen.fillRect(x * px, (y + 1) * px - edge, px, edge);
      }
    }
    texture.update();
    texture.anisotropicFilteringLevel = 8;
    const plain = keep(MeshBuilder.CreateGround("field", { width, height: length }, scene));
    const grass = paint("grass", "#ffffff");
    grass.diffuseTexture = texture;
    plain.material = grass;
    plain.receiveShadows = true;
  }

  /** The ridge between two lanes. */
  private placeRocks(field: Field, stone: StandardMaterial, keep: (mesh: Mesh) => Mesh): void {
    for (let y = 0; y < field.length; y++) {
      for (let x = 0; x < field.width; x += 1) {
        if (field.ground[y * field.width + x] !== ROCK || (x + y) % 2) continue;
        const height = 0.7 + ((x * 7 + y * 13) % 5) * 0.16;
        const rock = keep(MeshBuilder.CreatePolyhedron("rock", { type: 2, size: 0.55 }, this.scene));
        rock.scaling.y = height;
        rock.rotation.y = x * 2.1 + y * 1.3;
        rock.position.set(x + 0.5 - field.width / 2, height * 0.3, field.length / 2 - y - 0.5);
        rock.material = stone;
      }
    }
  }

  resize(): void {
    this.engine.resize();
  }

  /** Forget the last match. */
  clear(): void {
    this.effects = [];
    this.facing.clear();
    this.keep.clear();
    this.routeSource = null;
  }

  /** Called after each tick with what happened in it. */
  notice(events: readonly SimEvent[]): void {
    for (const event of events) {
      if (event.type === "hit" && event.kind !== "bolt") {
        this.effects.push({ kind: event.kind === "cannon" ? "splash" : "frost", x: worldX(this.field, event.x), z: worldZ(this.field, event.y), age: 0 });
      } else if (event.type === "kill") {
        this.effects.push({ kind: "crumbs", x: worldX(this.field, event.x), z: worldZ(this.field, event.y), age: 0 });
      } else if (event.type === "leak") {
        this.coreHurt = 1;
      }
    }
  }

  /**
   * @param alpha how far we are between the last tick and the next, 0 to 1
   * @param seconds since the last frame
   */
  draw(sim: Sim, view: CameraView, alpha: number, seconds: number, ghost: Ghost | null, selected: number, pending: readonly Pending[] = []): void {
    this.time += seconds;
    if (this.water) {
      this.water.uOffset = this.time * 0.02;
      this.water.vOffset = this.time * 0.035;
    }
    const [ex, ey, ez] = eye(view);
    this.camera.position.set(ex, ey, ez);
    this.camera.setTarget(new Vector3(view.x, 0, view.z));
    for (const pool of this.models.pools) pool.reset();
    this.keep.beginFrame();

    this.drawRoute(sim, ghost);
    this.drawTowers(sim, ghost, selected);
    this.drawPending(pending);
    this.drawEnemies(sim, alpha, seconds, view.yaw);
    this.drawShots(sim, alpha);
    this.drawEffects(seconds);
    this.drawCore(seconds);
    this.fires.draw(this.keep.glows, this.mood.fire, this.time, view.yaw);
    if (this.mood.isRaining) this.drawRain(view);

    for (const pool of this.models.pools) pool.finish();
    this.scene.render();
  }

  private drawRoute(sim: Sim, ghost: Ghost | null): void {
    if (this.routeSource !== sim.distance) {
      this.routeSource = sim.distance;
      this.routes = sim.field.gates.map((_, player) => traceRoute(sim.field, sim.blocked, sim.distance, player));
    }
    const { field } = sim;
    this.routes.forEach((usual, player) => {
      const isNew = ghost?.newRoute && ghost.lane === player;
      const pool = isNew ? this.models.newDot : this.models.dot;
      (isNew ? ghost.newRoute! : usual).forEach((cell, i) => {
        const dot = pool.next();
        dot.position.set(cellX(field, cell) + 0.5 - field.width / 2, this.low + 0.04, field.length / 2 - cellY(field, cell) - 0.5);
        // A ripple that runs from the gate to the core.
        const phase = (((i - this.time * 9) % 9) + 9) % 9;
        dot.scaling.setAll((1 + Math.max(0, phase - 6) * 0.45) * (field.isFixed ? 0.55 : 1));
      });
    });
  }

  private drawTowers(sim: Sim, ghost: Ghost | null, selected: number): void {
    for (const tower of sim.towers) {
      const model = this.models.towers[tower.kind][tower.level - 1]!;
      const x = worldX(this.field, towerCenter(tower.x));
      const z = worldZ(this.field, towerCenter(tower.y));
      const isKeep = tower.kind === "bolt" && this.keep.isReady;
      if (!isKeep) model.base.next().position.set(x, 0, z);
      if (sim.players > 1) this.models.flags[tower.owner]!.next().position.set(x - 0.78, 0.3, z - 0.78);
      const target = sim.enemy(tower.aim);
      const wanted = target ? Math.atan2(worldX(this.field, target.x) - x, worldZ(this.field, target.y) - z) : null;
      if (isKeep) {
        const facing = wanted === null ? this.facing.get(tower.id) ?? 0 : this.turn(tower.id, wanted, 0.2);
        this.keep.draw(tower.id, tower.level, x, 0, z, facing, wanted !== null, tower.wait, this.time);
      } else {
        this.placeHead(model.head.next(), tower.kind, tower.level, tower.id, x, z, wanted);
      }
    }

    const shown = ghost ?? sim.towers.find((t) => t.id === selected) ?? null;
    this.reach.isVisible = !!shown;
    this.tile.isVisible = !!shown;
    if (!shown) return;
    const x = worldX(this.field, towerCenter(shown.x));
    const z = worldZ(this.field, towerCenter(shown.y));
    const reach = TOWERS[shown.kind].range / CELL;
    this.reach.position.set(x, 0.05, z);
    this.reach.scaling.set(reach, reach, 1);
    this.tile.position.set(x, 0.06, z);
    this.tilePaint.emissiveColor = ghost && !ghost.isAllowed ? RED : GREEN;
    if (ghost) {
      if (ghost.kind === "bolt" && this.keep.isReady) {
        this.keep.draw(0, 1, x, 0, z, 0, false, 0, this.time);
        return;
      }
      const model = this.models.towers[ghost.kind][0]!;
      model.base.next().position.set(x, 0, z);
      this.placeHead(model.head.next(), ghost.kind, 1, 0, x, z, null);
    }
  }

  private drawPending(pending: readonly Pending[]): void {
    for (const tower of pending) {
      const x = worldX(this.field, towerCenter(tower.x));
      const z = worldZ(this.field, towerCenter(tower.y));
      if (tower.kind === "bolt" && this.keep.isReady) {
        this.keep.draw(-1, 1, x, -0.9, z, 0, false, 0, this.time);
        continue;
      }
      this.models.towers[tower.kind][0]!.base.next().position.set(x, -0.25, z); // still rising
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
      const heading = Math.atan2(this.stepX(enemy), this.stepZ(enemy));
      body.rotation.y = this.turn(enemy.id, heading, Math.min(1, seconds * 12));
      const pace = ENEMIES[enemy.kind].speed / 12;
      body.position.set(x, this.low + Math.abs(Math.sin(this.time * pace + enemy.id)) * 0.12 - (this.low ? 0.08 : 0), z);

      if (enemy.slowTicks > 0) {
        const chill = this.models.chill.next();
        chill.position.set(x, this.low + 0.1, z);
        chill.scaling.setAll(enemy.kind === "brute" ? 0.62 : 0.42);
      }
      if (enemy.health < enemy.maxHealth) {
        const width = enemy.kind === "brute" ? 1.1 : 0.8;
        const height = enemy.kind === "brute" ? 2 : 1.4;
        const part = enemy.health / enemy.maxHealth;
        this.placeBar(this.models.barBack.next(), x, this.low + height, z, width + 0.08, 0.2, towardCamera);
        const shift = (-width * (1 - part)) / 2;
        // A touch closer to the camera, so it always sits on top of its background.
        this.placeBar(this.models.barFill.next(), x + along[0] * shift - Math.sin(yaw) * 0.04, this.low + height + 0.05,
          z + along[1] * shift - Math.cos(yaw) * 0.04, width * part, 0.12, towardCamera);
      }
    }
  }

  private stepX(enemy: Enemy): number {
    return cellX(this.field, enemy.to) - cellX(this.field, enemy.from);
  }

  private stepZ(enemy: Enemy): number {
    return cellY(this.field, enemy.from) - cellY(this.field, enemy.to);
  }

  private placeBar(bar: InstancedMesh, x: number, y: number, z: number, width: number, height: number, turn: Quaternion): void {
    bar.position.set(x, y, z);
    bar.scaling.set(width, height, 1);
    bar.rotationQuaternion = turn;
  }

  private enemySpot(enemy: Enemy, alpha: number): { x: number; z: number } {
    return {
      x: worldX(this.field, enemy.lastX + (enemy.x - enemy.lastX) * alpha),
      z: worldZ(this.field, enemy.lastY + (enemy.y - enemy.lastY) * alpha),
    };
  }

  private drawShots(sim: Sim, alpha: number): void {
    for (const shot of sim.shots) {
      const t = Math.min(1, (shot.ticks - shot.ticksLeft + alpha) / shot.ticks);
      if (shot.kind === "bolt" && this.keep.isReady) {
        this.drawArrow(shot, t);
        continue;
      }
      const x = shot.fromX + (shot.toX - shot.fromX) * t;
      const y = shot.fromY + (shot.toY - shot.fromY) * t;
      const start = HEAD_HEIGHT(shot.level) + 0.7;
      const arc = shot.kind === "cannon" ? Math.sin(t * Math.PI) * 1.6 : 0;
      this.models.shots[shot.kind].next().position.set(worldX(this.field, x), start + (this.low + 0.5 - start) * t + arc, worldZ(this.field, y));
    }
  }

  private drawArrow(shot: Shot, t: number): void {
    const [towerX, towerZ] = [worldX(this.field, shot.fromX), worldZ(this.field, shot.fromY)];
    const [ox, oy, oz] = this.keep.originOf(towerX, towerZ);
    const from = new Vector3(towerX + ox, oy, towerZ + oz);
    const path = new Vector3(worldX(this.field, shot.toX), this.low + 0.5, worldZ(this.field, shot.toY)).subtractInPlace(from);
    const reach = Math.max(0.01, path.length());
    // Arrows rise a little before they fall.
    const lift = reach * 0.09;
    const isMagic = shot.level === 3;
    const arrow = (isMagic ? this.models.magicArrow : this.models.arrow).next();
    arrow.position.copyFrom(from).addInPlace(path.scale(t));
    arrow.position.y += Math.sin(t * Math.PI) * lift;
    const slope = path.y + Math.cos(t * Math.PI) * Math.PI * lift;
    arrow.rotation.set(-Math.atan2(slope, Math.hypot(path.x, path.z)), Math.atan2(path.x, path.z), 0);
    arrow.scaling.setAll(1.15);

    const trail = this.models.trail.next();
    const long = Math.min(t * reach, isMagic ? 1.9 : 1.1);
    trail.rotation.copyFrom(arrow.rotation);
    trail.scaling.set(isMagic ? 0.075 : 0.035, isMagic ? 0.075 : 0.035, long);
    trail.position.copyFrom(arrow.position).subtractInPlace(path.scale((long / 2 + 0.2) / reach));
    if (isMagic) this.keep.glows.push({ x: arrow.position.x, y: arrow.position.y, z: arrow.position.z, isMagic: true, isFlame: false, seed: shot.id });
  }

  private drawRain(view: CameraView): void {
    for (let i = 0; i < 260; i++) {
      const drop = this.models.rain.next();
      const wide = view.distance * 0.75;
      const x = (((i * 0.618034) % 1) - 0.5) * wide * 2;
      const z = (((i * 0.754878) % 1) - 0.5) * wide * 1.4;
      const high = view.distance * 0.3; // well below the camera, however close it is
      const y = high - ((this.time * (17 + (i % 5)) + i * 3.7) % (high + 1));
      drop.position.set(view.x + x - y * 0.12, y, view.z + z);
      drop.rotation.z = -0.12;
      drop.scaling.setAll(view.distance / 48);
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
          crumb.position.set(effect.x + Math.cos(angle) * out, this.low + 0.4 + effect.age * (1 - effect.age) * 4, effect.z + Math.sin(angle) * out);
          crumb.rotation.y = angle + effect.age * 6;
          crumb.scaling.setAll(1 - effect.age);
        }
      } else {
        const reach = TOWERS[effect.kind === "splash" ? "cannon" : "frost"].splash / CELL;
        const ring = (effect.kind === "splash" ? this.models.ring : this.models.frostRing).next();
        ring.position.set(effect.x, this.low + 0.25, effect.z);
        const size = reach * Math.sqrt(effect.age);
        ring.scaling.set(size, 1 - effect.age, size);
      }
    }
    this.effects = this.effects.filter((e) => e.age < 1);
  }

  private drawCore(seconds: number): void {
    this.coreHurt = Math.max(0, this.coreHurt - seconds * 1.5);
    this.core.rotation.y = this.time * 0.6;
    this.core.position.y = this.coreHeight + Math.sin(this.time * 1.7) * 0.12;
    this.core.scaling.setAll(1 + this.coreHurt * 0.35);
    (this.core.material as StandardMaterial).emissiveColor = Color3.Lerp(
      Color3.FromHexString("#1a7fb0"), Color3.FromHexString("#ff2a2a"), this.coreHurt);
  }
}
