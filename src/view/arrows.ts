// ARROWS: how they fly, what they leave in the air, and where they end up.
//
// The rules only know when an arrow lands. Everything here is for the eye: it falls like a
// real thing, quivers as it leaves the bow, spins on its feathers, and stays where it hits.

import { Color4, DynamicTexture, Mesh, MeshBuilder, Quaternion, StandardMaterial, Vector3, VertexBuffer, type Scene } from "../core/babylon";
import type { Shot } from "../sim/sim";
import { LAYER } from "./enemyArt";
import type { ModelFiles } from "./modelFiles";
import type { Copies } from "./models";

/** A repeatable "random" number from 0 to 1. */
export const chance = (seed: number, salt = 0) => {
  const n = Math.sin(seed * 12.9898 + salt * 78.233) * 43758.5453;
  return n - Math.floor(n);
};

interface Style {
  /** How high it arcs, as a part of the distance. */
  lift: number;
  /** Length of the wisp behind it, in cells, and how strong and wide that is. */
  wake: number;
  alpha: number;
  width: number;
  /** Turns around its own axis per cell. */
  spin: number;
}

const STYLES: Record<"single" | "volley" | "pierce", Style> = {
  single: { lift: 0.07, wake: 1.7, alpha: 0.5, width: 0.07, spin: 0.55 },
  volley: { lift: 0.24, wake: 1.6, alpha: 0.42, width: 0.06, spin: 0.55 },
  pierce: { lift: 0.015, wake: 3.6, alpha: 0.6, width: 0.1, spin: 0.9 },
};

/** Pieces the wisp is made of. Each is straight; together they follow the curve. */
const PIECES = 5;
/** Seconds an arrow stands in the ground, the last part of them sinking away. */
const STANDS = 4;
const MOST_STANDING = 25;

interface Standing {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  isHeavy: boolean;
  age: number;
}

export class Arrows {
  /** For arrows stuck in enemies: drawn in the same layer as they are. */
  readonly stuck: Copies;
  private readonly light: Copies;
  private readonly heavy: Copies;
  private readonly wisp: Copies;
  private standing: Standing[] = [];
  private brightness = 1;
  /** From far away a true arrow would be thinner than a pixel. */
  private thick = 1;
  /** And its wisp too faint to follow. */
  private strong = 1;

  constructor(files: ModelFiles, cloth: StandardMaterial, scene: Scene) {
    this.light = files.model("arrow", cloth, true);
    this.heavy = files.model("bodkin", cloth, true);
    this.stuck = files.ghostOf(this.light, cloth);
    this.stuck.mesh.renderingGroupId = LAYER.enemies;

    // Soft across, so it has no edge. Two crossed planes, so it shows from every side.
    const texture = new DynamicTexture("wisp", { width: 32, height: 4 }, scene, true);
    const pen = texture.getContext() as CanvasRenderingContext2D;
    const across = pen.createLinearGradient(0, 0, 32, 0);
    for (const [at, alpha] of [[0, 0], [0.3, 0.25], [0.5, 1], [0.7, 0.25], [1, 0]] as const) across.addColorStop(at, `rgba(255,255,255,${alpha})`);
    pen.fillStyle = across;
    pen.fillRect(0, 0, 32, 4);
    texture.update();
    texture.hasAlpha = true;
    const material = files.material("wisp");
    material.diffuseTexture = texture;
    material.useAlphaFromDiffuseTexture = true;
    material.disableLighting = true;
    material.emissiveColor.set(1, 1, 1);
    material.disableDepthWrite = true;
    material.backFaceCulling = false;
    const planes = [0, Math.PI / 2].map((roll) => {
      const plane = MeshBuilder.CreatePlane("p", { size: 1 }, scene);
      plane.rotation.set(Math.PI / 2, 0, 0);
      plane.bakeCurrentTransformIntoVertices();
      plane.rotation.set(0, 0, roll);
      return plane;
    });
    const wisp = Mesh.MergeMeshes(planes, true)!;
    wisp.name = "wisp";
    wisp.material = material;
    wisp.hasVertexAlpha = true;
    wisp.registerInstancedBuffer(VertexBuffer.ColorKind, 4);
    wisp.instancedBuffers.color = new Color4(1, 1, 1, 1);
    wisp.renderingGroupId = LAYER.glow;
    this.wisp = files.plain(wisp);
  }

  setMood(light: number): void {
    this.brightness = light;
  }

  clear(): void {
    this.standing = [];
  }

  beginFrame(distance: number): void {
    this.thick = Math.min(3, Math.max(1, distance / 13));
    this.strong = 1 + (this.thick - 1) * 0.4;
  }

  /** @param t how far along it is, 0 to 1 */
  drawShot(shot: Pick<Shot, "id" | "path">, t: number, from: Vector3, to: Vector3): Vector3 | undefined {
    const { id, path } = shot;
    const style = STYLES[path === "pierce" || path === "volley" ? path : "single"];
    // The archers of a volley don't let go at quite the same moment, but their arrows land together.
    const late = path === "volley" ? chance(id) * 0.3 : 0;
    if (t < late) return undefined;
    const now = (t - late) / (1 - late);
    const way = to.subtract(from);
    const reach = Math.max(0.01, way.length());
    const lift = reach * style.lift * (path === "volley" ? 0.75 + chance(id, 1) * 0.5 : 1);
    const at = (u: number) => new Vector3(from.x + way.x * u, from.y + way.y * u + 4 * lift * u * (1 - u), from.z + way.z * u);
    const pitch = -Math.atan2(way.y + 4 * lift * (1 - 2 * now), Math.hypot(way.x, way.z));
    const flown = now * reach;
    // It bends around the bow and quivers for the first cell or two.
    const quiver = Math.sin(flown * 9 + id) * 0.09 * Math.exp(-flown * 1.1);

    const arrow = (path === "pierce" ? this.heavy : this.light).next();
    arrow.position.copyFrom(at(now));
    arrow.rotation.set(pitch + quiver * 0.5, Math.atan2(way.x, way.z) + quiver, flown * style.spin * Math.PI * 2);
    arrow.scaling.set(this.thick, this.thick, 1 + (this.thick - 1) * 0.3);
    this.drawWake(at, now, Math.min(1, (style.wake * this.strong) / reach), style, path === "pierce");
    return arrow.position;
  }

  /** The heavy arrow after its first victim: on in a straight line, slowly falling. */
  drawThrough(from: Vector3, to: Vector3, t: number): void {
    const way = to.subtract(from);
    const reach = Math.max(0.01, way.length());
    const at = (u: number) => new Vector3(from.x + way.x * u, from.y + way.y * u * Math.abs(u), from.z + way.z * u);
    const arrow = this.heavy.next();
    arrow.position.copyFrom(at(t));
    arrow.rotation.set(-Math.atan2(way.y * 2 * t, Math.hypot(way.x, way.z)), Math.atan2(way.x, way.z), t * reach * STYLES.pierce.spin * Math.PI * 2);
    arrow.scaling.set(this.thick, this.thick, 1 + (this.thick - 1) * 0.3);
    // The wisp reaches back past the victim, so the flight reads as one long line.
    this.drawWake((u) => at(u), t, STYLES.pierce.wake / reach, STYLES.pierce, true, true);
  }

  private drawWake(at: (u: number) => Vector3, now: number, span: number, style: Style, isCold: boolean, mayStartEarlier = false): void {
    let head = at(now);
    for (let i = 0; i < PIECES; i++) {
      const u = now - (span * (i + 1)) / PIECES;
      const tail = at(mayStartEarlier ? u : Math.max(0, u));
      const way = head.subtract(tail);
      const long = way.length();
      if (long < 0.02) break;
      const piece = this.wisp.next();
      piece.position.copyFrom(head.add(tail).scaleInPlace(0.5));
      piece.rotation.set(-Math.atan2(way.y, Math.hypot(way.x, way.z)), Math.atan2(way.x, way.z), 0);
      const left = 1 - i / PIECES;
      piece.scaling.set(style.width * this.thick * (0.4 + left * 0.6), style.width * this.thick * (0.4 + left * 0.6), long);
      const b = 0.35 + this.brightness * 0.6;
      (piece.instancedBuffers.color as Color4) = isCold
        ? new Color4(0.72 * b, 0.88 * b, b, Math.min(0.95, style.alpha * this.strong) * left)
        : new Color4(b, 0.96 * b, 0.88 * b, Math.min(0.95, style.alpha * this.strong) * left);
      head = tail;
    }
  }

  /** It hit the ground and stays there. */
  stand(x: number, y: number, z: number, yaw: number, pitch: number, isHeavy: boolean): void {
    if (this.standing.length >= MOST_STANDING) this.standing.shift();
    this.standing.push({ x, y, z, yaw, pitch, isHeavy, age: 0 });
  }

  endFrame(seconds: number): void {
    for (const it of this.standing) {
      it.age += seconds;
      const arrow = (it.isHeavy ? this.heavy : this.light).next();
      const sink = Math.max(0, it.age - STANDS + 1) * 0.5;
      const hum = Math.sin(it.age * 70) * 0.09 * Math.exp(-it.age * 9); // it trembles for a moment
      arrow.position.set(it.x, it.y - sink, it.z);
      arrow.rotation.set(it.pitch + hum, it.yaw, 0);
      arrow.scaling.set(this.thick, this.thick, 1);
    }
    this.standing = this.standing.filter((it) => it.age < STANDS);
  }

  /** Puts an arrow into a body that may be turned or falling. */
  drawStuck(body: Quaternion, x: number, y: number, z: number, spot: Vector3, yaw: number, pitch: number): void {
    const arrow = this.stuck.next();
    const at = spot.applyRotationQuaternion(body);
    arrow.position.set(x + at.x, y + at.y, z + at.z);
    arrow.rotationQuaternion = body.multiply(Quaternion.RotationYawPitchRoll(yaw, pitch, 0));
    arrow.scaling.set(this.thick, this.thick, 0.85);
  }
}
