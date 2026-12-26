// CAMERA MATH: between the ground and the glass, in both directions. No Babylon in here,
// so it can be tested. The camera has a fixed tilt; it can slide, zoom and be turned a quarter.

import { CELL } from "../config/gameData";
import type { Field } from "../config/maps";

export const TILT = 1.02; // radians above the horizon, about 58°
export const FOV = 0.6; // up and down, in radians

export interface CameraView {
  /** What the camera looks at, on the ground. */
  x: number;
  z: number;
  distance: number;
  /** 0: the gate is at the top. π/2: the gate is at the left (wide screens). */
  yaw: number;
  /** Screen size in pixels. */
  width: number;
  height: number;
}

/** Field units (thousandths of a cell) to world meters. One cell is one meter, and the field is centered. */
export const worldX = (field: Field, unitsX: number) => unitsX / CELL - field.width / 2;
export const worldZ = (field: Field, unitsY: number) => field.length / 2 - unitsY / CELL;

type Vec = [number, number, number];
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

function axes(yaw: number): { forward: Vec; right: Vec; up: Vec } {
  const s = Math.sin(yaw);
  const c = Math.cos(yaw);
  const flat = Math.cos(TILT);
  const down = Math.sin(TILT);
  return { forward: [s * flat, -down, c * flat], right: [c, 0, -s], up: [s * down, flat, c * down] };
}

export function eye(view: CameraView): Vec {
  const { forward } = axes(view.yaw);
  return [view.x - forward[0] * view.distance, -forward[1] * view.distance, view.z - forward[2] * view.distance];
}

/** Where a point in the world shows up on the screen, in pixels. */
export function toScreen(view: CameraView, x: number, y: number, z: number): { x: number; y: number } {
  const { forward, right, up } = axes(view.yaw);
  const e = eye(view);
  const ray: Vec = [x - e[0], y - e[1], z - e[2]];
  const scale = view.height / 2 / Math.tan(FOV / 2) / Math.max(0.01, dot(ray, forward));
  return { x: view.width / 2 + dot(ray, right) * scale, y: view.height / 2 - dot(ray, up) * scale };
}

/** The point under a pixel, on a flat plane at some height. */
export function toGround(view: CameraView, px: number, py: number, height = 0): { x: number; z: number } {
  const { forward, right, up } = axes(view.yaw);
  const unit = Math.tan(FOV / 2) / (view.height / 2);
  const h = (px - view.width / 2) * unit;
  const v = (view.height / 2 - py) * unit;
  const ray = forward.map((f, i) => f + right[i]! * h + up[i]! * v) as Vec;
  const e = eye(view);
  const t = (height - e[1]) / Math.min(-0.01, ray[1]);
  return { x: e[0] + ray[0] * t, z: e[2] + ray[2] * t };
}

/** The closest view that shows the whole field between the bars at the top and bottom. */
export function fitField(field: Field, width: number, height: number, top: number, bottom: number): CameraView {
  // The long side of the field goes along the long side of the screen.
  const yaw = width > height === field.length > field.width ? Math.PI / 2 : 0;
  const hw = field.width / 2 + 0.5;
  const hl = field.length / 2 + 0.5;
  const corners = [[-hw, -hl], [hw, -hl], [-hw, hl], [hw, hl]] as const;
  const lookAt = (slide: number, distance: number): CameraView =>
    ({ x: slide * Math.sin(yaw), z: slide * Math.cos(yaw), distance, yaw, width, height });
  let best: CameraView | null = null;
  let bestScore = Infinity;
  let nearest = Infinity;
  for (let distance = 18; distance <= Math.min(160, nearest * 1.12); distance += 0.5) {
    for (let slide = -14; slide <= 14; slide += 0.25) {
      const view = lookAt(slide, distance);
      const spots = corners.map(([x, z]) => toScreen(view, x, 0, z));
      const above = Math.min(...spots.map((p) => p.y)) - top;
      const below = height - bottom - Math.max(...spots.map((p) => p.y));
      if (above < 0 || below < 0 || spots.some((p) => p.x < 4 || p.x > width - 4)) continue;
      nearest = Math.min(nearest, distance);
      // Close is good, but sitting in the middle is worth stepping back a little.
      const score = Math.abs(above - below) + (distance - nearest) * 12;
      if (score < bestScore) {
        bestScore = score;
        best = view;
      }
    }
  }
  return best ?? lookAt(0, 120);
}
