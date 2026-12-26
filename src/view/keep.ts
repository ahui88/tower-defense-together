// KEEP: the Bolt tower. An old stone keep with archers on its deck who turn, draw and shoot.
// The models come from art/build_keep.py and art/build_archers.py.
//
//   Level 1: two rangers on a crumbling keep
//   Level 2: three veterans in mail, taller walls, braziers and banners
//   Level 3: two veterans and a mage, whose runes light up the walls and the arrows

import {
  Color3, Mesh, MeshBuilder, StandardMaterial, Texture, VertexData, type Scene, type ShadowGenerator,
} from "../core/babylon";
import { TOWERS } from "../config/gameData";
import { Copies } from "./models";

declare global {
  interface Window {
    /** The one-file build carries its models inside itself. */
    PACKED_MODELS?: Record<string, string>;
  }
}

type Pose = "rest" | "draw" | "loose" | "cast";
type Person = "ranger" | "guard" | "mage";

interface KeepInfo {
  /** Height of the boards the archers stand on. */
  deck: number;
  flames: [x: number, y: number, z: number][];
}

/** People are bigger than they'd really be, or you couldn't see them from up here. */
const PERSON_SIZE = 0.52;

/** Who stands where on the deck. */
const CREW: { who: Person; x: number; z: number }[][] = [
  [{ who: "ranger", x: -0.27, z: -0.2 }, { who: "ranger", x: 0.27, z: 0.2 }],
  [{ who: "guard", x: -0.3, z: -0.27 }, { who: "guard", x: 0.32, z: -0.12 }, { who: "guard", x: -0.12, z: 0.32 }],
  [{ who: "guard", x: -0.33, z: 0.1 }, { who: "guard", x: 0.3, z: -0.3 }, { who: "mage", x: -0.1, z: -0.3 }],
];

/** Where the mage's staff ends, resting and casting, in meters like the models. */
const STAFF: Record<"rest" | "cast", [number, number, number]> = { rest: [0.31, 2.05, 0.2], cast: [0.35, 2.36, 0.66] };

export interface Glow {
  x: number;
  y: number;
  z: number;
  isMagic: boolean;
  /** A burning flame, or only a point of light. */
  isFlame: boolean;
  seed: number;
}

interface Crew {
  wait: number;
  shooter: number;
  shots: number;
}

export class KeepArt {
  readonly pools: Copies[] = [];
  /** Fire and magic of this frame, for the stage to light up. */
  readonly glows: Glow[] = [];
  isReady = false;
  private readonly cloth: StandardMaterial;

  private readonly walls: Copies[];
  private readonly runes: Copies;
  /** A plain block hidden inside each keep. It throws the shadow, which saves thousands of triangles. */
  private readonly shades: Copies[];
  private readonly people = new Map<string, Copies>();
  private info: Record<string, KeepInfo> = {};
  private readonly crews = new Map<number, Crew>();
  /** Where the last arrow of a tower left from, by the tower's middle. */
  private readonly origins = new Map<string, [number, number, number]>();

  constructor(private readonly scene: Scene, private readonly shadows: ShadowGenerator) {
    const cloth = this.material("people");
    this.cloth = cloth;
    const dark = this.material("inside");
    dark.diffuseColor = Color3.FromHexString("#120f0d"); // what you see through the window slits
    this.walls = [1, 2, 3].map((level) => this.empty(`keep${level}`, this.material(`keep${level}`), false));
    this.shades = [1.2, 1.55, 1.95].map((top, i) => {
      const wall = MeshBuilder.CreateBox("p", { width: 1.36, depth: 1.36, height: top }, scene);
      wall.position.y = top / 2;
      const deck = MeshBuilder.CreateBox("p", { width: 1.62, depth: 1.62, height: 0.1 }, scene);
      deck.position.y = top + 0.04;
      const parts = [wall, deck];
      if (i === 2) {
        const stair = MeshBuilder.CreateCylinder("p", { diameter: 0.44, height: 0.8, tessellation: 8 }, scene);
        stair.position.set(0.62, top + 0.45, 0.62);
        const roof = MeshBuilder.CreateCylinder("p", { diameterTop: 0, diameterBottom: 0.7, height: 0.72, tessellation: 10 }, scene);
        roof.position.set(0.62, top + 1.22, 0.62);
        parts.push(stair, roof);
      }
      const block = Mesh.MergeMeshes(parts, true)!;
      block.name = `shade${i + 1}`;
      block.material = dark;
      const copies = new Copies(block, shadows);
      this.pools.push(copies);
      return copies;
    });
    const rune = this.material("runes");
    rune.disableLighting = true;
    rune.emissiveColor = Color3.FromHexString("#7fd8ff");
    this.runes = this.empty("keep3-glow", rune, false);
    for (const name of ["ranger-rest", "ranger-draw", "ranger-loose", "guard-rest", "guard-draw", "guard-loose", "mage-rest", "mage-cast"]) {
      this.people.set(name, this.empty(name, cloth, false));
    }
  }

  private material(name: string): StandardMaterial {
    const material = new StandardMaterial(name, this.scene);
    material.specularColor = Color3.Black();
    return material;
  }

  private empty(name: string, material: StandardMaterial, hasShadow = true): Copies {
    const mesh = new Mesh(name, this.scene);
    mesh.material = material;
    const copies = new Copies(mesh, hasShadow ? this.shadows : undefined);
    this.pools.push(copies);
    return copies;
  }

  /** Until this is done, the stage draws the simple tower instead. */
  async load(base: string): Promise<void> {
    const get = async (name: string): Promise<ArrayBuffer> => {
      const packed = window.PACKED_MODELS?.[name];
      if (packed) return Uint8Array.from(atob(packed), (c) => c.charCodeAt(0)).buffer;
      const answer = await fetch(base + name);
      if (!answer.ok) throw new Error(`Couldn't load ${name}`);
      return answer.arrayBuffer();
    };
    const picture = (name: string) => {
      const packed = window.PACKED_MODELS?.[name];
      return packed ? `data:image/webp;base64,${packed}` : base + name;
    };
    const jobs = [...this.walls, this.runes, ...this.people.values()].map(async (copies) => {
      readMesh(await get(`${copies.mesh.name}.bin`)).applyToMesh(copies.mesh);
    });
    const pictures = this.walls.map((copies, i) => new Promise<void>((done, fail) => {
      const material = copies.mesh.material as StandardMaterial;
      const load = (name: string, then: () => void) =>
        new Texture(picture(name), this.scene, false, true, undefined, then, () => fail(new Error(`Couldn't load ${name}`)));
      material.diffuseTexture = load(`keep${i + 1}.webp`, () => {
        material.bumpTexture = load(`keep${i + 1}-n.webp`, done);
        material.bumpTexture.level = 0.9;
      });
    }));
    this.info = JSON.parse(new TextDecoder().decode(await get("keep.json")));
    await Promise.all([...jobs, ...pictures]);
    this.isReady = true;
  }

  /** Keeps the archers visible at night. */
  setMood(lift: number): void {
    this.cloth.emissiveColor.set(lift, lift, lift);
  }

  clear(): void {
    this.crews.clear();
    this.origins.clear();
  }

  beginFrame(): void {
    this.glows.length = 0;
  }

  /**
   * @param facing where the crew looks
   * @param hasTarget whether they have someone to shoot at
   * @param wait ticks until the next shot, as in the rules
   */
  draw(id: number, level: number, x: number, y: number, z: number, facing: number, hasTarget: boolean, wait: number, time: number): void {
    const info = this.info[level]!;
    this.walls[level - 1]!.next().position.set(x, y, z);
    this.shades[level - 1]!.next().position.set(x, y, z);
    if (level === 3) this.runes.next().position.set(x, y, z);
    info.flames.forEach(([fx, fy, fz], i) => {
      this.glows.push({ x: x + fx, y: y + fy, z: z + fz, isMagic: level === 3 && i < 2, isFlame: true, seed: id * 7 + i });
    });

    let crew = this.crews.get(id);
    if (!crew) this.crews.set(id, (crew = { wait: 0, shooter: 0, shots: 0 }));
    const team = CREW[level - 1]!;
    const archers = team.filter((p) => p.who !== "mage").length;
    if (wait > crew.wait) {
      // The rules just fired: the one who was drawing lets go, and the next one gets ready.
      crew.shots += 1;
      crew.shooter = crew.shots % archers;
      const from = team[crew.shooter]!;
      this.origins.set(`${x},${z}`, [
        from.x + Math.sin(facing) * 0.4, y + info.deck + 1.5 * PERSON_SIZE, from.z + Math.cos(facing) * 0.4,
      ]);
    }
    crew.wait = wait;
    const { cooldown } = TOWERS.bolt;
    const isLoosing = wait > cooldown * 0.72;
    const isDrawing = hasTarget && wait < cooldown * 0.5;

    team.forEach((person, i) => {
      let pose: Pose = "rest";
      if (person.who === "mage") pose = hasTarget && wait > cooldown * 0.35 ? "cast" : "rest";
      else if (isLoosing && i === crew.shooter) pose = "loose";
      else if (isDrawing && i === (crew.shots + 1) % archers) pose = "draw";
      const body = this.people.get(`${person.who}-${pose}`)!.next();
      // Standing still, they look around a little, each in their own rhythm.
      const idle = hasTarget ? 0 : Math.sin(time * 0.35 + id * 2.1 + i * 1.7) * 0.7;
      const turn = facing + idle;
      body.position.set(x + person.x, y + info.deck + Math.sin(time * 1.6 + i * 2 + id) * 0.006, z + person.z);
      body.rotation.y = turn;
      body.scaling.setAll(PERSON_SIZE);
      if (person.who !== "mage") return;
      const [sx, sy, sz] = STAFF[pose === "cast" ? "cast" : "rest"];
      this.glows.push({
        x: x + person.x + (sx * Math.cos(turn) + sz * Math.sin(turn)) * PERSON_SIZE,
        y: y + info.deck + sy * PERSON_SIZE,
        z: z + person.z + (-sx * Math.sin(turn) + sz * Math.cos(turn)) * PERSON_SIZE,
        isMagic: true, isFlame: false, seed: id * 7 + 5,
      });
    });
  }

  /** Where the latest arrow of the tower standing here left the bow, measured from its middle. */
  originOf(x: number, z: number): [number, number, number] {
    return this.origins.get(`${x},${z}`) ?? [0, 2, 0];
  }
}

/** The small file format of our build scripts: counts, positions, normals, uvs or colors, corners. */
function readMesh(buffer: ArrayBuffer): VertexData {
  const [corners, indices, extra] = new Uint32Array(buffer, 0, 3) as unknown as [number, number, number];
  let at = 12;
  const floats = (count: number) => {
    const part = new Float32Array(buffer, at, count);
    at += count * 4;
    return part;
  };
  const data = new VertexData();
  data.positions = floats(corners * 3);
  data.normals = floats(corners * 3);
  const rest = floats(corners * extra);
  if (extra === 2) data.uvs = rest;
  if (extra === 3) {
    const colors = new Float32Array(corners * 4).fill(1);
    for (let i = 0; i < corners; i++) colors.set(rest.subarray(i * 3, i * 3 + 3), i * 4);
    data.colors = colors;
  }
  data.indices = new Uint16Array(buffer, at, indices);
  return data;
}

