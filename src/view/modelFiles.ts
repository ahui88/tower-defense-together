// MODEL FILES: loads what the scripts in art/ made.

import { Color3, Color4, Mesh, MeshBuilder, StandardMaterial, Texture, VertexBuffer, VertexData, type Scene, type ShadowGenerator } from "../core/babylon";
import { ADD } from "./fires";
import { Copies } from "./models";

declare global {
  interface Window {
    /** The one-file build carries its models inside itself. */
    PACKED_MODELS?: Record<string, string>;
  }
}

export class ModelFiles {
  readonly pools: Copies[] = [];
  private readonly once = new Map<string, Promise<Texture>>();
  private readonly jobs: (() => Promise<void>)[] = [];
  /** To do once everything is in. */
  private readonly after: (() => void)[] = [];

  constructor(readonly scene: Scene, readonly shadows: ShadowGenerator, private readonly base: string) {}

  material(name: string): StandardMaterial {
    const material = new StandardMaterial(name, this.scene);
    material.specularColor = Color3.Black();
    return material;
  }

  /** A model that is empty until `load`. Its file has the same name. */
  model(name: string, material: StandardMaterial, hasShadow: boolean): Copies {
    const mesh = new Mesh(name, this.scene);
    mesh.material = material;
    this.jobs.push(async () => {
      readMesh(await this.file(`${name}.bin`)).applyToMesh(mesh);
    });
    return this.pool(new Copies(mesh, hasShadow ? this.shadows : undefined));
  }

  /** A model with its own baked pictures. */
  painted(name: string): Copies {
    const material = this.material(name);
    this.jobs.push(async () => {
      const [color, bumps] = await Promise.all([this.texture(`${name}.webp`), this.texture(`${name}-n.webp`)]);
      material.diffuseTexture = color;
      material.bumpTexture = bumps;
      bumps.level = 0.9;
    });
    return this.model(name, material, false);
  }

  /** A material with one picture that several models share. @param relief the picture of its folds and seams */
  wearing(name: string, relief: string): StandardMaterial {
    const material = this.material(name);
    this.jobs.push(async () => {
      const [color, bumps] = await Promise.all([this.texture(`${name}.webp`), this.shared(`${relief}-n.webp`)]);
      color.level = 1.4; // beside the other people it would look too dark
      material.diffuseTexture = color;
      material.bumpTexture = bumps;
      bumps.level = 0.85;
    });
    return material;
  }

  /** A flat picture made of light, added to what's behind it. Upright, one unit wide and high; each copy has its own brightness. */
  light(name: string): Copies {
    const material = this.material(name);
    material.disableLighting = true;
    material.alphaMode = ADD;
    material.alpha = 0.99; // anything below 1 makes it mix at all
    material.disableDepthWrite = true;
    const plane = MeshBuilder.CreatePlane(name, { size: 1 }, this.scene);
    plane.material = material;
    plane.registerInstancedBuffer(VertexBuffer.ColorKind, 4);
    plane.instancedBuffers.color = new Color4(1, 1, 1, 1);
    this.jobs.push(async () => {
      material.emissiveTexture = await this.texture(`${name}.webp`);
      material.emissiveTexture.anisotropicFilteringLevel = 8;
    });
    return this.plain(plane);
  }

  /** Ground with a repeating picture from art/ground/. Until the picture is in, it is one plain color. */
  ground(name: string, plain: string): StandardMaterial {
    const material = this.material(name);
    material.diffuseColor = Color3.FromHexString(plain);
    this.jobs.push(async () => {
      const [color, bumps] = await Promise.all([this.texture(`${name}.webp`), this.texture(`${name}-n.webp`)]);
      color.anisotropicFilteringLevel = bumps.anisotropicFilteringLevel = 8;
      material.diffuseColor = Color3.White();
      material.diffuseTexture = color;
      material.bumpTexture = bumps;
      // Without this, the bumps in Patina's pictures would look like dents.
      material.invertNormalMapX = material.invertNormalMapY = true;
    });
    return material;
  }

  /** The same shape in one flat color, drawn only where something else hides it. */
  ghostOf(model: Copies, material: StandardMaterial): Copies {
    const mesh = new Mesh(`${model.mesh.name}-hidden`, this.scene);
    mesh.material = material;
    this.after.push(() => model.mesh.geometry!.applyToMesh(mesh));
    return this.pool(new Copies(mesh));
  }

  /** A shape made in code, without a shadow. */
  plain(mesh: Mesh): Copies {
    return this.pool(new Copies(mesh));
  }

  pool(copies: Copies): Copies {
    this.pools.push(copies);
    return copies;
  }

  async file(name: string): Promise<ArrayBuffer> {
    const packed = window.PACKED_MODELS?.[name];
    if (packed) return Uint8Array.from(atob(packed), (c) => c.charCodeAt(0)).buffer;
    return again(async () => {
      const answer = await fetch(this.base + name);
      if (!answer.ok) throw new Error(`Couldn't load ${name}`);
      return answer.arrayBuffer();
    });
  }

  /** A picture that several materials wear, loaded once. */
  private shared(file: string): Promise<Texture> {
    let texture = this.once.get(file);
    if (!texture) this.once.set(file, (texture = this.texture(file)));
    return texture;
  }

  private texture(file: string): Promise<Texture> {
    return again(() => new Promise<Texture>((done, fail) => {
      const texture: Texture = new Texture(this.picture(file), this.scene, false, true, undefined, () => done(texture), () => {
        texture.dispose();
        fail(new Error(`Couldn't load ${file}`));
      });
    }));
  }

  private picture(name: string): string {
    const packed = window.PACKED_MODELS?.[name];
    return packed ? `data:image/webp;base64,${packed}` : this.base + name;
  }

  async load(): Promise<void> {
    await Promise.all(this.jobs.map((job) => job()));
    for (const job of this.after) job();
  }
}

/** One lost file on a weak connection shouldn't cost the whole look, so try a few times. */
async function again<T>(job: () => Promise<T>): Promise<T> {
  for (const pause of [500, 1500, 4000]) {
    try {
      return await job();
    } catch {
      await new Promise((resolve) => setTimeout(resolve, pause));
    }
  }
  return job();
}

/** The small file format of art/packing.py. */
function readMesh(buffer: ArrayBuffer): VertexData {
  const [corners, indices, extra] = new Uint32Array(buffer, 0, 3) as unknown as [number, number, number];
  const step = new Float32Array(buffer, 12, 1)[0]!;
  let at = 16;
  const take = <T>(kind: { new (b: ArrayBuffer, at: number, n: number): T; BYTES_PER_ELEMENT: number }, count: number): T => {
    const part = new kind(buffer, at, count);
    at += count * kind.BYTES_PER_ELEMENT;
    return part;
  };
  const data = new VertexData();
  data.positions = Float32Array.from(take(Int16Array, corners * 3), (n) => n * step);
  if (extra === 2 || extra === 5) data.uvs = Float32Array.from(take(Uint16Array, corners * 2), (n) => n / 65535);
  data.indices = take(Uint16Array, indices);
  data.normals = Float32Array.from(take(Int8Array, corners * 3), (n) => n / 127);
  if (extra === 3 || extra === 5) {
    const colors = new Float32Array(corners * 4).fill(1);
    take(Uint8Array, corners * 3).forEach((n, i) => { colors[Math.floor(i / 3) * 4 + (i % 3)] = n / 255; });
    data.colors = colors;
  }
  return data;
}
