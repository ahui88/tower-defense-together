// FIRES: flames, and the light they and magic throw around them. Real lights would be far
// too much work with fifty torches, so each is a soft bright picture added on top.

import { Color3, DynamicTexture, MeshBuilder, StandardMaterial, type Scene } from "../core/babylon";
import { TILT } from "./cameraMath";
import type { Glow } from "./towerArt";
import { Copies } from "./models";

/** Babylon's number for "add this light to what's behind it". */
export const ADD = 1;
/** And for "draw it even behind something". */
export const ALWAYS = 519;
/** Half the height of a picture that leans back toward the camera. */
const LEANS = Math.cos(TILT) / 2;

export class Fires {
  readonly pools: Copies[];
  /** A few pictures of the same fire, shown in turns. */
  private readonly flames: Copies[];
  private readonly blueFlames: Copies[];
  private readonly calmFlames: Copies[];
  private readonly halo: Copies;
  private readonly magic: Copies;

  constructor(scene: Scene) {
    const glow = (name: string, draw: (pen: CanvasRenderingContext2D) => void) => {
      const texture = new DynamicTexture(name, 128, scene, true);
      const pen = texture.getContext() as CanvasRenderingContext2D;
      pen.fillStyle = "#000";
      pen.fillRect(0, 0, 128, 128);
      draw(pen);
      texture.update();
      const material = new StandardMaterial(name, scene);
      material.disableLighting = true;
      material.emissiveTexture = texture;
      material.diffuseColor = Color3.Black();
      material.specularColor = Color3.Black();
      material.alphaMode = ADD;
      material.alpha = 0.99; // anything below 1 makes it mix at all
      material.disableDepthWrite = true;
      material.backFaceCulling = false;
      const plane = MeshBuilder.CreatePlane(name, { size: 1 }, scene);
      plane.material = material;
      return new Copies(plane);
    };
    const soft = (pen: CanvasRenderingContext2D, x: number, y: number, r: number, stops: [number, string][]) => {
      const fill = pen.createRadialGradient(x, y, 0, x, y, r);
      for (const [at, color] of stops) fill.addColorStop(at, color);
      pen.fillStyle = fill;
      pen.fillRect(0, 0, 128, 128);
    };
    // Fire has no outline: many soft tongues, wide and red below, thin and torn above.
    const burning = (name: string, seed: number, [edge, body, core]: [string, string, string]) => glow(`${name}${seed}`, (pen) => {
      pen.globalCompositeOperation = "lighter";
      const roll = (i: number) => {
        const n = Math.sin((seed + 1) * 91.7 + i * 37.31) * 9973.13;
        return n - Math.floor(n);
      };
      const tongue = (i: number, color: string, wide: number, tall: number) => {
        const [root, lean] = [64 + (roll(i) - 0.5) * wide, (roll(i + 50) - 0.5) * 34];
        const steps = 13;
        for (let k = 0; k < steps; k++) {
          const t = k / steps;
          const x = root + lean * t * t + Math.sin(t * 7 + i * 2 + seed * 2) * 6 * t;
          const y = 97 - t * tall * (0.6 + roll(i + 90) * 0.5);
          const size = (wide * 0.42 + 4) * (1 - t) ** 0.8 + 2.5;
          const fill = pen.createRadialGradient(x, y, 0, x, y, size);
          fill.addColorStop(0, color);
          fill.addColorStop(1, "#000");
          pen.fillStyle = fill;
          pen.fillRect(x - size, y - size, size * 2, size * 2);
        }
      };
      for (let i = 0; i < 7; i++) tongue(i, edge, 40, 84);
      for (let i = 10; i < 15; i++) tongue(i, body, 24, 64);
      for (let i = 20; i < 23; i++) tongue(i, core, 11, 40);
      pen.globalCompositeOperation = "source-over";
    });
    this.flames = [0, 1, 2, 3].map((i) => burning("flame", i, ["#2c0801", "#3a1503", "#3c280e"]));
    this.blueFlames = [0, 1, 2].map((i) => burning("blueFlame", i, ["#031626", "#0a2c3e", "#2c4a52"]));
    this.calmFlames = [0, 1, 2, 3].map((i) => burning("calmFlame", i, ["#1c0601", "#260e02", "#241809"]));
    this.halo = glow("halo", (pen) => soft(pen, 64, 64, 64, [[0, "#c8752a"], [0.25, "#6b3510"], [0.6, "#200e04"], [1, "#000"]]));
    this.magic = glow("magic", (pen) => soft(pen, 64, 64, 64, [[0, "#dce8ff"], [0.08, "#5c92e6"], [0.3, "#112a58"], [0.65, "#050d20"], [1, "#000"]]));
    // Light spills over what is near it. Hidden behind the ground, a big one would end in a hard edge.
    for (const light of [this.halo, this.magic]) light.mesh.material!.depthFunction = ALWAYS;
    this.pools = [...this.flames, ...this.blueFlames, ...this.calmFlames, this.halo, this.magic];
  }

  /** @param power how much the surroundings light up: little by day, a lot at night */
  draw(glows: readonly Glow[], power: number, time: number, yaw: number): void {
    for (const { x, y, z, isMagic, isFlame, seed, size: scale = 1, glare = 1, isLow, isCalm } of glows) {
      const flicker = isCalm
        ? 0.92 + Math.sin(time * 5 + seed * 3.1) * 0.05
        : 0.86 + Math.sin(time * 9 + seed * 3.1) * 0.08 + Math.sin(time * 23 + seed) * 0.06;
      const near = (copies: Copies, size: number, up = 0) => {
        const copy = copies.next();
        // A touch toward the camera, so walls right behind don't cut it off.
        // On the ground, raised by half its height, or the ground would cut it in two.
        copy.position.set(x - Math.sin(yaw) * 0.12, y + up + 0.08 + (isLow ? size * LEANS : 0), z - Math.cos(yaw) * 0.12);
        copy.rotation.set(TILT, yaw, 0);
        copy.scaling.setAll(size);
        return copy;
      };
      if (isFlame) {
        const all = isMagic ? this.blueFlames : isCalm ? this.calmFlames : this.flames;
        const beat = Math.floor(time * (isCalm ? 8 : 13) + seed * 5.3);
        const flame = near(all[beat % all.length]!, 0.5 * flicker * scale, 0.12 * scale);
        if (beat % 2) flame.scaling.x *= -1;
      }
      if (isMagic) {
        near(this.magic, (0.3 + power * (isFlame ? 0.9 : 0.55)) * flicker * scale);
      } else {
        near(this.halo, (0.4 + power * 1.7) * flicker * scale * glare);
      }
    }
  }
}
