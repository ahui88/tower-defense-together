// SMOKE: powder smoke, dust and cold mist. Soft pictures that turn to the camera, grow and fade.

import { Color3, Color4, DynamicTexture, MeshBuilder, StandardMaterial, VertexBuffer, type Scene } from "../core/babylon";
import { TILT } from "./cameraMath";
import { Copies } from "./models";

export interface Puff {
  x: number;
  y: number;
  z: number;
  /** Where it drifts, in cells per second. */
  dx: number;
  dy: number;
  dz: number;
  size: number;
  grow: number;
  age: number;
  life: number;
  color: Color3;
  alpha: number;
  spin: number;
}

/** More than this can't be told apart anyway. */
const MOST = 260;

export class Smoke {
  readonly pool: Copies;
  private puffs: Puff[] = [];
  private light = 1;

  constructor(scene: Scene) {
    const texture = new DynamicTexture("puff", 128, scene, true);
    const pen = texture.getContext() as CanvasRenderingContext2D;
    // A few soft blobs, so it looks like a cloud and not like a ball.
    for (const [x, y, r] of [[64, 64, 52], [44, 52, 34], [84, 50, 32], [52, 84, 32], [82, 82, 34]] as const) {
      const fill = pen.createRadialGradient(x, y, 0, x, y, r);
      fill.addColorStop(0, "rgba(255,255,255,0.9)");
      fill.addColorStop(0.5, "rgba(255,255,255,0.5)");
      fill.addColorStop(1, "rgba(255,255,255,0)");
      pen.fillStyle = fill;
      pen.fillRect(0, 0, 128, 128);
    }
    texture.update();
    texture.hasAlpha = true;
    const material = new StandardMaterial("smoke", scene);
    material.diffuseTexture = texture;
    material.useAlphaFromDiffuseTexture = true;
    material.disableLighting = true;
    material.emissiveColor = Color3.White();
    material.disableDepthWrite = true;
    material.backFaceCulling = false;
    const plane = MeshBuilder.CreatePlane("puff", { size: 1 }, scene);
    plane.hasVertexAlpha = true;
    plane.registerInstancedBuffer(VertexBuffer.ColorKind, 4);
    plane.instancedBuffers.color = new Color4(1, 1, 1, 1);
    plane.material = material;
    this.pool = new Copies(plane);
  }

  /** Smoke has no light of its own. */
  setMood(light: number): void {
    this.light = light;
  }

  clear(): void {
    this.puffs = [];
  }

  add(puff: Omit<Puff, "age" | "spin">): void {
    if (this.puffs.length < MOST) this.puffs.push({ ...puff, age: 0, spin: puff.x * 7 + puff.z * 3 });
  }

  draw(seconds: number, yaw: number): void {
    for (const puff of this.puffs) {
      puff.age += seconds;
      const t = puff.age / puff.life;
      if (t >= 1) continue;
      const slow = 1 - Math.exp(-puff.age * 3);
      const copy = this.pool.next();
      copy.position.set(puff.x + (puff.dx * slow) / 3, puff.y + puff.dy * puff.age, puff.z + (puff.dz * slow) / 3);
      copy.rotation.set(TILT, yaw, puff.spin + puff.age * 0.3);
      copy.scaling.setAll(puff.size + puff.grow * slow);
      const { r, g, b } = puff.color;
      (copy.instancedBuffers.color as Color4) = new Color4(r * this.light, g * this.light, b * this.light, puff.alpha * (1 - t) * Math.min(1, puff.age * 14));
    }
    this.puffs = this.puffs.filter((puff) => puff.age < puff.life);
  }
}
