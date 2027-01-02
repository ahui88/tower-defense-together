// STAGE: draws the match. It only ever reads the simulation, never changes it.
// Every frame it puts a copy of the right model wherever something is.

import {
  Color3, Color4, DirectionalLight, DynamicTexture, Engine, HemisphericLight, Mesh, MeshBuilder, Quaternion,
  Scene, ShadowGenerator, StandardMaterial, TargetCamera, Vector3, VertexData, type InstancedMesh,
} from "../core/babylon";
import { CELL, ENEMIES, HERO, HEROES, RELIC, ROAR, SABOTAGE, TICKS_PER_SECOND, hasBoss, hasFlyers, statsOf, type TowerKind } from "../config/gameData";
import { MAX_PLAYERS, ROAD, ROCK, type Field, type Way } from "../config/maps";
import { cellX, cellY, spotOn, type Spot } from "../sim/paths";
import { towerCenter, type Enemy, type Hero, type Sim, type Shot, type SimEvent } from "../sim/sim";
import { ALWAYS, Fires } from "./fires";
import { FOV, eye, worldX, worldZ, type CameraView } from "./cameraMath";
import { Arrows, chance } from "./arrows";
import { BUILDS, EnemyArt, LAYER } from "./enemyArt";
import { GearArt } from "./gear";
import { roofOf } from "./pick";
import { Landmarks } from "./landmarks";
import { ModelFiles } from "./modelFiles";
import { Models } from "./models";
import { MOODS, type Mood, type MoodId } from "./moods";
import { WATER, buildMeadow, buildRiver } from "./river";
import { Smoke } from "./smoke";
import { Spells, reachOf } from "./spells";
import { TowerArt, type Blast } from "./towerArt";
import { HERO_BAR, HERO_ID, HeroArt, loadFigures } from "./heroArt";

export interface Ghost {
  kind: TowerKind;
  x: number;
  y: number;
  isAllowed: boolean;
  /** The route enemies of this lane would take, if it changes. */
  lane: number;
  newRoute: Spot[] | null;
}

/** A tower on its way through the network: shown at once, real a moment later. */
export interface Pending {
  kind: TowerKind;
  x: number;
  y: number;
}

/** Where the player is aiming a power. */
export interface Aim {
  x: number;
  y: number;
  /** In cells. */
  reach: number;
  isAllowed: boolean;
}

interface Effect {
  kind: "splash" | "crumbs" | "flash" | "streak" | "roar";
  x: number;
  y: number;
  z: number;
  /** Where a piercing arrow flies on to, and whom it meets on the way: [how far along, who]. */
  to?: Vector3;
  meets?: [at: number, id: number][];
  /** How far a splash reaches, in cells. */
  reach?: number;
  hasRing?: boolean;
  /** 0 when it starts, 1 when it's over. */
  age: number;
}

/** In seconds. */
const LIFE: Record<Effect["kind"], number> = { splash: 0.7, crumbs: 0.5, flash: 0.16, streak: 0.18, roar: 0.8 };
const [POWDER, SOOT, DUST, MIST] = ["#cfcac0", "#4a443f", "#7d6a50", "#c4e6f5"].map((hex) => Color3.FromHexString(hex)) as [Color3, Color3, Color3, Color3];

/** How high flyers keep their feet above the grass. */
const FLIGHT = 1.55;
/** How strongly the line under their way shows: always a little, and more when they are next. */
const TRAIL = { calm: 0.3, soon: 0.7 };
const HEAD_HEIGHT = (level: number) => 0.65 + Math.min(level, 3) * 0.25;
const GREEN = Color3.FromHexString("#4be07a");
const RED = Color3.FromHexString("#ff4a4a");
const GOLD = Color3.FromHexString("#ffd257");

/** How far a hero looks after the ground around their post. */
const reachOfHero = (sim: Sim, hero: Hero) => (HEROES[hero.id].shot ? sim.heroStats(hero).range : hero.id === "captain" ? HERO.aura : HERO.guards);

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
  /** The line that shows where flyers fly. */
  private trail: StandardMaterial | null = null;
  private readonly shadows: ShadowGenerator;
  private readonly towers: TowerArt;
  private readonly enemies: EnemyArt;
  private readonly arrows: Arrows;
  private readonly landmarks: Landmarks;
  /** One per seat. */
  private readonly heroes: HeroArt[];
  /** Arrows of a rain, on their way down. A negative age is still to come. */
  private falling: { x: number; z: number; age: number; seed: number }[] = [];
  /** 0 = clear, 1 = the full downpour that announces a Warlord. */
  private gloom = 0;
  /** The same for the snow before flyers. */
  private frost = 0;
  /** How thick the other weather is, 0 to 1. The HUD lays fog and sunlight over the picture. */
  readonly air = { fog: 0, sun: 0, wind: 0 };
  private readonly gear: GearArt;
  /** Saboteurs on their way down, from where they were on the roof. */
  private landing = new Map<number, { x: number; y: number; z: number; age: number }>();
  private gates: [number, number, number][] = [];
  private shrine: { spot: [number, number, number]; size: number } = { spot: [0, 0, 0], size: 1 };
  /** Simple shapes that make way for the detailed ones. */
  private standIns: Mesh[] = [];
  /** People and creatures: painted corners instead of pictures. */
  private readonly cloth: StandardMaterial;
  /** The banks of the river. */
  private readonly rock: StandardMaterial;
  private readonly smoke: Smoke;
  private readonly spells: Spells;
  /** Whether the detailed models are in. Until then the simple shapes stand in. */
  hasModels = false;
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
  private readonly reachPaint: StandardMaterial;
  private effects: Effect[] = [];
  /** Which way things face, so they turn instead of snapping. */
  private readonly facing = new Map<number, number>();
  private routes: Spot[][] = [];
  private routeSource: Int32Array | null = null;
  private time = 0;
  /** Whether this frame leaves a puff behind what flies: about 25 a second, however fast the computer is. */
  private isPuffing = false;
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
    const files = new ModelFiles(scene, shadows, "./models/");
    this.cloth = files.material("people");
    this.rock = files.ground("riverbank", "#a8987d");
    this.towers = new TowerArt(files, this.cloth);
    this.enemies = new EnemyArt(files, this.cloth);
    this.gear = new GearArt(files);
    this.arrows = this.enemies.arrows = new Arrows(files, this.cloth, scene);
    this.landmarks = new Landmarks(files);
    const figures = loadFigures(files, this.cloth);
    this.heroes = Array.from({ length: MAX_PLAYERS }, () => new HeroArt(scene, files, figures));
    this.smoke = new Smoke(scene);
    this.spells = new Spells(scene, files, this.cloth, this.smoke, this.towers);
    this.models.pools.push(...files.pools);
    this.models.pools.push(this.smoke.pool);
    this.fires = new Fires(scene);
    this.models.pools.push(...this.fires.pools);
    for (const layer of [LAYER.hidden, LAYER.enemies, LAYER.glow]) scene.setRenderingAutoClearDepthStencil(layer, false);
    // Health bars go over every body, or the outlines of hidden enemies would show through them.
    for (const bar of [this.models.barBack, this.models.barFill, this.models.barHot, this.models.barCold, this.models.barHero]) {
      bar.mesh.renderingGroupId = LAYER.glow;
      bar.mesh.material!.depthFunction = ALWAYS;
    }
    for (const pool of [...this.fires.pools, this.smoke.pool]) pool.mesh.renderingGroupId = LAYER.glow;
    // The game works without the pictures, so a failed download only means plainer towers.
    this.loaded = Promise.all([files.load(), this.towers.load(), this.landmarks.load()])
      .then(() => {
        this.hasModels = true;
        for (const mesh of this.standIns) mesh.isVisible = false;
      })
      .catch((error) => console.warn(error));
    this.setField(field);

    this.tile = MeshBuilder.CreateGround("tile", { width: 2.5, height: 2.5 }, scene);
    this.tile.position.y = 0.06;
    this.tilePaint = this.glass("tile", GREEN, 0.5);
    this.tile.material = this.tilePaint;
    this.reach = MeshBuilder.CreateDisc("reach", { radius: 1, tessellation: 48 }, scene);
    this.reach.rotation.x = Math.PI / 2;
    this.reach.position.y = 0.05;
    this.reachPaint = this.glass("reach", Color3.White(), 0.22);
    this.reach.material = this.reachPaint;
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
    this.sky.diffuse = Color3.FromHexString(mood.sky);
    this.sky.groundColor = Color3.FromHexString(mood.ground);
    this.sun.diffuse = Color3.FromHexString(mood.sun);
    const [x, y, z] = mood.sunFrom;
    this.sun.direction = new Vector3(-x, -y, -z);
    this.shadows.setDarkness(mood.shadows);
    this.cloth.emissiveColor.set(mood.people, mood.people, mood.people);
    this.towers.setMood(mood.fire);
    this.smoke.setMood(mood.smoke);
    this.arrows.setMood(mood.smoke);
    this.dim();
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
    if (this.field === field) {
      this.clear();
      return;
    }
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
      this.water = buildRiver(scene, field, this.shadows, keep, this.rock).water;
    } else {
      buildMeadow(scene, field, this.shadows, keep);
    }
    this.placeRocks(field, stone, keep);
    this.trail = null;
    if (field.flights.some((flight) => flight)) {
      const trail = (this.trail = paint("trail", "#000000"));
      trail.emissiveColor = Color3.FromHexString("#dff1ff");
      trail.backFaceCulling = false;
      trail.alpha = TRAIL.calm;
      for (const flight of field.flights) if (flight) this.drawTrail(flight, trail, keep);
    }
    const { low } = this;
    this.spells.groundAt = (x, z) => {
      const [cx, cy] = [Math.floor(x + width / 2), Math.floor(length / 2 - z)];
      return cx >= 0 && cy >= 0 && cx < width && cy < length && field.ground[cy * width + cx] === ROAD ? low : 0;
    };

    this.gates = [];
    this.standIns = [];
    const standIn = (mesh: Mesh): Mesh => {
      mesh.isVisible = !this.hasModels;
      this.standIns.push(mesh);
      return keep(mesh);
    };
    for (const gate of field.gates) {
      // Between the gate's two cells, at its far edge.
      const x = (cellX(field, gate[0]!) + cellX(field, gate[1]!) + 1) / 2 - width / 2;
      const z = length / 2 - cellY(field, gate[0]!) + 0.1;
      this.gates.push([x, 0, z]);
      for (const side of [-1.35, 1.35]) {
        const pillar = standIn(MeshBuilder.CreateBox("pillar", { width: 0.6, height: 2.3, depth: 0.6 }, scene));
        pillar.position.set(x + side, 1.15, z);
        pillar.material = stone;
      }
      const arch = standIn(MeshBuilder.CreateBox("arch", { width: 3.6, height: 0.5, depth: 0.7 }, scene));
      arch.position.set(x, 2.5, z);
      arch.material = stone;
    }

    const first = field.core[0]!;
    const atEdge = cellY(field, first) === length - 1;
    const coreX = (cellX(field, first) + cellX(field, field.core[1]!) + 1) / 2 - width / 2;
    const coreZ = length / 2 - cellY(field, first) - (atEdge ? 1.6 : 0);
    const pedestal = standIn(MeshBuilder.CreateCylinder("pedestal", { diameter: atEdge ? 3 : 2, height: 0.5, tessellation: 8 }, scene));
    pedestal.position.set(coreX, atEdge ? 0.1 : this.low + 0.1, coreZ);
    this.shrine = { spot: [coreX, atEdge ? -0.05 : this.low - 0.05, coreZ], size: atEdge ? 1.45 : 1 };
    this.coreHeight = atEdge ? 1.9 : this.low + 1.7;
    pedestal.material = stone;
    this.core = standIn(MeshBuilder.CreatePolyhedron("core", { type: 1, size: atEdge ? 0.85 : 0.65 }, scene));
    this.core.position.set(coreX, 1.9, coreZ);
    const glow = paint("core", "#36c9ff");
    glow.emissiveColor = Color3.FromHexString("#1a7fb0");
    this.core.material = glow;
  }

  /** Dashes on the ground right under the flight, where the reach of a tower counts. */
  private drawTrail(flight: Way, paint: StandardMaterial, keep: (mesh: Mesh) => Mesh): void {
    const [dash, gap, half, high] = [0.62, 0.42, 0.07, 0.08];
    const whole = flight.left[0]! / CELL;
    const spotAt = (along: number) => {
      const { x, y } = spotOn(flight, (whole - along) * CELL);
      return { x: worldX(this.field, x), z: worldZ(this.field, y) };
    };
    const data = new VertexData();
    const [positions, indices, normals]: number[][] = [[], [], []];
    // It starts outside the gate and ends before the shrine.
    for (let along = 1; along + dash < whole - 1.6; along += dash + gap) {
      const [a, b] = [spotAt(along), spotAt(along + dash)];
      const long = Math.hypot(b.x - a.x, b.z - a.z);
      const [sideX, sideZ] = [(-(b.z - a.z) / long) * half, ((b.x - a.x) / long) * half];
      const first = positions!.length / 3;
      for (const [p, side] of [[a, 1], [a, -1], [b, -1], [b, 1]] as const) {
        positions!.push(p.x + sideX * side, high, p.z + sideZ * side);
        normals!.push(0, 1, 0);
      }
      indices!.push(first, first + 1, first + 2, first, first + 2, first + 3);
    }
    Object.assign(data, { positions, indices, normals });
    const mesh = keep(new Mesh("trail", this.scene));
    data.applyToMesh(mesh);
    mesh.material = paint;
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
    this.coreHurt = 0;
    this.facing.clear();
    this.towers.clear();
    this.enemies.clear();
    this.smoke.clear();
    for (const hero of this.heroes) hero.clear();
    this.falling = [];
    this.gloom = this.frost = 0;
    Object.assign(this.air, { fog: 0, sun: 0, wind: 0 });
    this.landing.clear();
    this.dim();
    this.arrows.clear();
    this.spells.clear();
    this.routeSource = null;
  }

  /** Called after each tick with what happened in it. */
  notice(events: readonly SimEvent[]): void {
    for (const event of events) {
      if (event.type === "hit" && event.kind === "bolt") {
        if (this.hasModels) this.landArrow(event);
      } else if (event.type === "hit" && event.kind === "mage") {
        if (this.hasModels) this.landSpell(event);
      } else if (event.type === "hit") {
        const first = event.struck.length ? this.enemies.spotOf(event.struck[0]!) : undefined;
        this.explode(event.x, event.y, event.reach / CELL, true, first && ENEMIES[first.kind].flies ? first.y : this.low);
      } else if (event.type === "burst") {
        if (this.hasModels) this.spells.burst(worldX(this.field, event.x), event.isUp ? FLIGHT : this.low, worldZ(this.field, event.y));
      } else if (event.type === "kill") {
        const [x, z] = [worldX(this.field, event.x), worldZ(this.field, event.y)];
        const wasIce = this.enemies.fell(event.kind, x, z, ENEMIES[event.kind].flies ? this.spells.groundAt(x, z) : this.low ? this.low - 0.08 : 0);
        if (wasIce) {
          // Killed by an ice mage's level 4, its own burst is already in the list.
          if (!events.some((e) => e.type === "burst" && e.x === event.x && e.y === event.y)) this.spells.burst(x, ENEMIES[event.kind].flies ? FLIGHT : this.low, z);
        }
        else this.effects.push({ kind: "crumbs", x, z, y: this.low, age: 0 });
      } else if (event.type === "blow") {
        const art = this.heroes[event.player]!;
        const { x, z } = art.spot;
        art.struck(event.isSweep, Math.atan2(worldX(this.field, event.x) - x, worldZ(this.field, event.y) - z));
        for (const id of event.struck) {
          const spot = this.enemies.spotOf(id);
          if (!spot) continue;
          const yaw = Math.atan2(spot.x - x, spot.z - z);
          this.enemies.struck(id, yaw, 0, id, false);
          this.dust(spot.x, spot.y + 0.8, spot.z, yaw);
        }
      } else if (event.type === "rise") {
        this.heroes[event.player]!.rose();
      } else if (event.type === "power") {
        this.showPower(event);
      } else if (event.type === "rain") {
        this.pour(event);
      } else if (event.type === "fall" && event.isLastStand) {
        const [x, z] = [worldX(this.field, event.x), worldZ(this.field, event.y)];
        if (this.hasModels) this.spells.strike([new Vector3(...this.shrine.spot).addInPlaceFromFloats(0, 1.4, 0), new Vector3(x, this.low + 0.4, z)], 2.4, true);
        this.explode(event.x, event.y, 1.5, false);
      } else if (event.type === "reaction") {
        if (this.hasModels) this.showReaction(event);
      } else if (event.type === "blast") {
        this.explode(event.x, event.y, RELIC.stoneReach / CELL, false);
      } else if (event.type === "roar") {
        const [x, z] = [worldX(this.field, event.x), worldZ(this.field, event.y)];
        this.effects.push({ kind: "roar", x, z, y: this.low, age: 0, reach: ROAR.reach / CELL });
      } else if (event.type === "leak") {
        this.coreHurt = 1;
      }
    }
  }

  /** A short extra on top of the hit itself, on a few enemies at most. */
  private showReaction({ id, struck }: SimEvent & { type: "reaction" }): void {
    for (const enemy of struck.slice(0, 5)) {
      const spot = this.enemies.spotOf(enemy);
      if (!spot) continue;
      if (id === "icebreaker") this.spells.burst(spot.x, spot.y, spot.z);
      else if (id === "current") this.spells.landIce(spot.x, spot.y, spot.z, 0.5);
      else this.spells.landFire(spot.x, spot.y + 0.5, spot.z, id === "wildfire" ? 2 : 1);
    }
  }

  private showPower(event: SimEvent & { type: "power" }): void {
    const [x, z] = [worldX(this.field, event.x), worldZ(this.field, event.y)];
    const reach = HEROES[event.hero].power.reach / CELL;
    const art = this.heroes[event.player]!;
    if (event.hero !== "warden") art.struck(false, Math.atan2(x - art.spot.x, z - art.spot.z));
    this.effects.push({ kind: "roar", x, z, y: this.low, age: 0, reach });
    if (event.hero === "warden") {
      art.struck(true, 0);
      this.explode(event.x, event.y, reach);
      for (const id of event.struck) this.enemies.struck(id, 0, 0, id, false);
    } else if (event.hero === "runekeeper" && this.hasModels) {
      this.spells.landIce(x, this.low, z, reach);
      for (const id of event.struck) {
        const spot = this.enemies.spotOf(id);
        if (spot) this.spells.landIce(spot.x, spot.y, spot.z, 0.7);
      }
    }
  }

  /** One beat of the Huntress' rain. */
  private pour({ x: atX, y: atY, reach, struck }: SimEvent & { type: "rain" }): void {
    const [x, z] = [worldX(this.field, atX), worldZ(this.field, atY)];
    for (let i = 0; i < 18; i++) {
      const seed = Math.floor(this.time * 50) + i * 7;
      const out = Math.sqrt(chance(seed, 1)) * (reach / CELL);
      const angle = chance(seed, 2) * Math.PI * 2;
      this.falling.push({ x: x + Math.cos(angle) * out, z: z + Math.sin(angle) * out, age: -chance(seed, 3) * 1.6, seed });
    }
    for (const id of struck) this.enemies.struck(id, 0.8, 1.1, id, true);
  }

  private explode(atX: number, atY: number, reach: number, hasRing = true, y = this.low): void {
    const [x, z] = [worldX(this.field, atX), worldZ(this.field, atY)];
    this.effects.push({ kind: "splash", x, z, y, age: 0, reach, hasRing });
    for (let i = 0; i < 6; i++) {
      const angle = i * 1.05 + x * 5;
      const out = reach * 1.5;
      this.smoke.add({
        x, y: y + 0.25, z, dx: Math.cos(angle) * out, dy: 0.5, dz: Math.sin(angle) * out,
        size: 0.3, grow: reach * 0.53, life: 0.85, color: i % 2 ? SOOT : DUST, alpha: 0.7,
      });
    }
  }

  /** A spell arrives. */
  private landSpell(event: SimEvent & { type: "hit" }): void {
    const { path, level, isGreat, struck, from } = event;
    const [x, z] = [worldX(this.field, event.x), worldZ(this.field, event.y)];
    const yaw = Math.atan2(event.x - from.x, from.y - event.y);
    for (const id of struck) this.enemies.struck(id, yaw, 0, id, false);
    // Up in the air it bursts up there.
    const first = struck.length ? this.enemies.spotOf(struck[0]!) : undefined;
    const isUp = !!first && ENEMIES[first.kind].flies === true;
    const floor = isUp ? first.y : this.low;
    const chest = floor + 0.7;
    if (path === "fire" && isGreat) {
      this.explode(event.x, event.y, reachOf(event), false);
      this.spells.landMeteor(x, this.low, z, reachOf(event));
      if (this.low === 0) this.spells.addScorch(x, z, reachOf(event) * 2.1);
    } else if (path === "fire") {
      this.spells.landFire(x, chest, z, level);
    } else if (path === "ice") {
      this.spells.landIce(x, floor, z, reachOf(event));
    } else if (path === "storm") {
      const [towerX, towerZ] = [worldX(this.field, from.x), worldZ(this.field, from.y)];
      const [ox, oy, oz] = this.towers.originOf(towerX, towerZ, event.shot);
      const way = [new Vector3(towerX + ox, oy, towerZ + oz)];
      if (isGreat) {
        way.push(new Vector3(x, floor + 0.2, z));
        if (this.low === 0) this.spells.addScorch(x, z, 1.7);
        this.explode(event.x, event.y, reachOf(event) * 0.7, false);
      } else {
        for (const id of struck) {
          const spot = this.enemies.spotOf(id);
          if (spot) way.push(new Vector3(spot.x, spot.y + this.enemies.chestOf(spot.kind), spot.z));
        }
      }
      this.spells.strike(way, isGreat ? 2.4 : 0.55 + level * 0.2, isGreat);
    } else {
      this.smoke.add({ x, y: chest, z, dx: 0, dy: 0.3, dz: 0, size: 0.15, grow: 0.4, life: 0.4, color: MIST, alpha: 0.5 });
    }
  }

  /** An arrow arrives: it sticks in someone or in the ground, or flies on through. */
  private landArrow({ shot, x: hitX, y: hitY, from, struck, isThrough }: SimEvent & { type: "hit" }): void {
    const [x, z] = [worldX(this.field, hitX), worldZ(this.field, hitY)];
    const [dx, dy] = [hitX - from.x, hitY - from.y];
    const yaw = Math.atan2(dx, -dy);
    if (!isThrough) {
      const pitch = 0.3 + chance(shot, 5) * 0.25;
      for (const id of struck) this.enemies.struck(id, yaw, pitch, shot, true);
      if (struck.length === 0) this.groundArrow(x, z, yaw, false);
      else this.dust(x, (this.enemies.spotOf(struck[0]!)?.y ?? this.low) + 0.75, z, yaw);
      return;
    }
    const reach = Math.max(1, Math.hypot(dx, dy));
    const far = Math.max(1.05, statsOf("bolt", 4, "pierce").range / reach);
    const [toX, toZ] = [worldX(this.field, from.x + dx * far), worldZ(this.field, from.y + dy * far)];
    const past = reach * (far - 1);
    const meets = struck.map((id): [number, number] => {
      const track = this.enemies.spotOf(id);
      if (!track) return [0, id];
      return [(((track.x - x) * Math.sin(yaw) + (track.z - z) * Math.cos(yaw)) * CELL) / past, id];
    });
    const met = struck.map((id) => this.enemies.spotOf(id)).find((spot) => spot);
    const height = met && ENEMIES[met.kind].flies ? met.y + this.enemies.chestOf(met.kind) : this.pierceHeight;
    this.effects.push({ kind: "streak", age: 0, x, y: height, z, to: new Vector3(toX, 0.04, toZ), meets });
  }

  /** Low enough to hit, high enough to clear the river's banks. */
  private get pierceHeight(): number {
    return Math.max(this.low + 0.75, 0.16);
  }

  /** Stands an arrow in the ground, unless it fell in the river. */
  private groundArrow(x: number, z: number, yaw: number, isHeavy: boolean): void {
    const { field } = this;
    const [cx, cy] = [Math.floor(x + field.width / 2), Math.floor(field.length / 2 - z)];
    const isInside = cx >= 0 && cy >= 0 && cx < field.width && cy < field.length;
    if (field.isFixed && isInside && field.ground[cy * field.width + cx] === ROAD) {
      this.smoke.add({ x, y: this.low + 0.1, z, dx: 0, dy: 0.5, dz: 0, size: 0.12, grow: 0.3, life: 0.4, color: MIST, alpha: 0.6 });
      return;
    }
    this.arrows.stand(x, 0.17, z, yaw, isHeavy ? 0.42 : 0.75, isHeavy);
    this.dust(x, 0.08, z, yaw);
  }

  /** A pinch of dirt, thrown the way the arrow flew. */
  private dust(x: number, y: number, z: number, yaw: number): void {
    for (let i = 0; i < 2; i++) {
      const way = yaw + (i - 0.5) * 1.1;
      this.smoke.add({ x, y, z, dx: Math.sin(way) * 0.9, dy: 0.25, dz: Math.cos(way) * 0.9, size: 0.08, grow: 0.24, life: 0.38, color: DUST, alpha: 0.6 });
    }
  }

  /**
   * @param alpha how far we are between the last tick and the next, 0 to 1
   * @param seconds since the last frame
   */
  draw(sim: Sim, view: CameraView, alpha: number, seconds: number, ghost: Ghost | null, selected: number, pending: readonly Pending[] = [], me = 0, aim: Aim | null = null): void {
    this.isPuffing = Math.floor(this.time * 25) !== Math.floor((this.time + seconds) * 25);
    this.time += seconds;
    if (this.water) {
      this.water.uOffset = this.time * 0.02;
      this.water.vOffset = this.time * 0.035;
    }
    const [ex, ey, ez] = eye(view);
    this.camera.position.set(ex, ey, ez);
    this.camera.setTarget(new Vector3(view.x, 0, view.z));
    for (const pool of this.models.pools) pool.reset();
    this.towers.beginFrame(view.yaw);
    this.arrows.beginFrame(view.distance);
    this.spells.beginFrame(this.time, view.distance, view.yaw, this.isPuffing);

    this.drawRoute(sim, ghost);
    this.drawTowers(sim, ghost, selected);
    this.drawPending(pending);
    this.drawEnemies(sim, alpha, seconds, view.yaw);
    this.drawClimbers(sim, alpha);
    this.drawHeroes(sim, alpha, seconds, view.yaw);
    this.drawPost(sim, me, selected === HERO_ID && !ghost);
    if (aim) this.drawAim(aim);
    this.drawRains(sim, seconds);
    // Forget which way the dead were looking.
    if (this.facing.size > 2 * (sim.enemies.length + sim.towers.length) + 100) {
      for (const id of this.facing.keys()) if (id < 0 && !sim.enemy(-id)) this.facing.delete(id);
    }
    this.drawShots(sim, alpha);
    this.drawEffects(seconds);
    this.drawCore(seconds);
    if (this.hasModels) {
      this.enemies.endFrame(seconds);
      this.arrows.endFrame(seconds);
      for (const { a, b, seed, often } of this.towers.arcs) this.spells.drawArc(a, b, seed, often);
      for (const { x, y, z, charge, seed } of this.towers.clouds) this.spells.drawCloud(x, y, z, charge, seed);
      for (const fire of sim.fires) this.spells.drawGroundFire(fire, worldX(this.field, fire.x), this.low + 0.05, worldZ(this.field, fire.y));
      this.spells.draw(seconds);
    }
    for (const blast of this.towers.blasts) this.blast(blast);
    this.smoke.draw(seconds, view.yaw);
    this.fires.draw(this.towers.glows, this.mood.fire, this.time, view.yaw);
    this.gatherClouds(sim, seconds);
    if (this.trail) this.trail.alpha = TRAIL.calm + (TRAIL.soon - TRAIL.calm) * this.frost;
    if (this.frost > 0) this.drawSnow(view, this.frost);
    // With weather that counts, it only rains when it rains.
    const always = this.mood.isRaining && !sim.setup.weather ? 1 : 0;
    if (always || this.gloom > 0) this.drawRain(view, always + this.gloom);
    if (this.air.wind > 0) this.drawWind(view, this.air.wind);

    for (const pool of this.models.pools) pool.finish();
    this.scene.render();
  }

  private drawRoute(sim: Sim, ghost: Ghost | null): void {
    if (this.routeSource !== sim.distance) {
      this.routeSource = sim.distance;
      this.routes = sim.field.gates.map((_, player) => sim.routeSpots(player));
    }
    const { field } = sim;
    const close = Math.min(1, Math.max(0.4, this.camera.position.y / 26)); // smaller up close
    this.routes.forEach((usual, player) => {
      const isNew = ghost?.newRoute && ghost.lane === player;
      const pool = isNew ? this.models.newDot : this.models.dot;
      (isNew ? ghost.newRoute! : usual).forEach((spot, i) => {
        const dot = pool.next();
        dot.position.set(worldX(field, spot.x), this.low + 0.04, worldZ(field, spot.y));
        // A ripple that runs from the gate to the core.
        const phase = (((i - this.time * 9) % 9) + 9) % 9;
        dot.scaling.setAll((1 + Math.max(0, phase - 6) * 0.45) * (field.isFixed ? 0.55 : 0.85) * close);
      });
    });
  }

  private drawTowers(sim: Sim, ghost: Ghost | null, selected: number): void {
    for (const tower of sim.towers) {
      const x = worldX(this.field, towerCenter(tower.x));
      const z = worldZ(this.field, towerCenter(tower.y));
      if (sim.players > 1) this.models.flags[tower.owner]!.next().position.set(x - 0.78, 0.3, z - 0.78);
      if (tower.rally > 0) this.towers.glows.push({ x, y: 1.3, z, isMagic: false, isFlame: false, seed: tower.id, size: 2.2 + 0.5 * Math.sin(this.time * 14 + tower.id) });
      const target = sim.enemy(tower.aim);
      const wanted = target ? Math.atan2(worldX(this.field, target.x) - x, worldZ(this.field, target.y) - z) : null;
      if (this.hasModels) {
        const facing = wanted === null ? this.facing.get(tower.id) ?? 0 : this.turn(tower.id, wanted, 0.2);
        this.towers.draw({ id: tower.id, kind: tower.kind, level: tower.level, path: tower.path, x, y: 0, z, facing, hasTarget: wanted !== null, wait: tower.wait, charge: tower.charge }, this.time);
      } else {
        const model = this.models.towers[tower.kind][Math.min(tower.level, 3) - 1]!;
        model.base.next().position.set(x, 0, z);
        this.placeHead(model.head.next(), tower.kind, tower.level, tower.id, x, z, wanted);
      }
    }

    const shown = ghost ?? sim.towers.find((t) => t.id === selected) ?? null;
    this.reachPaint.emissiveColor = Color3.White();
    this.reachPaint.alpha = 0.22;
    this.reach.isVisible = !!shown;
    this.tile.isVisible = !!shown;
    if (!shown) return;
    const x = worldX(this.field, towerCenter(shown.x));
    const z = worldZ(this.field, towerCenter(shown.y));
    const reach = ("level" in shown ? sim.statsNow(shown.kind, shown.level, shown.path) : sim.statsNow(shown.kind, 1, null)).range / CELL;
    this.reach.position.set(x, 0.05, z);
    this.reach.scaling.set(reach, reach, 1);
    this.tile.position.set(x, 0.06, z);
    this.tilePaint.emissiveColor = ghost && !ghost.isAllowed ? RED : GREEN;
    if (ghost) {
      if (this.hasModels) {
        this.towers.draw({ id: 0, kind: ghost.kind, level: 1, path: null, x, y: 0, z, facing: 0, hasTarget: false, wait: 0, charge: 0 }, this.time);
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
      if (this.hasModels) {
        const sunk = tower.kind === "cannon" ? -0.5 : -0.9;
        this.towers.draw({ id: -1, kind: tower.kind, level: 1, path: null, x, y: sunk, z, facing: 0, hasTarget: false, wait: 0, charge: 0 }, this.time);
        continue;
      }
      this.models.towers[tower.kind][0]!.base.next().position.set(x, -0.25, z); // still rising
    }
  }

  private placeHead(head: InstancedMesh, kind: TowerKind, level: number, id: number, x: number, z: number, wanted: number | null): void {
    head.position.set(x, HEAD_HEIGHT(level), z);
    if (kind === "mage") head.rotation.y = this.time * 0.8 + id;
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
      let { x, z } = this.enemySpot(enemy, alpha);
      let heading = this.headingOf(sim, enemy);
      if (enemy.held > 0) {
        // Face to face with a hero it lunges, just when the rules let it hit.
        const far = (art: HeroArt) => Math.hypot(art.spot.x - x, art.spot.z - z);
        const { x: hx, z: hz } = this.heroes.slice(0, sim.players).reduce((a, b) => (far(b) < far(a) ? b : a)).spot;
        heading = Math.atan2(hx - x, hz - z);
        const beat = (((sim.tick + alpha + enemy.id + 4) % TICKS_PER_SECOND) / TICKS_PER_SECOND) * 3.4;
        const lunge = beat < 1 ? Math.sin(beat * Math.PI) * 0.28 : 0;
        x += Math.sin(heading) * lunge;
        z += Math.cos(heading) * lunge;
      }
      const facing = this.turn(-enemy.id, heading, Math.min(1, seconds * 10));
      let wade = this.feetOf(enemy, x, z);
      const from = this.landing.get(enemy.id);
      if (from) {
        // Down from the roof in an arc.
        from.age += seconds / 0.45;
        if (from.age >= 1) this.landing.delete(enemy.id);
        else {
          x = from.x + (x - from.x) * from.age;
          z = from.z + (z - from.z) * from.age;
          wade = from.y + (wade - from.y) * from.age ** 2 + Math.sin(from.age * Math.PI) * 0.35;
        }
      }
      if (this.hasModels) {
        this.enemies.draw(enemy.id, enemy.kind, x, wade, z, facing, this.mood.fire, this.towers.glows, enemy.frozen > 0);
        if (enemy.kind === "saboteur") this.gear.draw("hood", enemy.kind, x, wade, z, facing);
        else if (sim.isReadyFor(enemy, sim.lesson)) this.gear.draw(sim.lesson!, enemy.kind, x, wade, z, facing);
        this.spells.drawSuffering(enemy, x, wade, z, facing);
      } else {
        const body = this.models.enemies[enemy.kind].next();
        body.rotation.y = facing;
        body.position.set(x, wade + Math.abs(Math.sin((this.time * ENEMIES[enemy.kind].speed) / 12 + enemy.id)) * 0.12, z);
      }

      if (enemy.slowTicks > 0 && !this.hasModels) {
        const chill = this.models.chill.next();
        chill.position.set(x, this.low + 0.1, z);
        chill.scaling.setAll(enemy.kind === "brute" ? 0.62 : 0.42);
      }
      if (enemy.health < enemy.maxHealth) {
        const width = enemy.kind === "boss" ? 2 : enemy.kind === "brute" ? 1.1 : 0.8;
        const height = BUILDS[enemy.kind].bar + 0.25; // clear of the arrows in its back
        const part = enemy.health / enemy.maxHealth;
        this.placeBar(this.models.barBack.next(), x, wade + 0.08 + height, z, width + 0.08, 0.2, towardCamera);
        const shift = (-width * (1 - part)) / 2;
        const isHot = enemy.burnTicks > 0;
        const isCold = enemy.slowTicks > 0 || enemy.frozen > 0;
        const colors = isHot && isCold ? [this.models.barHot, this.models.barCold] : [isHot ? this.models.barHot : isCold ? this.models.barCold : this.models.barFill];
        colors.forEach((fill, i) => {
          // A touch closer to the camera, so it always sits on top of its background.
          const up = colors.length > 1 ? 0.03 - i * 0.06 : 0;
          this.placeBar(fill.next(), x + along[0] * shift - Math.sin(yaw) * (0.04 - up), wade + 0.13 + height + up,
            z + along[1] * shift - Math.cos(yaw) * (0.04 - up), width * part, 0.12 / colors.length, towardCamera);
        });
      }
    }
  }

  /** How high it stands, or flies: over the towers, and down on the crystal at the end. */
  private feetOf(enemy: Enemy, x: number, z: number): number {
    const wade = this.low ? this.low - 0.08 : 0;
    if (!ENEMIES[enemy.kind].flies) return wade;
    const [coreX, , coreZ] = this.shrine.spot;
    const near = Math.min(1, Math.max(0, (Math.hypot(coreX - x, coreZ - z) - 2.2) / 3.5));
    const bob = Math.sin(this.time * 2.1 + enemy.id) * 0.12;
    return wade * (1 - near) + near * (FLIGHT + bob);
  }

  private headingOf(sim: Sim, enemy: Enemy): number {
    const points = sim.wayOf(enemy)?.points;
    if (points) {
      const leg = Math.min(enemy.leg, points.length - 2);
      return Math.atan2(points[leg + 1]!.x - points[leg]!.x, points[leg]!.y - points[leg + 1]!.y);
    }
    return Math.atan2(cellX(this.field, enemy.to) - cellX(this.field, enemy.from), cellY(this.field, enemy.from) - cellY(this.field, enemy.to));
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
      if (this.hasModels) {
        if (shot.kind === "bolt") this.drawArrow(sim, shot, t);
        else if (shot.kind === "cannon") this.drawLob(sim, shot, t);
        else this.drawSpell(sim, shot, t);
        continue;
      }
      const x = shot.fromX + (shot.toX - shot.fromX) * t;
      const y = shot.fromY + (shot.toY - shot.fromY) * t;
      const start = HEAD_HEIGHT(shot.level) + 0.7;
      const arc = shot.kind === "cannon" ? Math.sin(t * Math.PI) * 1.6 : 0;
      this.models.shots[shot.kind].next().position.set(worldX(this.field, x), start + (this.low + 0.5 - start) * t + arc, worldZ(this.field, y));
    }
  }

  /** Where a shot began: at the hands of an archer, a mage or a hero. */
  private startOf(sim: Sim, shot: Shot): Vector3 {
    const [x, z] = [worldX(this.field, shot.fromX), worldZ(this.field, shot.fromY)];
    if (shot.hero) {
      const player = sim.heroes.findIndex((hero) => hero.id === shot.hero && Math.hypot(hero.x - shot.fromX, hero.y - shot.fromY) < CELL);
      const hand = player < 0 ? { x, y: this.heightAt(x, z) + 1.25, z } : this.heroes[player]!.hand();
      return new Vector3(hand.x, hand.y, hand.z);
    }
    const [ox, oy, oz] = this.towers.originOf(x, z, shot.id);
    return new Vector3(x + ox, oy, z + oz);
  }

  /** The roof this saboteur is up on, if there is one. */
  private roofUnder(sim: Sim, enemy: number): { x: number; y: number; z: number } | undefined {
    const climber = enemy ? sim.climbers.find((c) => c.enemy.id === enemy) : undefined;
    const tower = climber && sim.towers.find((t) => t.id === climber.tower);
    return tower && { x: worldX(this.field, towerCenter(tower.x)), y: roofOf(tower.kind, tower.level), z: worldZ(this.field, towerCenter(tower.y)) };
  }

  private drawArrow(sim: Sim, shot: Shot, t: number): void {
    const target = sim.enemy(shot.target);
    const roof = this.roofUnder(sim, shot.target);
    const spot = target && this.enemies.spotOf(target.id);
    const isUp = target && ENEMIES[target.kind].flies;
    const high = roof ? roof.y + this.enemies.chestOf("saboteur") : shot.path === "pierce" && !isUp ? this.pierceHeight : (isUp && spot ? spot.y : this.low) + (target ? this.enemies.chestOf(target.kind) : 0.2);
    const at = this.arrows.drawShot(shot, t, this.startOf(sim, shot), new Vector3(worldX(this.field, shot.toX), high, worldZ(this.field, shot.toY)));
    // It catches fire on the way, so not straight from the bow.
    if (at && t > 0.35 && sim.flameOn(shot)) this.spells.flame(at.x, at.y - 0.12, at.z, 0.5, shot.id);
  }

  private drawSpell(sim: Sim, shot: Shot, t: number): void {
    const target = sim.enemy(shot.target);
    const spot = target && ENEMIES[target.kind].flies ? this.enemies.spotOf(target.id) : undefined;
    const roof = this.roofUnder(sim, shot.target);
    const high = roof ? roof.y + this.enemies.chestOf("saboteur") : (spot ? spot.y : this.low) + (shot.isGreat && !spot ? 0.2 : target ? this.enemies.chestOf(target.kind) : 0.3);
    this.spells.drawShot(shot, t, this.startOf(sim, shot), new Vector3(worldX(this.field, shot.toX), high, worldZ(this.field, shot.toY)));
  }

  /** An iron ball trailing smoke. */
  private drawLob(sim: Sim, shot: Shot, t: number): void {
    const target = sim.enemy(shot.target);
    const flyer = target && ENEMIES[target.kind].flies ? this.enemies.spotOf(target.id) : undefined;
    const [towerX, towerZ] = [worldX(this.field, shot.fromX), worldZ(this.field, shot.fromY)];
    const [ox, oy, oz] = this.towers.originOf(towerX, towerZ, shot.id);
    const [toX, toY, toZ] = [worldX(this.field, shot.toX), (flyer?.y ?? this.low) + 0.3, worldZ(this.field, shot.toY)];
    const x = towerX + ox + (toX - towerX - ox) * t;
    const y = oy + (toY - oy) * t + Math.sin(t * Math.PI) * 1.1;
    const z = towerZ + oz + (toZ - towerZ - oz) * t;
    const ball = this.models.ball.next();
    ball.position.set(x, y, z);
    ball.scaling.setAll(0.8 + shot.level * 0.15);
    if (this.isPuffing) this.smoke.add({ x, y, z, dx: 0, dy: 0.15, dz: 0, size: 0.22, grow: 0.25, life: 0.45, color: SOOT, alpha: 0.55 });
    if (shot.level === 3) this.towers.glows.push({ x, y, z, isMagic: false, isFlame: false, seed: shot.id, size: 0.5 });
  }

  /** Fire and smoke out of a gun. */
  private blast({ x, y, z, facing, level }: Blast): void {
    this.effects.push({ kind: "flash", x, z, y, age: 0 });
    for (let i = 0; i < 4 + level; i++) {
      const spread = facing + (i % 3 - 1) * 0.35;
      const push = 1 + i * 0.7;
      this.smoke.add({
        x, y, z, dx: Math.sin(spread) * push, dy: 0.15 + (i % 2) * 0.12, dz: Math.cos(spread) * push,
        size: 0.18, grow: 0.42 + level * 0.09, life: 0.8 + i * 0.08, color: POWDER, alpha: 0.75,
      });
    }
  }

  /** Rain comes in before a Warlord does, and lasts until it is gone. */
  private gatherClouds(sim: Sim, seconds: number): void {
    const shown = sim.setup.weather && !sim.isOver ? sim.forecast[sim.isBetweenWaves ? sim.wave : sim.wave - 1] : undefined;
    for (const id of ["fog", "sun", "wind"] as const) this.air[id] = Math.max(0, Math.min(1, this.air[id] + (shown === id ? seconds : -seconds) / 4));
    const areFlyersComing = shown ? shown === "snow" : !sim.isOver && ((sim.isBetweenWaves && hasFlyers(sim.wave + 1)) || sim.enemies.some((e) => ENEMIES[e.kind].flies) || (sim.phase === "wave" && hasFlyers(sim.wave)));
    const frost = Math.max(0, Math.min(1, this.frost + (areFlyersComing ? seconds : -seconds) / 4));
    if (frost !== this.frost) {
      this.frost = frost;
      this.dim();
    }
    const isComing = shown ? shown === "rain" : !sim.isOver && ((sim.isBetweenWaves && hasBoss(sim.wave + 1)) || sim.isBossHere);
    const next = Math.max(0, Math.min(1, this.gloom + (isComing ? seconds : -seconds) / 4));
    if (next === this.gloom) return;
    this.gloom = next;
    this.dim();
  }

  /** The light of the mood, darker the more it rains for a Warlord. */
  private dim(): void {
    const next = this.gloom;
    const dim = 1 - (this.mood.isRaining ? 0.1 : 0.2) * next;
    this.sky.intensity = this.mood.skyPower * dim;
    this.sun.intensity = this.mood.sunPower * (1 - 0.3 * next);
    // Snow light: paler and colder.
    this.sun.diffuse = Color3.Lerp(Color3.FromHexString(this.mood.sun), new Color3(0.72, 0.84, 1), this.frost * 0.75);
    const back = Color3.Lerp(Color3.FromHexString(this.mood.back), new Color3(0.8, 0.87, 0.93).scale(Math.min(1, this.mood.skyPower * 1.6)), this.frost * 0.5);
    const sad = Color3.Lerp(back, new Color3(0.27, 0.31, 0.34).scale(Math.min(1, this.mood.skyPower * 1.5)), next * 0.7);
    this.scene.clearColor = new Color4(sad.r, sad.g, sad.b, 1);
  }

  private drawSnow(view: CameraView, power: number): void {
    for (let i = 0; i < 240 * power; i++) {
      const flake = this.models.snow.next();
      const wide = view.distance * 0.75;
      const high = view.distance * 0.32;
      const y = high - ((this.time * (1.7 + (i % 5) * 0.35) + i * 3.7) % (high + 0.5));
      const drift = Math.sin(this.time * 0.8 + i) * 0.5;
      flake.position.set(view.x + (((i * 0.618034) % 1) - 0.5) * wide * 2 + drift, y, view.z + (((i * 0.754878) % 1) - 0.5) * wide * 1.4 + drift * 0.6);
      flake.scaling.setAll((view.distance / 30) * (0.7 + (i % 4) * 0.18));
    }
  }

  private drawHeroes(sim: Sim, alpha: number, seconds: number, yaw: number): void {
    const [coreX, , coreZ] = this.shrine.spot;
    this.heroes.forEach((art, i) => {
      const hero = sim.heroes[i];
      if (!hero) return art.hide();
      const x = worldX(this.field, hero.lastX + (hero.x - hero.lastX) * alpha);
      const z = worldZ(this.field, hero.lastY + (hero.y - hero.lastY) * alpha);
      // They climb the bank rather than jumping up or down it.
      const ground = this.heightAt(x, z) - (this.low ? 0.04 : 0);
      const { spot } = art;
      const isNear = Math.hypot(x - spot.x, z - spot.z) < 1;
      const y = isNear ? spot.y + (ground - spot.y) * Math.min(1, seconds * 12) : ground;
      const enemy = sim.enemy(hero.aim);
      const at = enemy ? { x: worldX(this.field, enemy.x), z: worldZ(this.field, enemy.y) } : this.roofUnder(sim, hero.aim);
      const wanted = at ? Math.atan2(at.x - x, at.z - z) : null;
      const home = Math.atan2(worldX(this.field, hero.post.x) - coreX, worldZ(this.field, hero.post.y) - coreZ);
      if (this.hasModels) art.draw(sim, hero, x, y, z, wanted, home, seconds, this.towers.glows);
      else {
        Object.assign(spot, { x, y, z });
        const body = this.models.hero.next();
        body.position.set(x, y, z);
        body.rotation.y = wanted ?? home;
        body.scaling.y = hero.down > 0 ? 0.45 : 1;
      }
      if (sim.players > 1) {
        const flag = this.models.flags[i]!.next();
        flag.position.set(x - 0.45, y + 0.1, z - 0.35);
      }
      const most = sim.heroStats(hero).health;
      if (most === 0) return; // nobody can hurt those who fight from afar
      const part = hero.down > 0 ? 1 - hero.down / HERO.downTicks : hero.health / most;
      if (part >= 1) return;
      const towardCamera = Quaternion.RotationYawPitchRoll(yaw, 1.02, 0);
      const width = 1.25;
      const shift = (-width * (1 - part)) / 2;
      this.placeBar(this.models.barBack.next(), x, y + HERO_BAR, z, width + 0.1, 0.24, towardCamera);
      this.placeBar(this.models.barHero.next(), x + Math.cos(yaw) * shift, y + HERO_BAR, z - Math.sin(yaw) * shift, width * part, hero.down > 0 ? 0.07 : 0.15, towardCamera);
    });
  }

  /** The spot your hero guards, while selected or still far from it. When selected, also how far they reach from there. */
  private drawPost(sim: Sim, me: number, isSelected: boolean): void {
    const hero = sim.heroes[me]!;
    const { post } = hero;
    if (!isSelected && Math.hypot(hero.x - post.x, hero.y - post.y) <= HERO.guards) return;
    const x = worldX(this.field, post.x);
    const z = worldZ(this.field, post.y);
    if (isSelected) this.showReach(x, z, reachOfHero(sim, hero) / CELL);
    const ring = this.models.ring.next();
    ring.position.set(x, this.heightAt(x, z) + 0.12, z);
    const size = 0.5 + 0.06 * Math.sin(this.time * 5);
    ring.scaling.set(size, 1, size);
  }

  private showReach(x: number, z: number, reach: number): void {
    this.reach.isVisible = true;
    this.reach.position.set(x, 0.05, z);
    this.reach.scaling.set(reach, reach, 1);
  }

  /** Where a power would land. */
  private drawAim({ x: atX, y: atY, reach, isAllowed }: Aim): void {
    const [x, z] = [worldX(this.field, atX), worldZ(this.field, atY)];
    this.showReach(x, z, reach);
    this.reachPaint.emissiveColor = isAllowed ? GOLD : RED;
    this.reachPaint.alpha = 0.34;
    const ring = this.models.ring.next();
    ring.position.set(x, this.heightAt(x, z) + 0.2, z);
    ring.scaling.set(reach, 1, reach);
  }

  private drawRains(sim: Sim, seconds: number): void {
    for (const rain of sim.rains) {
      const [x, z] = [worldX(this.field, rain.x), worldZ(this.field, rain.y)];
      const ring = this.models.ring.next();
      ring.position.set(x, this.low + 0.2, z);
      ring.scaling.set(rain.reach / CELL, 0.6, rain.reach / CELL);
    }
    for (const fall of this.falling) {
      fall.age += seconds / 0.32;
      if (fall.age < 0) continue;
      const to = new Vector3(fall.x, this.low + 0.1, fall.z);
      if (fall.age < 1) this.arrows.drawShot({ id: fall.seed, path: null }, fall.age, to.add(new Vector3(-2.2, 9, -1.4)), to);
      else this.groundArrow(fall.x, fall.z, 1, false);
    }
    this.falling = this.falling.filter((fall) => fall.age < 1);
  }

  /** How high the ground is: lower in the river. */
  heightAt(x: number, z: number): number {
    return this.spells.groundAt(x, z);
  }

  /** Where a player's hero is drawn, for clicking on them. */
  heroSpot(player: number): { x: number; y: number; z: number } {
    return this.heroes[player]!.spot;
  }

  private drawRain(view: CameraView, power: number): void {
    for (let i = 0; i < 260 * power; i++) {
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

  /** Streaks and leaves that race across the screen, whichever way the map lies. */
  private drawWind(view: CameraView, power: number): void {
    const [cos, sin] = [Math.cos(view.yaw), Math.sin(view.yaw)];
    const wide = view.distance * 0.8;
    for (let i = 0; i < 130 * power; i++) {
      const isLeaf = i % 3 === 0;
      const copy = (isLeaf ? this.models.leaf : this.models.rain).next();
      const speed = (isLeaf ? 9 : 26) + (i % 5) * 2;
      const x = (((i * 0.618034 * wide * 2 + this.time * speed) % (wide * 2)) + wide * 2) % (wide * 2) - wide;
      const z = (((i * 0.754878) % 1) - 0.5) * wide * 1.3;
      const y = 0.5 + ((i * 0.37) % 1) * view.distance * 0.16 + Math.sin(this.time * 2.4 + i) * (isLeaf ? 0.5 : 0.1);
      copy.position.set(view.x + x * cos + z * sin, y, view.z - x * sin + z * cos);
      if (isLeaf) copy.rotation.set(this.time * 5 + i, this.time * 3 + i * 2, i);
      else copy.rotation.set(0, view.yaw, Math.PI / 2);
      const size = (view.distance / (isLeaf ? 15 : 30)) * (0.8 + (i % 4) * 0.15);
      copy.scaling.set(size, isLeaf ? size : size * 3.4, size); // long streaks
    }
  }

  /** Up the wall in a few leaps, and then at the crew until someone comes. */
  private drawClimbers(sim: Sim, alpha: number): void {
    for (const { enemy, tower: id, ticks } of sim.climbers) {
      const tower = sim.towers.find((t) => t.id === id);
      if (!tower) continue;
      const [cx, cz] = [worldX(this.field, towerCenter(tower.x)), worldZ(this.field, towerCenter(tower.y))];
      const [rx, rz] = [worldX(this.field, enemy.x), worldZ(this.field, enemy.y)];
      const far = Math.max(0.01, Math.hypot(rx - cx, rz - cz));
      // On the side he came from, between the crew and the edge.
      const [tx, tz] = [cx + ((rx - cx) / far) * 0.42, cz + ((rz - cz) / far) * 0.42];
      const roof = roofOf(tower.kind, tower.level);
      const t = Math.min(1, (ticks + alpha) / SABOTAGE.climb);
      const isUp = t >= 1;
      const over = Math.min(1, t * 1.25);
      const shake = isUp ? Math.sin(this.time * 17 + id) * 0.05 : 0;
      const x = rx + (tx - rx) * over + shake;
      const z = rz + (tz - rz) * over - shake;
      const y = this.low + (roof - this.low) * over + Math.sin(over * Math.PI) * 0.5 + (isUp ? Math.abs(Math.sin(this.time * 9 + id)) * 0.08 : 0);
      const facing = Math.atan2(cx - rx, cz - rz) + (isUp ? Math.sin(this.time * 6 + id) * 0.5 : 0);
      if (this.hasModels) {
        this.enemies.draw(enemy.id, "saboteur", x, y, z, facing, this.mood.fire, this.towers.glows);
        this.gear.draw("hood", "saboteur", x, y, z, facing);
      } else this.models.enemies.saboteur.next().position.set(x, y, z);
      this.landing.set(enemy.id, { x, y, z, age: 0 });
      if (isUp && this.isPuffing && Math.floor(this.time * 20) % 3 === 0) {
        this.smoke.add({ x: cx, y: roof + 0.2, z: cz, dx: Math.sin(this.time * 7) * 0.3, dy: 0.7, dz: Math.cos(this.time * 5) * 0.3, size: 0.22, grow: 0.4, life: 1, color: SOOT, alpha: 0.5 });
      }
    }
  }

  private drawEffects(seconds: number): void {
    const { glows } = this.towers;
    for (const effect of this.effects) {
      effect.age += seconds / LIFE[effect.kind];
      const { x, y, z, age } = effect;
      if (age >= 1) {
        if (effect.to) this.groundArrow(effect.to.x, effect.to.z, Math.atan2(effect.to.x - x, effect.to.z - z), true);
        continue;
      }
      const fade = 1 - age;
      if (effect.kind === "flash") {
        glows.push({ x, y, z, isMagic: false, isFlame: true, seed: x, size: 1.6 * fade });
        continue;
      }
      if (effect.kind === "roar") {
        const ring = this.models.ring.next();
        ring.position.set(x, y + 0.5, z);
        ring.scaling.set(effect.reach! * Math.sqrt(age), 1.5 * fade, effect.reach! * Math.sqrt(age));
        continue;
      }
      if (effect.kind === "streak") {
        const { to, meets } = effect as Required<Effect>;
        const yaw = Math.atan2(to.x - x, to.z - z);
        // It meets them one after another, not all at once.
        effect.meets = meets.filter(([at, id]) => {
          if (at > age) return true;
          const spot = this.enemies.spotOf(id);
          this.enemies.struck(id, yaw, 0, id, false);
          if (spot) this.dust(spot.x, y + 0.1, spot.z, yaw);
          return false;
        });
        this.arrows.drawThrough(new Vector3(x, y, z), to, age);
        continue;
      }
      // Bone, earth or ice flying about.
      const count = effect.kind === "crumbs" ? 5 : 8;
      for (let i = 0; i < count; i++) {
        const angle = (i * Math.PI * 2) / count + x * 7;
        const out = age * (effect.kind === "crumbs" ? 0.8 : 1.3) * (0.6 + ((i * 7) % 5) / 6);
        const crumb = (effect.kind === "crumbs" ? this.models.crumbs : this.models.dirt).next();
        const high = effect.kind === "crumbs" ? 3.2 : 5;
        crumb.position.set(x + Math.cos(angle) * out, y + 0.3 + age * fade * high, z + Math.sin(angle) * out);
        crumb.rotation.set(age * 8 + i, angle + age * 6, 0);
        crumb.scaling.setAll(fade * (0.6 + (i % 3) * 0.3));
      }
      if (effect.kind === "crumbs") continue;
      // A thin ring shows how far it reaches.
      const t = Math.min(1, age * 2.2);
      if (t < 1) {
        const reach = effect.reach! * Math.sqrt(t);
        if (effect.hasRing) {
          const ring = this.models.ring.next();
          ring.position.set(x, y + 0.2, z);
          ring.scaling.set(reach, 1 - t, reach);
        }
        glows.push({ x, y: y + 0.4, z, isMagic: false, isFlame: true, seed: z, size: effect.reach! * 1.5 * (1 - t), isLow: true });
      }
    }
    this.effects = this.effects.filter((e) => e.age < 1);
  }

  private drawCore(seconds: number): void {
    this.coreHurt = Math.max(0, this.coreHurt - seconds * 1.5);
    if (this.hasModels) {
      const { glows } = this.towers;
      for (const gate of this.gates) this.landmarks.drawGate(gate, glows);
      this.landmarks.drawShrine(this.shrine.spot, this.shrine.size, this.coreHurt, this.time, glows);
      return;
    }
    this.core.rotation.y = this.time * 0.6;
    this.core.position.y = this.coreHeight + Math.sin(this.time * 1.7) * 0.12;
    this.core.scaling.setAll(1 + this.coreHurt * 0.35);
    (this.core.material as StandardMaterial).emissiveColor = Color3.Lerp(
      Color3.FromHexString("#1a7fb0"), Color3.FromHexString("#ff2a2a"), this.coreHurt);
  }
}
