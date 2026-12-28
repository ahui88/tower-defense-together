// RIVER: the finished look of the fixed maps. The road becomes a river cut into the land, so
// where enemies walk and where you build are two different heights you can't mix up.
// Every shape is made here from numbers; nothing is copied from another game.

import {
  Color3, DynamicTexture, Mesh, MeshBuilder, StandardMaterial, VertexBuffer, VertexData, type Scene, type ShadowGenerator,
} from "../core/babylon";
import { ROAD, ROCK, SHARED, type Field } from "../config/maps";

/** How far the water lies below the grass. */
export const WATER = -0.8;

/** Meters of bank that one copy of the rock picture covers. */
const ROCK_TILE = 2;

type Keep = <T extends { dispose(): void }>(thing: T) => T;

/** A repeatable "random" number from 0 to 1 for a place, so a map always looks the same. */
function chance(x: number, y: number, salt = 0): number {
  let n = Math.imul(x * 374761393 + y * 668265263 + salt * 2147483647, 1274126177);
  n = Math.imul(n ^ (n >>> 13), 1103515245);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

export function buildRiver(scene: Scene, field: Field, shadows: ShadowGenerator, keep: Keep, rock: StandardMaterial): { water: DynamicTexture } {
  const { width, length } = field;
  const isRiver = (x: number, y: number) =>
    x >= 0 && y >= 0 && x < width && y < length && field.ground[y * width + x] === ROAD;
  const paint = (name: string, hex: string) => {
    const m = keep(new StandardMaterial(name, scene));
    m.diffuseColor = Color3.FromHexString(hex);
    m.specularColor = Color3.Black();
    return m;
  };

  /** Corners on the bank wander a little, so the bank isn't a ruler line. */
  const corner = (x: number, y: number): [number, number] => {
    const around = [isRiver(x - 1, y - 1), isRiver(x, y - 1), isRiver(x - 1, y), isRiver(x, y)];
    const onBank = around.includes(true) && around.includes(false) && x > 0 && y > 0 && x < width && y < length;
    const wander = onBank ? 0.17 : 0;
    return [
      x - width / 2 + (chance(x, y, 1) - 0.5) * 2 * wander,
      length / 2 - y + (chance(x, y, 2) - 0.5) * 2 * wander,
    ];
  };

  // ── Grass: every cell that isn't river ─────────────────────────────────────
  const top = new Sheet();
  // ── Banks: three bands of rock from the grass down into the water ──────────
  const banks = new Sheet();
  const bands = [[0, 0], [-0.22, 0.1], [-0.6, 0.02], [-1.25, 0.22]] as const;
  /** How far down the rock each edge of a band is, in meters along its surface. */
  const down = [0, 0.24, 0.63, 1.31] as const;
  // The rock picture has the browns. This only darkens it toward the water.
  const shades = ["#ffffff", "#f0ece6", "#d8d0c6", "#b4aaa0"];
  // One cell beyond the edge too: where the river enters, it needs a bank behind it.
  for (let y = -1; y <= length; y++) {
    for (let x = -1; x <= width; x++) {
      if (isRiver(x, y)) continue;
      const isInside = x >= 0 && y >= 0 && x < width && y < length;
      const [a, b, c, d] = [corner(x, y), corner(x + 1, y), corner(x + 1, y + 1), corner(x, y + 1)];
      if (isInside) top.quad([a, b, c, d].map(([px, pz]) => [px, 0, pz]), null, [a, b, c, d].map(([px, pz]) => [px / width + 0.5, pz / length + 0.5]));
      for (const [nx, ny, from, to] of [[x, y - 1, a, b], [x + 1, y, b, c], [x, y + 1, c, d], [x - 1, y, d, a]] as const) {
        if (!isRiver(nx, ny)) continue;
        const [ox, oz] = [nx - x, y - ny]; // toward the river
        for (let i = 0; i + 1 < bands.length; i++) {
          const at = ([px, pz]: readonly [number, number], [height, out]: readonly [number, number], k: number) => {
            const bump = k === 0 ? 0 : (chance(Math.round(px * 9), Math.round(pz * 9), k) - 0.35) * 0.16;
            return [px + ox * (out + bump), height, pz + oz * (out + bump)];
          };
          const spot = (p: readonly [number, number], k: number) => [(oz ? p[0] : p[1]) / ROCK_TILE, -down[k]! / ROCK_TILE];
          const shade = shades[Math.min(3, i + Math.floor(chance(x * 3 + nx, y * 3 + ny, i) * 2))]!;
          banks.quad(
            [at(from, bands[i]!, i), at(from, bands[i + 1]!, i + 1), at(to, bands[i + 1]!, i + 1), at(to, bands[i]!, i)],
            shade, [spot(from, i), spot(from, i + 1), spot(to, i + 1), spot(to, i)],
          );
        }
      }
    }
  }

  const texture = paintGrass(scene, field, keep, isRiver);
  const meadow = keep(top.mesh("meadow", scene));
  const grass = paint("meadow", "#ffffff");
  grass.diffuseTexture = texture;
  meadow.material = grass;
  meadow.receiveShadows = true;
  const cliff = keep(banks.mesh("banks", scene));
  cliff.material = rock;
  cliff.receiveShadows = true;

  layLand(scene, field, keep, paint);

  // ── Water ──────────────────────────────────────────────────────────────────
  const bed = keep(MeshBuilder.CreateGround("bed", { width, height: length }, scene));
  bed.position.y = WATER - 0.4;
  bed.material = paint("bed", "#28626a");
  const ripples = keep(new DynamicTexture("ripples", { width: 256, height: 256 }, scene, true));
  const brush = ripples.getContext() as CanvasRenderingContext2D;
  brush.fillStyle = "#3b8f9c";
  brush.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 46; i++) {
    const [x, y, r] = [chance(i, 7) * 256, chance(i, 8) * 256, 9 + chance(i, 9) * 17];
    brush.strokeStyle = i % 3 ? "rgba(150,226,226,.42)" : "rgba(30,120,140,.35)";
    brush.lineWidth = 2 + chance(i, 10) * 2;
    for (const [ox, oy] of [[0, 0], [256, 0], [-256, 0], [0, 256], [0, -256]] as const) {
      brush.beginPath();
      brush.ellipse(x + ox, y + oy, r, r * 0.45, chance(i, 11) * 0.8 - 0.4, 0.3, 2.6);
      brush.stroke();
    }
  }
  ripples.update();
  ripples.wrapU = ripples.wrapV = 1; // repeat
  ripples.uScale = width / 7;
  ripples.vScale = length / 7;
  const surface = keep(MeshBuilder.CreateGround("water", { width: width + 0.1, height: length + 0.1 }, scene));
  surface.position.y = WATER;
  const wet = paint("water", "#ffffff");
  wet.diffuseTexture = ripples;
  wet.alpha = 0.86;
  wet.specularColor = Color3.FromHexString("#33484a");
  surface.material = wet;
  surface.receiveShadows = true;

  // ── Things that grow and lie around ────────────────────────────────────────
  const stock = new Stock(scene, shadows, keep);
  const rocks = stock.add("boulder", [MeshBuilder.CreatePolyhedron("p", { type: 2, size: 0.3 }, scene)], ["#a08d72"]);
  const pad = MeshBuilder.CreateCylinder("p", { diameter: 0.42, height: 0.04, tessellation: 9, arc: 0.88 }, scene);
  const pads = stock.add("pad", [pad], ["#8fd163"]);
  const reed = (x: number, h: number, z: number) => {
    const m = MeshBuilder.CreateCylinder("p", { diameterTop: 0.03, diameterBottom: 0.07, height: h, tessellation: 5 }, scene);
    m.position.set(x, h / 2, z);
    return m;
  };
  const reeds = stock.add("reeds", [reed(0, 0.95, 0), reed(0.12, 0.7, 0.05), reed(-0.1, 0.8, 0.08)], ["#c8d873", "#a8c45c", "#b8ce66"]);
  for (let y = 0; y < length; y++) for (let x = 0; x < width; x++) {
    const [cx, cz] = [x + 0.5 - width / 2, length / 2 - y - 0.5];
    if (!isRiver(x, y)) continue;
    const bank = ([[1, 0], [-1, 0], [0, 1], [0, -1]] as const).find(([dx, dy]) => !isRiver(x + dx, y + dy) && field.ground[(y + dy) * width + x + dx] !== undefined);
    if (!bank) continue;
    // Close to the bank, out of the way of whoever walks in the middle.
    const [ex, ez] = [cx + bank[0] * 0.36, cz - bank[1] * 0.36];
    const what = chance(x, y, 20);
    if (what < 0.2) rocks(ex, WATER + 0.02, ez, 0.7 + chance(x, y, 21) * 0.7, what * 40);
    else if (what < 0.31) pads(ex, WATER + 0.03, ez, 0.8 + chance(x, y, 21) * 0.5, what * 60);
    else if (what < 0.39) reeds(ex, WATER - 0.05, ez, 0.9 + chance(x, y, 21) * 0.4, what * 50);
  }
  plantForest(scene, field, stock);
  return { water: ripples };
}

type Paint = (name: string, hex: string) => StandardMaterial;

/** The open field: the same meadow and forest without a river, because there the way is yours to make. */
export function buildMeadow(scene: Scene, field: Field, shadows: ShadowGenerator, keep: Keep): void {
  const { width, length } = field;
  const paint: Paint = (name, hex) => {
    const m = keep(new StandardMaterial(name, scene));
    m.diffuseColor = Color3.FromHexString(hex);
    m.specularColor = Color3.Black();
    return m;
  };
  const plain = keep(MeshBuilder.CreateGround("meadow", { width, height: length }, scene));
  const grass = paint("meadow", "#ffffff");
  grass.diffuseTexture = paintGrass(scene, field, keep, () => false);
  plain.material = grass;
  plain.receiveShadows = true;
  layLand(scene, field, keep, paint);
  plantForest(scene, field, new Stock(scene, shadows, keep));
}

/** Grass with squares that stay just visible: you need them to place towers. */
function paintGrass(scene: Scene, field: Field, keep: Keep, isRiver: (x: number, y: number) => boolean): DynamicTexture {
  const { width, length } = field;
  const px = 32;
  const texture = keep(new DynamicTexture("meadow", { width: width * px, height: length * px }, scene, true));
  const pen = texture.getContext() as CanvasRenderingContext2D;
  for (let y = 0; y < length; y++) {
    for (let x = 0; x < width; x++) {
      const isShared = field.lane[y * width + x] === SHARED && field.gates.length > 1;
      const isRock = field.ground[y * width + x] === ROCK;
      // The squares stay just visible: you need them to place towers.
      pen.fillStyle = isRock ? "#8a8590" : isShared ? ((x + y) % 2 ? "#87a955" : "#8bae59") : (x + y) % 2 ? "#6f9646" : "#739b49";
      pen.fillRect(x * px, y * px, px, px);
    }
  }
  // Blades, clover and flowers.
  for (let i = 0; i < width * length * 9; i++) {
    const x = chance(i, 1) * width * px;
    const y = chance(i, 2) * length * px;
    const kind = chance(i, 3);
    pen.fillStyle = kind < 0.5 ? "rgba(60,120,40,.28)" : kind < 0.985 ? "rgba(170,196,110,.3)" : kind < 0.993 ? "#fff3c4" : "#ffd1dc";
    const size = kind < 0.985 ? 2 : 4;
    pen.fillRect(x, y, size, kind < 0.985 ? 6 : 4);
  }
  // On the open field, the ground by the gate and the core is trampled bare, with a ragged edge.
  if (!field.isFixed) for (let i = 0; i < width * 260; i++) {
    const isTop = i % 2 === 0;
    const deep = chance(i, 41) ** 0.8 * 2.5;
    const [x, y] = [chance(i, 40) * width, isTop ? deep : length - deep];
    const size = 5 + chance(i, 42) * 15 * (1 - deep / 3.2);
    pen.fillStyle = ["rgba(122,98,64,.5)", "rgba(142,116,78,.45)", "rgba(104,84,56,.45)", "rgba(158,134,94,.35)"][i % 4]!;
    pen.beginPath();
    pen.ellipse(x * px, y * px, size, size * 0.7, chance(i, 43) * 3, 0, 7);
    pen.fill();
  }
  // Sandy, worn grass along the bank.
  for (let y = 0; y < length; y++) for (let x = 0; x < width; x++) {
    if (isRiver(x, y)) continue;
    for (const [nx, ny, bx, by, bw, bh] of [[x - 1, y, 0, 0, 5, px], [x + 1, y, px - 5, 0, 5, px], [x, y - 1, 0, 0, px, 5], [x, y + 1, 0, px - 5, px, 5]] as const) {
      if (!isRiver(nx, ny)) continue;
      pen.fillStyle = "rgba(222,205,140,.6)";
      pen.fillRect(x * px + bx, y * px + by, bw, bh);
    }
  }
  texture.update();
  texture.anisotropicFilteringLevel = 8;
  return texture;
}

function layLand(scene: Scene, field: Field, keep: Keep, paint: Paint): void {
  const { width, length } = field;
  // ── The land around, as a frame with a hole for the field ──────────────────
  const land = paint("land", "#678c41");
  const far = 110;
  for (const [w, d, x, z] of [
    [far * 2 + width, far, 0, (length + far) / 2], [far * 2 + width, far, 0, -(length + far) / 2],
    [far, length, (width + far) / 2, 0], [far, length, -(width + far) / 2, 0],
  ] as const) {
    const side = keep(MeshBuilder.CreateGround("land", { width: w, height: d }, scene));
    side.position.set(x, -0.01, z);
    side.material = land;
    side.receiveShadows = true;
  }
}

function plantForest(scene: Scene, field: Field, stock: Stock): void {
  const { width, length } = field;
  const crown = (d: number, h: number, y: number) => {
    const m = MeshBuilder.CreateCylinder("p", { diameterTop: d * 0.12, diameterBottom: d, height: h, tessellation: 7 }, scene);
    m.position.y = y;
    return m;
  };
  const trunk = MeshBuilder.CreateCylinder("p", { diameterTop: 0.24, diameterBottom: 0.34, height: 0.9, tessellation: 6 }, scene);
  trunk.position.y = 0.45;
  const pines = stock.add("pine", [trunk, crown(2.1, 1.5, 1.4), crown(1.6, 1.35, 2.3), crown(1.05, 1.2, 3.15)], ["#5f4530", "#2f5f38", "#386b3e", "#457a48"]);
  const ball = (d: number, x: number, y: number, z: number) => {
    const m = MeshBuilder.CreateSphere("p", { diameter: d, segments: 3 }, scene);
    m.position.set(x, y, z);
    return m;
  };
  const bushes = stock.add("bush", [ball(1, 0, 0.35, 0), ball(0.75, 0.5, 0.28, 0.1), ball(0.6, -0.42, 0.25, 0.2)], ["#6f9440", "#648a3a", "#7a9e48"]);

  // A forest around the field. The side near the camera stays low, so nothing hides the towers.
  for (let i = 0; i < 420; i++) {
    const [x, z] = [(chance(i, 30) - 0.5) * (width + 34), (chance(i, 31) - 0.5) * (length + 34)];
    const [ox, oz] = [Math.abs(x) - width / 2, Math.abs(z) - length / 2];
    if (Math.max(ox, oz) < 1.3) continue;
    // Keep the mouth of the river and the core in view.
    if (field.gates.some((gate) => Math.abs((gate[0]! % width) + 1 - width / 2 - x) < 4 && z > 0 && Math.abs(length / 2 - z) < 7)) continue;
    if (field.core.some((cell) => Math.abs((cell % width) + 1 - width / 2 - x) < 3.5 && z < 0 && Math.abs(length / 2 + z) < 6)) continue;
    const isClose = Math.max(ox, oz) < 2.6 || (field.length > field.width ? x < 0 : z < 0);
    const size = 0.75 + chance(i, 32) * 0.6;
    if (isClose || chance(i, 33) < 0.25) bushes(x, 0, z, size, i);
    else pines(x, 0, z, size * 1.1, i);
  }
}

/** Collects flat-shaded quads and turns them into one mesh. */
class Sheet {
  private readonly at: number[] = [];
  private readonly faces: number[] = [];
  private readonly paint: number[] = [];
  private readonly spots: number[] = [];

  quad(corners: number[][], color: string | null, uv: number[][] = []): void {
    const first = this.at.length / 3;
    for (const point of corners) this.at.push(point[0]!, point[1]!, point[2]!);
    for (const point of uv) this.spots.push(point[0]!, point[1]!);
    if (color) {
      const { r, g, b } = Color3.FromHexString(color);
      for (let i = 0; i < 4; i++) this.paint.push(r, g, b, 1);
    }
    this.faces.push(first, first + 2, first + 1, first, first + 3, first + 2);
  }

  mesh(name: string, scene: Scene): Mesh {
    const data = new VertexData();
    data.positions = this.at;
    data.indices = this.faces;
    if (this.paint.length) data.colors = this.paint;
    if (this.spots.length) data.uvs = this.spots;
    const normals: number[] = [];
    VertexData.ComputeNormals(this.at, this.faces, normals);
    data.normals = normals;
    const mesh = new Mesh(name, scene);
    data.applyToMesh(mesh);
    return mesh;
  }
}

/** Copies of small things: one mesh each, however many stand around. */
class Stock {
  private readonly material: StandardMaterial;
  constructor(scene: Scene, private readonly shadows: ShadowGenerator, private readonly keep: Keep) {
    this.material = keep(new StandardMaterial("stock", scene));
    this.material.specularColor = Color3.Black();
  }

  add(name: string, parts: Mesh[], colors: string[]) {
    parts.forEach((part, i) => {
      part.convertToFlatShadedMesh();
      const { r, g, b } = Color3.FromHexString(colors[i % colors.length]!);
      part.setVerticesData(VertexBuffer.ColorKind, Array.from({ length: part.getTotalVertices() }, () => [r, g, b, 1]).flat());
    });
    const mesh = this.keep(Mesh.MergeMeshes(parts, true)!);
    mesh.name = name;
    mesh.material = this.material;
    mesh.isVisible = false;
    return (x: number, y: number, z: number, size: number, turn: number) => {
      const copy = this.keep(mesh.createInstance(name));
      copy.position.set(x, y, z);
      copy.scaling.setAll(size);
      copy.rotation.y = turn;
      copy.freezeWorldMatrix();
      this.shadows.addShadowCaster(copy);
    };
  }
}
