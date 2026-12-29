// TOWERS: weathered stone, iron and fire. The models come from art/build_towers.py,
// art/build_people.py, art/build_archer.py and art/build_mage.py; this file puts them together and makes them move.
//
//   Bolt:   a square keep with one archer per level. Level 4 is a rune tower whose elf mage makes the
//           arrows pierce, or a spiked fort with five archers who shoot together.
//           On both, the archers wear long capes
//   Cannon: a low round bastion. The gun turns, kicks back and smokes; its crew covers its ears
//   Mage:   a slim round tower, open at the top. Fire, ice or lightning slowly takes it over.
//           From level 2 an elf mage helps. She is only for show: the damage is the same

import { Color3, Color4, Vector3, Mesh, MeshBuilder, type Scene, type StandardMaterial } from "../core/babylon";
import { TOWERS, TOWER_KINDS, statsOf, type PathId, type TowerKind } from "../config/gameData";
import type { ModelFiles } from "./modelFiles";
import { Copies } from "./models";
import { makePlots, type Ground } from "./plots";

type Pose = "rest" | "draw" | "loose" | "cast";
type Person = "archer" | "mage";

/** Who stands on a Mage's tower. */
const ROBED: Record<string, string> = { none: "novice", fire: "pyro", ice: "cryo", storm: "stormer" };
/** Where the mage and his helper stand from level 2, on opposite sides and clear of the ice shard. */
const PAIR = { mage: { x: 0.2, z: 0.14 }, elf: { x: -0.12, z: -0.21 } };
/** The iron rods of the lightning towers: how many, turned how far, how far out and how high they end. */
const RODS = [null, null, { count: 2, turn: 2.5, out: 0.59, up: 2.07 }, { count: 3, turn: 0.6, out: 0.59, up: 2.43 }, { count: 4, turn: 0.6, out: 0.66, up: 2.24 }];

interface TowerInfo {
  /** Height of the boards people stand on. */
  deck: number;
  flames: [x: number, y: number, z: number][];
}

/** The names of the files. */
const BUILDING: Record<TowerKind, string> = { bolt: "keep", cannon: "cannon", mage: "mage", wall: "block" };

/** People are bigger than they'd really be, or you couldn't see them from up here. */
const PERSON_SIZE = 0.5;

/** Buildings leave a strip of their ground free, so neighbors don't melt into one big castle. */
const SLIM = 0.8;
/** Except walls: a row of them has to read as one. */
const slimOf = (kind: TowerKind) => (kind === "wall" ? 1.03 : SLIM);
/** And they are lower than built, so a tower hides less of the one behind it. */
const LOW: Record<TowerKind, number> = { bolt: 0.65, cannon: 0.74, mage: 0.7, wall: 0.72 };

/** Who stands where on the keep. */
const CREW: Record<string, { who: Person; x: number; z: number }[]> = {
  bolt1: [{ who: "archer", x: 0, z: 0 }],
  bolt2: [{ who: "archer", x: -0.3, z: -0.2 }, { who: "archer", x: 0.3, z: 0.2 }],
  bolt3: [{ who: "archer", x: -0.38, z: 0.3 }, { who: "archer", x: 0.4, z: -0.12 }, { who: "archer", x: -0.24, z: -0.42 }],
  "bolt4-pierce": [{ who: "archer", x: -0.42, z: 0.36 }, { who: "archer", x: 0.44, z: -0.02 }, { who: "archer", x: -0.42, z: -0.42 }, { who: "mage", x: 0.12, z: -0.42 }],
  "bolt4-volley": [{ who: "archer", x: -0.42, z: 0.4 }, { who: "archer", x: 0.4, z: 0.12 }, { who: "archer", x: 0, z: 0 }, { who: "archer", x: -0.38, z: -0.3 }, { who: "archer", x: 0.36, z: -0.44 }],
};

/** Gunners stand behind the gun and walk around with it. */
const GUNNERS: { x: number; z: number }[][] = [
  [{ x: -0.4, z: -0.38 }],
  [{ x: -0.44, z: -0.36 }, { x: 0.44, z: -0.36 }],
  [{ x: -0.48, z: -0.34 }, { x: 0.48, z: -0.34 }],
];
/** Where the gun is lit, behind the middle of the deck. */
const FUSE = -0.2;
/** The lighting pole points a little to the gunner's right. */
const POLE_TURN = 0.21;
/** The mouth of the gun, from the middle of the deck: forward and up. */
const MUZZLE: [forward: number, up: number][] = [[0.4, 0.62], [0.53, 0.68], [0.6, 0.72]];

/** The size of the rune, with its glow. Higher than it looks, because you see it from above. */
const RUNE = { wide: 1.3, high: 1.26 };
/** Seconds it takes to sway there and back. */
const SWAY = 4;

/** Where the crystal on the mage's staff is, resting and casting, in meters like the models. */
const STAFF: Record<"rest" | "cast", [number, number, number]> = { rest: [0.35, 2.05, 0.32], cast: [0.33, 2.36, 0.7] };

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
  /** Dimmer and slower, for a small torch that shouldn't draw the eye. */
  isCalm?: boolean;
  /** How much a flame lights up around it; 1 if left out. Many flames together need less each. */
  glare?: number;
  /** It lies on the ground. */
  isLow?: boolean;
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
  path: PathId | null;
  /** When its rune appeared. */
  runeAt: number;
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
  /** Shots since the last great spell. */
  charge: number;
}

export class TowerArt {
  /** Fire and magic of this frame, for the stage to light up. */
  readonly glows: Glow[] = [];
  readonly blasts: Blast[] = [];
  /** Sparks between iron rods, and clouds above the greatest lightning towers. */
  readonly arcs: { a: Vector3; b: Vector3; seed: number; often: number }[] = [];
  readonly clouds: { x: number; y: number; z: number; charge: number; seed: number }[] = [];
  readonly ice: StandardMaterial;
  private readonly plots: Record<Ground, Copies>;
  /** By look: "bolt1", "bolt4-volley", … */
  private readonly walls: Record<string, Copies>;
  private readonly runes: Record<string, Copies>;
  private readonly torch: Copies;
  /** The rune that hovers before the piercing tower, and its light on the wall behind it. */
  private readonly rune: Copies;
  private readonly pool: Copies;
  /** The camera is turned a quarter on wide screens. */
  private isWide = false;
  /** Plain blocks hidden inside each tower. They throw the shadow, which saves thousands of triangles. */
  private readonly shades: Record<string, Copies>;
  private readonly people = new Map<string, Copies>();
  private readonly guns: Copies[];
  private readonly debris: Copies;
  private info = {} as Record<string, Record<string, TowerInfo>>;
  private readonly watches = new Map<number, Watch>();
  /** Where the last shots of a tower left from, by the tower's middle. */
  private readonly origins = new Map<string, [number, number, number][]>();
  private frame = 0;

  constructor(private readonly files: ModelFiles, cloth: StandardMaterial) {
    const levels = [1, 2, 3];
    const looks = TOWER_KINDS.flatMap((kind) => {
      const own = TOWERS[kind].levels.length;
      const chosen = TOWERS[kind].paths.flatMap((path) => path.levels.map((_, i) => `${own + 1 + i}-${path.id}`));
      return [...levels.slice(0, own), ...chosen].map((look) => ({ kind, look }));
    });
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
    const embers = glowing("embers", "#ff7a1f");
    const sparks = glowing("sparks", "#a9b8ff");
    this.torch = files.model("torch", cloth, true);
    this.rune = files.light("rune");
    this.pool = files.light("rune-pool");
    this.runes = {
      cannon3: files.model("cannon3-glow", embers, false),
      ...Object.fromEntries([2, 3, 4].map((level) => [`mage${level}-fire`, files.model(`mage${level}-fire-glow`, embers, false)])),
      "mage4-ice": files.model("mage4-ice-glow", runes, false),
      "mage3-storm": files.model("mage3-storm-glow", sparks, false),
      "mage4-storm": files.model("mage4-storm-glow", sparks, false),
    };
    const jacket = files.wearing("cannoneer", "cannoneer");
    jacket.emissiveColor = cloth.emissiveColor;
    for (const pose of ["rest", "fire"]) this.people.set(`cannoneer-${pose}`, files.model(`cannoneer-${pose}`, jacket, false));
    // The bearded mages have one shape and differ in the picture they wear. The elf mage has her own.
    for (const who of ["elf-mage", ...Object.values(ROBED)]) {
      const shape = who === "elf-mage" ? who : "robed";
      const robe = files.wearing(who, shape);
      robe.emissiveColor = cloth.emissiveColor;
      for (const pose of ["rest", "cast"]) this.people.set(`${who}-${pose}`, files.model(`${shape}-${pose}`, robe, false));
    }
    // The archers wear a picture, in the same light as everybody else.
    const archer = files.wearing("archer", "archer");
    archer.emissiveColor = cloth.emissiveColor;
    for (const who of ["archer", "archer-longcape"]) {
      for (const pose of ["rest", "draw", "loose"]) this.people.set(`${who}-${pose}`, files.model(`${who}-${pose}`, archer, false));
    }
    this.guns = levels.map((level) => files.model(`gun${level}`, cloth, true));
    this.ice = files.material("ice");
    this.debris = files.painted("debris");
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

  beginFrame(yaw: number): void {
    this.isWide = Math.sin(yaw) > 0.5;
    this.glows.length = 0;
    this.blasts.length = 0;
    this.arcs.length = 0;
    this.clouds.length = 0;
    this.frame += 1;
    // Forget towers that were sold.
    if (this.frame % 300 === 0) for (const [id, watch] of this.watches) if (watch.seen < this.frame - 5) this.watches.delete(id);
  }

  draw(tower: TowerLook, time: number): void {
    const { id, kind, level, path, x, y, z, wait } = tower;
    const look = `${level}${path ? `-${path}` : ""}`;
    const info = this.info[BUILDING[kind]]![look]!;
    this.plots[kind === "mage" && path ? (path as Ground) : kind].next().position.set(x, 0.03, z);
    for (const copies of [this.walls, this.shades, this.runes]) {
      const part = copies[kind + look]?.next();
      part?.position.set(x, y, z);
      part?.scaling.set(slimOf(kind), LOW[kind], slimOf(kind));
      // Turned one of four ways by where it stands, so a long wall doesn't repeat.
      if (kind === "wall" && part) part.rotation.y = (Math.abs(Math.round(x * 3 + z * 7)) % 4) * (Math.PI / 2);
    }
    info.flames.forEach(([fx, fy, fz], i) => {
      this.glows.push({ x: x + fx * SLIM, y: y + fy * LOW[kind], z: z + fz * SLIM, isMagic: false, isFlame: true, seed: id * 7 + i, size: path === "fire" && level === 4 && i > 3 ? 1.5 : 1, glare: path === "fire" ? 1.1 - level * 0.2 : 1 });
    });

    if (kind === "wall") return;
    let watch = this.watches.get(id);
    if (!watch) this.watches.set(id, (watch = { wait, shots: 0, at: -9, seen: 0, path, runeAt: -9 }));
    watch.seen = this.frame;
    const hasFired = wait > watch.wait; // the rules just started the countdown again
    if (hasFired) {
      watch.shots += 1;
      watch.at = time;
    }
    watch.wait = wait;
    // Only an upgrade you see happen makes it flare, not a match you come back to.
    if (path !== watch.path) [watch.path, watch.runeAt] = [path, time];
    if (path === "pierce") this.drawRune(tower, time, time - watch.runeAt);
    const deck = y + info.deck * LOW[kind];
    if (kind === "bolt") this.drawTorch(tower, y + (info.deck + 0.175) * LOW.bolt);
    if (kind === "bolt") this.drawArchers(tower, CREW[kind + look]!, deck, watch, hasFired, time);
    else if (kind === "cannon") this.drawGun(tower, deck, watch, hasFired, time);
    else this.drawMage(tower, deck, hasFired, time);
  }

  /**
   * It hovers before the wall that faces you and sways like something in the wind.
   * @param age seconds since the upgrade that brought it: it flares up once, then shines steadily
   */
  private drawRune({ id, x, y, z }: TowerLook, time: number, age: number): void {
    const yaw = this.isWide ? Math.PI / 2 : 0;
    const turn = (time / SWAY + id * 0.37) * Math.PI * 2;
    const grown = Math.min(1, age / 0.45) ** 2;
    const surge = grown * Math.exp(-Math.max(0, age - 0.45) * 2);
    const put = (copies: Copies, out: number, up: number, lean: number, size: number, light: number) => {
      const copy = copies.next();
      copy.position.set(x - Math.sin(yaw) * out, y + up, z - Math.cos(yaw) * out);
      copy.rotation.set(lean, yaw, Math.sin(turn) * 0.045);
      copy.scaling.set(RUNE.wide * size, RUNE.high * size, 1);
      copy.instancedBuffers.color = new Color4(light, light, light, 1);
    };
    put(this.pool, 0.655, 0.78, 0.03, 1 + surge * 0.15, grown + surge * 1.3);
    put(this.rune, 0.83 + surge * 0.02, 0.87 + Math.cos(turn) * 0.025, 0.22, 0.85 + grown * 0.15 + surge * 0.06, grown + surge * 0.8);
  }

  /** On the back right corner as you see it, behind the archers. Where the stair turret stands there, back left. */
  private drawTorch({ id, level, path, x, z }: TowerLook, top: number): void {
    const hasTurret = level >= 3 && path !== "volley";
    const [side, back] = this.isWide ? [1, -1] : [hasTurret ? -1 : 1, 1];
    const at = { x: x + side * 0.76 * SLIM, z: z + back * 0.76 * SLIM };
    const torch = this.torch.next();
    torch.position.set(at.x, top, at.z);
    torch.scaling.setAll(SLIM);
    // Fires are drawn a bit toward the camera. This one has to stay in its bowl.
    const [backX, backZ] = this.isWide ? [0.1, 0] : [0, 0.1];
    this.glows.push({ x: at.x + backX, z: at.z + backZ, y: top + 0.27, isMagic: false, isFlame: true, isCalm: true, seed: id * 7, size: 0.62, glare: 0.4 });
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
    const { cooldown } = statsOf("bolt", 1, null);
    const isLoosing = wait > cooldown * 0.72;
    const isDrawing = hasTarget && wait < cooldown * 0.5;
    team.forEach((person, i) => {
      let pose: Pose = "rest";
      if (person.who === "mage") pose = hasTarget && wait > cooldown * 0.35 ? "cast" : "rest";
      else if (isLoosing && (together || i === shooter)) pose = "loose";
      else if (isDrawing && (together || i === (watch.shots + 1) % archers)) pose = "draw";
      // Standing still, they look around a little, each in their own rhythm.
      const turn = facing + (hasTarget ? 0 : Math.sin(time * 0.35 + id * 2.1 + i * 1.7) * 0.7);
      const who = person.who === "mage" ? "elf-mage" : path ? "archer-longcape" : "archer";
      this.placePerson(`${who}-${pose}`, x + person.x * SLIM, deck + Math.sin(time * 1.6 + i * 2 + id) * 0.006, z + person.z * SLIM, turn);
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

    const { cooldown } = statsOf("cannon", 1, null);
    const isFiring = (hasTarget && wait < cooldown * 0.3) || wait > cooldown * 0.72;
    GUNNERS[level - 1]!.forEach(({ x: side, z: back }, i) => {
      const spot = { x: side * SLIM, z: back * SLIM };
      const isLighting = isFiring && i === 0;
      const looks = facing + (isLighting ? Math.atan2(-side, FUSE - back) - POLE_TURN : hasTarget ? 0 : Math.sin(time * 0.3 + id + i * 2.4) * 0.5);
      this.placePerson(`cannoneer-${isLighting ? "fire" : "rest"}`,
        x + spot.x * cos + spot.z * sin, deck + Math.sin(time * 1.4 + i * 2 + id) * 0.006, z - spot.x * sin + spot.z * cos, looks);
    });
  }

  private drawMage({ id, level, path, x, y, z, facing, hasTarget, wait, charge }: TowerLook, deck: number, hasFired: boolean, time: number): void {
    const { cooldown, greatEvery } = statsOf("mage", level, path);
    const isCasting = wait > cooldown * 0.55 || (hasTarget && wait < cooldown * 0.12);
    const turn = facing + (hasTarget ? 0 : Math.sin(time * 0.3 + id * 2.1) * 0.8);
    const size = PERSON_SIZE * (path ? 1 : 1.09); // bigger while alone up there
    const pose = isCasting ? "cast" : "rest";
    const [sx, sy, sz] = STAFF[pose];
    const crystal = (spot: { x: number; z: number }, turn: number): [number, number, number] =>
      [spot.x + (sx * Math.cos(turn) + sz * Math.sin(turn)) * size, deck + sy * size, spot.z + (-sx * Math.sin(turn) + sz * Math.cos(turn)) * size];
    const spot = path ? PAIR.mage : { x: 0, z: 0 };
    this.placePerson(`${ROBED[path ?? "none"]!}-${pose}`, x + spot.x, deck + Math.sin(time * 1.5 + id) * 0.008, z + spot.z, turn, size);
    const tip = crystal(spot, turn);
    if (path) {
      const looks = facing + (hasTarget ? 0 : Math.sin(time * 0.27 + id * 1.3 + 2) * 0.8);
      this.placePerson(`elf-mage-${pose}`, x + PAIR.elf.x, deck + Math.sin(time * 1.4 + id + 2) * 0.008, z + PAIR.elf.z, looks, size);
      const [ex, ey, ez] = crystal(PAIR.elf, looks);
      this.glows.push({ x: x + ex, y: ey, z: z + ez, isMagic: true, isFlame: false, seed: id * 7 + 6, size: isCasting ? 0.8 : 0.5 });
    }
    // A preview (id 0 or less) must not move the shots of the tower it hovers over.
    const isGreatNext = greatEvery > 0 && charge === 0 && path === "storm"; // it just let go of the great one
    if (hasFired && id > 0) this.origins.set(`${x},${z}`, [isGreatNext ? [0, y + 2.6, 0] : tip]);
    const glow = { x: x + tip[0], y: tip[1], z: z + tip[2], seed: id * 7 + 5 };
    if (path === "fire") this.glows.push({ ...glow, y: tip[1] + 0.05, isMagic: false, isFlame: true, size: 0.4 + level * 0.12 + (isCasting ? 0.3 : 0) });
    else this.glows.push({ ...glow, isMagic: true, isFlame: false, size: (path ? 0.6 + level * 0.12 : 0.55) * (isCasting ? 1.5 : 1) });
    if (path !== "storm") return;

    const { count, turn: start, out, up } = RODS[level]!;
    const tips = Array.from({ length: count }, (_, i) => {
      const t = (i * Math.PI * 2) / count + start;
      return new Vector3(x + Math.cos(t) * out * SLIM, y + up * LOW.mage, z + Math.sin(t) * out * SLIM);
    });
    tips.forEach((a, i) => this.arcs.push({ a, b: tips[(i + 1) % count]!, seed: id * 5 + i, often: (isCasting ? 0.6 : 0.08) + level * 0.06 }));
    if (level < 4) return;
    const debris = this.debris.next();
    debris.position.set(x, y + 1.72 * LOW.mage + Math.sin(time * 0.8 + id) * 0.05, z);
    debris.rotation.y = time * 0.22 + id;
    debris.scaling.setAll(1.05);
    this.clouds.push({ x, y: y + 2.6, z, charge: Math.min(1, charge / Math.max(1, greatEvery - 1)), seed: id });
  }

  private placePerson(name: string, x: number, y: number, z: number, turn: number, size = PERSON_SIZE): void {
    const body = this.people.get(name)!.next();
    body.position.set(x, y, z);
    body.rotation.y = turn;
    body.scaling.setAll(size);
  }

  /** Where the latest shot of the tower standing here came from, measured from its middle. */
  originOf(x: number, z: number, shot: number): [number, number, number] {
    const all = this.origins.get(`${x},${z}`) ?? [[0, 2, 0]];
    return all[shot % all.length]!; // the arrows of one volley have numbers in a row
  }
}

/** A rough copy of a tower's outline, slightly smaller, so it stays hidden inside. */
function shadeOf(kind: TowerKind, look: number | string, scene: Scene): Mesh {
  const level = typeof look === "number" ? look : Number(look[0]);
  const isVolley = look === "4-volley";
  const parts: Mesh[] = [];
  const add = (mesh: Mesh, x: number, y: number, z: number) => {
    mesh.position.set(x, y, z);
    parts.push(mesh);
  };
  const box = (width: number, height: number) => MeshBuilder.CreateBox("p", { width, depth: width, height }, scene);
  const round = (bottom: number, top: number, height: number) =>
    MeshBuilder.CreateCylinder("p", { diameterBottom: bottom, diameterTop: top, height, tessellation: 12 }, scene);
  if (kind === "wall") {
    add(box(1.66, 0.6), 0, 0.3, 0);
  } else if (kind === "bolt") {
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
    const top = [1.25, 1.45, 1.65, look === "4-storm" ? 1.45 : 1.8][level - 1]!;
    add(round(0.82, 0.66, top), 0, top / 2, 0);
    if (look === "4-ice") add(round(0.4, 0.05, 2.6), -0.3, 1.6, 0.28);
  }
  return Mesh.MergeMeshes(parts, true)!;
}
