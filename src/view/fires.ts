// FIRES: flames, and the light they and magic throw around them. Real lights would be far
// too much work with fifty torches, so each is a soft bright picture added on top.

import { Color3, DynamicTexture, MeshBuilder, StandardMaterial, type Scene } from "../core/babylon";
import { TILT } from "./cameraMath";
import type { Glow } from "./towerArt";
import { Copies } from "./models";

/** Babylon's number for "add this light to what's behind it". */
const ADD = 1;

export class Fires {
  readonly pools: Copies[];
  private readonly flame: Copies;
  private readonly blueFlame: Copies;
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
    const burning = (name: string, colors: [string, string, string]) => glow(name, (pen) => {
      pen.filter = "blur(4px)";
      ([[30, 104], [21, 78], [11, 48]] as const).forEach(([width, height], i) => {
        pen.fillStyle = colors[i]!;
        pen.beginPath();
        pen.moveTo(64, 118 - height);
        pen.bezierCurveTo(64 + width * 0.5, 118 - height * 0.55, 64 + width, 112, 64, 118);
        pen.bezierCurveTo(64 - width, 112, 64 - width * 0.6, 118 - height * 0.5, 64, 118 - height);
        pen.fill();
      });
      pen.filter = "none";
    });
    this.flame = burning("flame", ["#b23a08", "#f08a1c", "#ffe9a8"]);
    this.blueFlame = burning("blueFlame", ["#0c4a7c", "#39a8dc", "#dcf7ff"]);
    this.halo = glow("halo", (pen) => soft(pen, 64, 64, 64, [[0, "#c8752a"], [0.25, "#6b3510"], [0.6, "#200e04"], [1, "#000"]]));
    this.magic = glow("magic", (pen) => soft(pen, 64, 64, 64, [[0, "#d8f6ff"], [0.08, "#58b4de"], [0.3, "#103a52"], [0.65, "#04121b"], [1, "#000"]]));
    this.pools = [this.flame, this.blueFlame, this.halo, this.magic];
  }

  /** @param power how much the surroundings light up: little by day, a lot at night */
  draw(glows: readonly Glow[], power: number, time: number, yaw: number): void {
    for (const { x, y, z, isMagic, isFlame, seed, size: scale = 1 } of glows) {
      const flicker = 0.86 + Math.sin(time * 9 + seed * 3.1) * 0.08 + Math.sin(time * 23 + seed) * 0.06;
      const near = (copies: Copies, size: number, up = 0) => {
        const copy = copies.next();
        // A touch toward the camera, so walls right behind don't cut it off.
        copy.position.set(x - Math.sin(yaw) * 0.12, y + up + 0.08, z - Math.cos(yaw) * 0.12);
        copy.rotation.set(TILT, yaw, 0);
        copy.scaling.setAll(size);
      };
      if (isFlame) near(isMagic ? this.blueFlame : this.flame, 0.38 * flicker, 0.1);
      if (isMagic) {
        near(this.magic, (0.3 + power * (isFlame ? 0.9 : 0.55)) * flicker * scale);
      } else {
        near(this.halo, (0.4 + power * 1.7) * flicker * scale);
      }
    }
  }
}
