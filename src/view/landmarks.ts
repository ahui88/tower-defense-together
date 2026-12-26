// LANDMARKS: the broken gatehouse the enemies come through, and the shrine with the crystal you defend.

import { Color3, Mesh, MeshBuilder, type StandardMaterial } from "../core/babylon";
import type { ModelFiles } from "./modelFiles";
import { Copies } from "./models";
import type { Glow } from "./towerArt";

type Spot = readonly [x: number, y: number, z: number];

const CALM = Color3.FromHexString("#2f86b4");
const HURT = Color3.FromHexString("#ff2a2a");

export class Landmarks {
  private readonly gate: Copies;
  private readonly gateShade: Copies;
  private readonly shrine: Copies;
  private readonly heart: Copies;
  private readonly crystal: StandardMaterial;
  private flames: Record<"gate" | "shrine", Spot[]> = { gate: [], shrine: [] };

  constructor(private readonly files: ModelFiles) {
    this.gate = files.painted("gate");
    this.shrine = files.painted("shrine");
    this.crystal = files.material("heart");
    this.heart = files.model("heart", this.crystal, true);
    // Simple pillars inside the gate throw its shadow.
    const parts = ([[-1.38, 2.3], [1.38, 1.9]] as const).map(([x, tall]) => {
      const pillar = MeshBuilder.CreateBox("p", { width: 0.5, depth: 0.5, height: tall }, files.scene);
      pillar.position.set(x, tall / 2, 0);
      return pillar;
    });
    const beam = MeshBuilder.CreateBox("p", { width: 3.2, depth: 0.1, height: 0.1 }, files.scene);
    beam.position.y = 1.94;
    const shade = Mesh.MergeMeshes([...parts, beam], true)!;
    shade.name = "gateShade";
    shade.material = files.material("gateInside");
    (shade.material as StandardMaterial).diffuseColor = Color3.FromHexString("#120f0d");
    this.gateShade = files.pool(new Copies(shade, files.shadows));
  }

  async load(): Promise<void> {
    const info = JSON.parse(new TextDecoder().decode(await this.files.file("towers.json")));
    this.flames = { gate: info.gate.flames, shrine: info.shrine.flames };
  }

  drawGate([x, y, z]: Spot, glows: Glow[]): void {
    this.gate.next().position.set(x, y, z);
    this.gateShade.next().position.set(x, y, z);
    this.flames.gate.forEach(([fx, fy, fz], i) => glows.push({ x: x + fx, y: y + fy, z: z + fz, isMagic: false, isFlame: true, seed: 90 + i, size: 1.2 }));
  }

  /** @param hurt 1 right after someone got through, then falling to 0 */
  drawShrine([x, y, z]: Spot, size: number, hurt: number, time: number, glows: Glow[]): void {
    const stones = this.shrine.next();
    stones.position.set(x, y, z);
    stones.scaling.setAll(size);
    this.flames.shrine.forEach(([fx, fy, fz], i) => glows.push({ x: x + fx * size, y: y + fy * size, z: z + fz * size, isMagic: false, isFlame: true, seed: 80 + i }));
    const heart = this.heart.next();
    const high = y + (1.32 + Math.sin(time * 1.7) * 0.06) * size;
    heart.position.set(x, high, z);
    heart.rotation.y = time * 0.6;
    heart.scaling.setAll(size * (1 + hurt * 0.3));
    this.crystal.emissiveColor = Color3.Lerp(CALM, HURT, hurt);
    glows.push({ x, y: high, z, isMagic: hurt < 0.3, isFlame: false, seed: 79, size: (hurt < 0.3 ? 2.4 : 1.6) * size });
  }
}
