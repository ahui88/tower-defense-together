// GEAR: what the Warlord's last army wears against the tower it fears most, and the saboteurs' hoods.
// Simple shapes made in code, drawn on top of the figures in the same light.

import { Color3, Mesh, MeshBuilder, Quaternion, Vector3, type StandardMaterial } from "../core/babylon";
import type { Craft, EnemyKind } from "../config/gameData";
import { BUILDS, LAYER, isHound } from "./enemyArt";
import type { ModelFiles } from "./modelFiles";
import type { Copies } from "./models";

/** A Walker's measures, which the shapes are made for. */
const CHEST = BUILDS.walker.chest;

const COATS: Record<Exclude<Craft, "bolt"> | "hood", string> = {
  fire: "#3d7396", ice: "#b9a488", storm: "#4b3424", cannon: "#d2bd84", hood: "#2b2029",
};

export class GearArt {
  private readonly coats = {} as Record<keyof typeof COATS, { cloak: Copies; blanket: Copies }>;
  private readonly shield: Copies;

  constructor(files: ModelFiles) {
    const paint = (name: string, color: string) => {
      const material = files.material(name);
      material.diffuseColor = Color3.FromHexString(color);
      material.emissiveColor = material.diffuseColor.scale(0.16);
      material.backFaceCulling = false;
      material.twoSidedLighting = true;
      return material;
    };
    const finish = (mesh: Mesh, material: StandardMaterial) => {
      mesh.material = material;
      mesh.renderingGroupId = LAYER.enemies;
      return files.plain(mesh);
    };
    const half = (name: string, height: number, top: number, bottom: number) => MeshBuilder.CreateCylinder(name, {
      height, diameterTop: top, diameterBottom: bottom, arc: 0.5, tessellation: 12, cap: Mesh.NO_CAP,
    }, files.scene);
    for (const [id, color] of Object.entries(COATS) as [keyof typeof COATS, string][]) {
      const material = paint(`coat-${id}`, color);
      // Hangs from the shoulders, open at the front.
      const cloak = half(`cloak-${id}`, 0.66, 0.36, 0.62);
      // Lies over the back of a hound.
      const blanket = half(`blanket-${id}`, 0.62, 0.4, 0.42);
      blanket.rotation.x = -Math.PI / 2;
      blanket.bakeCurrentTransformIntoVertices();
      this.coats[id] = { cloak: finish(cloak, material), blanket: finish(blanket, material) };
    }
    const wood = paint("shield-wood", "#7b4f2c");
    const board = MeshBuilder.CreateCylinder("shield", { height: 0.05, diameter: 0.56, tessellation: 14 }, files.scene);
    const boss = MeshBuilder.CreateSphere("shield-boss", { diameter: 0.18, segments: 6 }, files.scene);
    boss.position.y = 0.03;
    const all = Mesh.MergeMeshes([board, boss], true)!;
    all.rotation.x = Math.PI / 2;
    all.bakeCurrentTransformIntoVertices();
    this.shield = finish(all, wood);
  }

  /** @param y where its feet are */
  draw(gear: Craft | "hood", kind: EnemyKind, x: number, y: number, z: number, facing: number): void {
    const { chest, girth, size } = BUILDS[kind];
    const hound = isHound(kind);
    const scale = hound ? size * 1.15 : chest / CHEST;
    const put = (copies: Copies, up: number, forward: number, aside: number, pitch: number) => {
      const copy = copies.next();
      const [sin, cos] = [Math.sin(facing), Math.cos(facing)];
      copy.position.set(x + sin * forward + cos * aside, y + up, z + cos * forward - sin * aside);
      copy.rotationQuaternion = Quaternion.RotationYawPitchRoll(facing, pitch, 0);
      copy.scaling = new Vector3(scale, scale, scale);
    };
    if (gear === "bolt") {
      if (hound) put(this.shield, chest + 0.16, 0.05, 0, -Math.PI / 2);
      else put(this.shield, chest * 0.95, girth + 0.16 * scale, -0.1 * scale, -0.12);
      return;
    }
    const { cloak, blanket } = this.coats[gear];
    if (hound) put(blanket, chest - 0.02, 0, 0, 0);
    else put(cloak, chest * 0.86, -0.02, 0, 0.08);
  }
}
