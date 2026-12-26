// TOWERS: weathered stone, iron and fire. The models come from art/build_towers.py and
// art/build_people.py; this file puts them together and makes them move.
//
//   Bolt:   a square keep with one archer per level. Level 4 is a rune tower whose mage makes the
//           arrows pierce, or a spiked fort with five archers who shoot together
//   Cannon: a low round bastion. The gun turns, kicks back and smokes; its crew covers its ears
//   Frost:  a slim ruin with ice growing out of its cracks and a shard floating in iron claws

import { Color3, Mesh, MeshBuilder, type Scene, type StandardMaterial } from "../core/babylon";
import { TOWERS, TOWER_KINDS, type PathId, type TowerKind } from "../config/gameData";
import type { ModelFiles } from "./modelFiles";
import { Copies } from "./models";
import { makePlots } from "./plots";

type Pose = "rest" | "draw" | "loose" | "cast";
type Person = "ranger" | "guard" | "mage";

interface TowerInfo {
  /** Height of the boards people stand on. */
  deck: number;
  flames: [x: number, y: number, z: number][];
}

/** The names of the files. */
const BUILDING: Record<TowerKind, string> = { bolt: "keep", cannon: "cannon", frost: "frost" };

/** People are bigger than they'd really be, or you couldn't see them from up here. */
const PERSON_SIZE = 0.5;

/** Buildings leave a strip of their ground free, so neighbors don't melt into one big castle. */
const SLIM = 0.8;
/** And they are lower than built, so a tower hides less of the one behind it. */
const LOW: Record<TowerKind, number> = { bolt: 0.65, cannon: 0.74, frost: 0.68 };

/** Who stands where on the keep. */
const CREW: Record<string, { who: Person; x: number; z: number }[]> = {
  bolt1: [{ who: "ranger", x: 0, z: 0 }],
  bolt2: [{ who: "guard", x: -0.3, z: -0.2 }, { who: "guard", x: 0.3, z: 0.2 }],
  bolt3: [{ who: "guard", x: -0.38, z: 0.3 }, { who: "guard", x: 0.4, z: -0.12 }, { who: "guard", x: -0.24, z: -0.42 }],
  "bolt4-pierce": [{ who: "guard", x: -0.42, z: 0.36 }, { who: "guard", x: 0.44, z: -0.02 }, { who: "guard", x: -0.42, z: -0.42 }, { who: "mage", x: 0.12, z: -0.42 }],
  "bolt4-volley": [{ who: "guard", x: -0.42, z: 0.4 }, { who: "guard", x: 0.4, z: 0.12 }, { who: "guard", x: 0, z: 0 }, { who: "guard", x: -0.38, z: -0.3 }, { who: "guard", x: 0.36, z: -0.44 }],
};

/** Gunners stand behind the gun and walk around with it. */
const GUNNERS: { x: number; z: number }[][] = [
  [{ x: -0.4, z: -0.38 }],
  [{ x: -0.44, z: -0.36 }, { x: 0.44, z: -0.36 }],
  [{ x: -0.48, z: -0.34 }, { x: 0.48, z: -0.34 }],
];
/** The mouth of the gun, from the middle of the deck: forward and up. */
const MUZZLE: [forward: number, up: number][] = [[0.4, 0.62], [0.53, 0.68], [0.6, 0.72]];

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
  /** How big the light is; 1 if left out. */
  size?: number;
}

/** A gun that went off this frame. */
export interface Blast {
  x: number;
  y: number;
  z: number;
  facing: number;
  level: number;
}

interface Watch {
  wait: number;
  shots: number;
  /** The last frame this tower was drawn. */
  seen: number;
  /** When it last fired. */
  at: number;
}

export interface TowerLook {
  id: number;
  kind: TowerKind;
  level: number;
  path: PathId | null;
  x: number;
  y: number;
  z: number;
  /** Where the crew looks. */
  facing: number;
  /** Whether they have someone to shoot at. */
  hasTarget: boolean;
  /** Ticks until the next shot, as in the rules. */
  wait: number;
}

export class TowerArt {
  /** Fire and magic of this frame, for the stage to light up. */
  readonly glows: Glow[] = [];
  readonly blasts: Blast[] = [];
  readonly splinter: Copies;
  private readonly plots: Record<TowerKind, Copies>;
  /** By look: "bolt1", "bolt4-volley", … */
  private readonly walls: Record<string, Copies>;
  private readonly runes: Record<string, Copies>;
  /** Plain blocks hidden inside each tower. They throw the shadow, which saves thousands of triangles. */
  private readonly shades: Record<string, Copies>;
  private readonly people = new Map<string, Copies>();
  private readonly guns: Copies[];
  private readonly shards: Copies[];
  private info = {} as Record<string, Record<string, TowerInfo>>;
  private readonly watches = new Map<number, Watch>();
  /** Where the last shots of a tower left from, by the tower's middle. */
  private readonly origins = new Map<string, [number, number, number][]>();
  private frame = 0;
  private readonly ice: StandardMaterial;

  constructor(private readonly files: ModelFiles, cloth: StandardMaterial) {
    const levels = [1, 2, 3];
    const looks = TOWER_KINDS.flatMap((kind) => [...levels, ...TOWERS[kind].paths.map((path) => `4-${path.id}`)].map((look) => ({ kind, look })));
    const each = (make: (kind: TowerKind, look: number | string) => Copies) =>
      Object.fromEntries(looks.map(({ kind, look }) => [`${kind}${look}`, make(kind, look)]));
    this.plots = makePlots(files, files.scene);
    this.walls = each((kind, look) => files.painted(`${BUILDING[kind]}${look}`));

    const dark = files.material("inside");
    dark.diffuseColor = Color3.FromHexString("#120f0d"); // what you see through the window slits
    this.shades = each((kind, look) => {
      const block = shadeOf(kind, look, files.scene);
      block.name = `${kind}Shade${look}`;
      block.material = dark;
      return files.pool(new Copies(block, files.shadows));
    });
    const glowing = (name: string, hex: string) => {
      const material = files.material(name);
      material.disableLighting = true;
      material.emissiveColor = Color3.FromHexString(hex);
      return material;
    };
    const runes = glowing("runes", "#7fd8ff");
    this.runes = {
      "bolt4-pierce": files.model("keep4-pierce-glow", runes, false),
      cannon3: files.model("cannon3-glow", glowing("embers", "#ff8a2a"), false),
      frost2: files.model("frost2-glow", runes, false),
      frost3: files.model("frost3-glow", runes, false),
    };
    for (const name of ["ranger-rest", "ranger-draw", "ranger-loose", "guard-rest", "guard-draw", "guard-loose",
      "mage-rest", "mage-cast", "gunner-rest", "gunner-fire"]) {
      this.people.set(name, files.model(name, cloth, false));
    }
    this.guns = levels.map((level) => files.model(`gun${level}`, cloth, true));
    this.ice = files.material("ice");
    this.shards = levels.map((level) => files.model(`shard${level}`, this.ice, true));
    this.splinter = files.model("splinter", this.ice, false);
  }

  async load(): Promise<void> {
    this.info = JSON.parse(new TextDecoder().decode(await this.files.file("towers.json")));
  }

  /** Ice shines a little by itself, more so in the dark. */
  setMood(fire: number): void {
    this.ice.emissiveColor.set(0.18 + fire * 0.2, 0.26 + fire * 0.24, 0.34 + fire * 0.26);
  }

  clear(): void {
    this.watches.clear();
    this.origins.clear();
  }

  beginFrame(): void {
    this.glows.length = 0;
    this.blasts.length = 0;
    this.frame += 1;
    // Forget towers that were sold.
    if (this.frame % 300 === 0) for (const [id, watch] of this.watches) if (watch.seen < this.frame - 5) this.watches.delete(id);
  }

  draw(tower: TowerLook, time: number): void {
    const { id, kind, level, path, x, y, z, wait } = tower;
    const look = `${level}${path ? `-${path}` : ""}`;
    const info = this.info[BUILDING[kind]]![look]!;
    this.plots[kind].next().position.set(x, 0.03, z);
    for (const copies of [this.walls, this.shades, this.runes]) {
      const part = copies[kind + look]?.next();
      part?.position.set(x, y, z);
      part?.scaling.set(SLIM, LOW[kind], SLIM);
    }
    info.flames.forEach(([fx, fy, fz], i) => {
      this.glows.push({ x: x + fx * SLIM, y: y + fy * LOW[kind], z: z + fz * SLIM, isMagic: path === "pierce" && i < 2, isFlame: true, seed: id * 7 + i });
    });

    let watch = this.watches.get(id);
    if (!watch) this.watches.set(id, (watch = { wait, shots: 0, at: -9, seen: 0 }));
    watch.seen = this.frame;
    const hasFired = wait > watch.wait; // the rules just started the countdown again
    if (hasFired) {
      watch.shots += 1;
      watch.at = time;
    }
    watch.wait = wait;
    const deck = y + info.deck * LOW[kind];
    if (kind === "bolt") this.drawArchers(tower, CREW[kind + look]!, deck, watch, hasFired, time);
    else if (kind === "cannon") this.drawGun(tower, deck, watch, hasFired, time);
    else this.drawIce(tower, deck, watch, time);
  }

  private drawArchers({ id, path, x, z, facing, hasTarget, wait }: TowerLook, team: (typeof CREW)[string], deck: number, watch: Watch, hasFired: boolean, time: number): void {
    const together = path === "volley";
    const archers = team.filter((p) => p.who !== "mage").length;
    const shooter = watch.shots % archers;
    if (hasFired) {
      // The one who was drawing lets go, and the next one gets ready.
      const from = together ? team : [team[shooter]!];
      this.origins.set(`${x},${z}`, from.map((p) => {
        // Arrows first show at the edge of the roof, or those from the back row would cut through the wall.
        const ahead = Math.max(0.4, 0.8 - (p.x * Math.sin(facing) + p.z * Math.cos(facing)) * SLIM);
        return [p.x * SLIM + Math.sin(facing) * ahead, deck + 1.5 * PERSON_SIZE, p.z * SLIM + Math.cos(facing) * ahead];
      }));
    }
    const { cooldown } = TOWERS.bolt;
    const isLoosing = wait > cooldown * 0.72;
    const isDrawing = hasTarget && wait < cooldown * 0.5;
    team.forEach((person, i) => {
      let pose: Pose = "rest";
      if (person.who === "mage") pose = hasTarget && wait > cooldown * 0.35 ? "cast" : "rest";
      else if (isLoosing && (together || i === shooter)) pose = "loose";
      else if (isDrawing && (together || i === (watch.shots + 1) % archers)) pose = "draw";
      // Standing still, they look around a little, each in their own rhythm.
      const turn = facing + (hasTarget ? 0 : Math.sin(time * 0.35 + id * 2.1 + i * 1.7) * 0.7);
      this.placePerson(`${person.who}-${pose}`, x + person.x * SLIM, deck + Math.sin(time * 1.6 + i * 2 + id) * 0.006, z + person.z * SLIM, turn);
      if (person.who !== "mage") return;
      const [sx, sy, sz] = STAFF[pose === "cast" ? "cast" : "rest"];
      this.glows.push({
        x: x + person.x * SLIM + (sx * Math.cos(turn) + sz * Math.sin(turn)) * PERSON_SIZE,
        y: deck + sy * PERSON_SIZE,
        z: z + person.z * SLIM + (-sx * Math.sin(turn) + sz * Math.cos(turn)) * PERSON_SIZE,
        isMagic: true, isFlame: false, seed: id * 7 + 5,
      });
    });
  }

  private drawGun({ id, level, x, z, facing, hasTarget, wait }: TowerLook, deck: number, watch: Watch, hasFired: boolean, time: number): void {
    const [sin, cos] = [Math.sin(facing), Math.cos(facing)];
    const [forward, up] = MUZZLE[level - 1]!.map((n) => n * SLIM) as [number, number];
    if (hasFired) {
      this.origins.set(`${x},${z}`, [[sin * forward, deck + up, cos * forward]]);
      this.blasts.push({ x: x + sin * (forward + 0.1), y: deck + up, z: z + cos * (forward + 0.1), facing, level });
    }
    // Thrown back at once, pushed forward again slowly.
    const since = time - watch.at;
    const kick = since < 0.05 ? since / 0.05 : Math.max(0, 1 - (since - 0.05) / 0.55) ** 2;
    const gun = this.guns[level - 1]!.next();
    gun.position.set(x - sin * kick * 0.17, deck, z - cos * kick * 0.17);
    gun.rotation.set(-kick * 0.09, facing, 0);
    gun.scaling.setAll(SLIM);
    if (level === 3) this.glows.push({ x, y: deck + 0.62 * SLIM, z, isMagic: false, isFlame: false, seed: id, size: 0.6 });

    const { cooldown } = TOWERS.cannon;
    const isFiring = (hasTarget && wait < cooldown * 0.3) || wait > cooldown * 0.72;
    GUNNERS[level - 1]!.forEach(({ x: side, z: back }, i) => {
      const spot = { x: side * SLIM, z: back * SLIM };
      const looks = facing + (hasTarget ? 0 : Math.sin(time * 0.3 + id + i * 2.4) * 0.5);
      this.placePerson(`gunner-${isFiring && i === 0 ? "fire" : "rest"}`,
        x + spot.x * cos + spot.z * sin, deck + Math.sin(time * 1.4 + i * 2 + id) * 0.006, z - spot.x * sin + spot.z * cos, looks);
    });
  }

  private drawIce({ id, level, x, z }: TowerLook, deck: number, watch: Watch, time: number): void {
    const since = time - watch.at;
    const pulse = Math.max(0, 1 - since / 0.5);
    const high = deck + (0.42 + level * 0.07) * LOW.frost + Math.sin(time * 1.3 + id) * 0.035;
    const shard = this.shards[level - 1]!.next();
    shard.position.set(x, high, z);
    shard.rotation.y = time * 0.5 + id;
    shard.scaling.setAll((1 + pulse * 0.16) * SLIM);
    // A preview (id 0 or less) must not move the shots of the tower it hovers over.
    if (id > 0) this.origins.set(`${x},${z}`, [[0, high + 0.2, 0]]);
    this.glows.push({ x, y: high, z, isMagic: true, isFlame: false, seed: id * 7, size: 1 + level * 0.25 + pulse * 1.2 });
    const splinters = [0, 3, 6][level - 1]!;
    for (let i = 0; i < splinters; i++) {
      const angle = (i * Math.PI * 2) / splinters + time * 0.9 + id;
      const splinter = this.splinter.next();
      const far = (0.44 + pulse * 0.25) * SLIM;
      splinter.position.set(x + Math.cos(angle) * far, high + Math.sin(time * 1.7 + i * 2) * 0.09, z + Math.sin(angle) * far);
      splinter.rotation.set(0.3, -angle, 0.35);
      splinter.scaling.setAll(0.85);
    }
  }

  private placePerson(name: string, x: number, y: number, z: number, turn: number): void {
    const body = this.people.get(name)!.next();
    body.position.set(x, y, z);
    body.rotation.y = turn;
    body.scaling.setAll(PERSON_SIZE);
  }

  /** Where the latest shot of the tower standing here came from, measured from its middle. */
  originOf(x: number, z: number, shot: number): [number, number, number] {
    const all = this.origins.get(`${x},${z}`) ?? [[0, 2, 0]];
    return all[shot % all.length]!; // the arrows of one volley have numbers in a row
  }
}

/** A rough copy of a tower's outline, slightly smaller, so it stays hidden inside. */
function shadeOf(kind: TowerKind, look: number | string, scene: Scene): Mesh {
  const level = typeof look === "number" ? look : 4;
  const isVolley = look === "4-volley";
  const parts: Mesh[] = [];
  const add = (mesh: Mesh, x: number, y: number, z: number) => {
    mesh.position.set(x, y, z);
    parts.push(mesh);
  };
  const box = (width: number, height: number) => MeshBuilder.CreateBox("p", { width, depth: width, height }, scene);
  const round = (bottom: number, top: number, height: number) =>
    MeshBuilder.CreateCylinder("p", { diameterBottom: bottom, diameterTop: top, height, tessellation: 12 }, scene);
  if (kind === "bolt") {
    const top = isVolley ? 2.0 : [1.2, 1.55, 1.95, 2.3][level - 1]!;
    add(box(1.36, top), 0, top / 2, 0);
    add(box(1.62, 0.1), 0, top + 0.04, 0);
    if (level >= 3 && !isVolley) {
      add(round(0.44, 0.44, 0.8), 0.62, top + 0.45, 0.62);
      add(round(0.7, 0, 0.72), 0.62, top + 1.22, 0.62);
    }
  } else if (kind === "cannon") {
    const top = [0.62, 0.82, 1.02][level - 1]!;
    add(round(1.4, 1.36, top), 0, top / 2, 0);
    if (level > 1) {
      const tall = top + (level === 2 ? 0 : 0.18);
      for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const) add(box(0.16, tall), x * 0.763, tall / 2, z * 0.763);
    }
  } else {
    const top = [1.0, 1.3, 1.65][level - 1]!;
    add(round(0.72, 0.46, top), 0, top / 2, 0);
    if (level > 1) {
      const tall = level === 2 ? 0.6 : 0.9;
      for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const) add(box(0.1, tall), x * 0.73, tall / 2, z * 0.73);
    }
  }
  return Mesh.MergeMeshes(parts, true)!;
}
