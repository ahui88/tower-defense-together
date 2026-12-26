// PLOTS: the ground a tower stands on. Each kind has its own, with grass left between two plots,
// so towers side by side still read as separate buildings.
//
//   Bolt: flagstones    Cannon: scorched earth    Frost: snow

import { DynamicTexture, MeshBuilder, type Scene } from "../core/babylon";
import { TOWER_KINDS, type TowerKind } from "../config/gameData";
import type { ModelFiles } from "./modelFiles";
import type { Copies } from "./models";

const PX = 192;
/** In cells. A tower's own ground is 2 x 2. */
const SIZE = 2;

/** The same "random" numbers every time, so a plot always looks the same. */
function dice(seed: number): () => number {
  let n = seed;
  return () => {
    n = (Math.imul(n, 1103515245) + 12345) >>> 0;
    return ((n >>> 8) % 10_000) / 10_000;
  };
}

type Pen = CanvasRenderingContext2D;

/** A blob with a ragged edge around the middle. */
function patch(pen: Pen, roll: () => number, radius: number, square: number, color: string): void {
  pen.fillStyle = color;
  pen.beginPath();
  const steps = 44;
  for (let i = 0; i < steps; i++) {
    const t = (i / steps) * Math.PI * 2;
    const [c, s] = [Math.cos(t), Math.sin(t)];
    // Between a circle (0) and a square (1).
    const reach = radius * (1 + square * (Math.min(1.36, 1 / Math.max(Math.abs(c), Math.abs(s))) - 1)) * (0.95 + roll() * 0.08);
    pen.lineTo(PX / 2 + c * reach, PX / 2 + s * reach);
  }
  pen.fill();
}

function speckle(pen: Pen, roll: () => number, colors: string[], count: number, reach: number): void {
  for (let i = 0; i < count; i++) {
    pen.fillStyle = colors[i % colors.length]!;
    const size = 1.5 + roll() * 4;
    pen.beginPath();
    pen.ellipse(PX / 2 + (roll() - 0.5) * 2 * reach, PX / 2 + (roll() - 0.5) * 2 * reach, size, size * 0.7, roll() * 3, 0, 7);
    pen.fill();
  }
}

const PAINT: Record<TowerKind, (pen: Pen, roll: () => number) => void> = {
  bolt(pen, roll) {
    patch(pen, roll, 88, 0.9, "#6d5b40");
    const step = 25;
    for (let y = 0; y < 7; y++) for (let x = 0; x < 7; x++) {
      const grey = 112 + Math.floor(roll() * 42);
      pen.fillStyle = `rgb(${grey},${grey - 5},${grey - 16})`;
      const inset = 1.5 + roll() * 1.5;
      pen.fillRect(PX / 2 + (x - 3.5) * step + inset + roll() * 2, PX / 2 + (y - 3.5) * step + inset + roll() * 2, step - inset * 2, step - inset * 2);
    }
  },
  cannon(pen, roll) {
    patch(pen, roll, 89, 0.12, "#6b5637");
    patch(pen, roll, 82, 0.12, "#4a3b2a");
    speckle(pen, roll, ["#2f2620", "#5e4c36", "#221d1a", "#7a6547"], 150, 62);
  },
  frost(pen, roll) {
    patch(pen, roll, 90, 0.15, "#a9bccb");
    patch(pen, roll, 83, 0.15, "#dde8f0");
    speckle(pen, roll, ["#f4f9fc", "#b7cad8", "#ffffff"], 90, 60);
  },
};

export function makePlots(files: ModelFiles, scene: Scene): Record<TowerKind, Copies> {
  const plots = TOWER_KINDS.map((kind, i) => {
    const texture = new DynamicTexture(`${kind}Plot`, PX, scene, true);
    const pen = texture.getContext() as Pen;
    PAINT[kind](pen, dice(17 + i));
    // The tower presses on the ground: darker toward the middle.
    const shade = pen.createRadialGradient(PX / 2, PX / 2, PX * 0.3, PX / 2, PX / 2, PX * 0.46);
    shade.addColorStop(0, "rgba(20,14,8,0.6)");
    shade.addColorStop(1, "rgba(20,14,8,0)");
    pen.globalCompositeOperation = "source-atop";
    pen.fillStyle = shade;
    pen.fillRect(0, 0, PX, PX);
    texture.update();
    texture.hasAlpha = true;
    const material = files.material(`${kind}Plot`);
    material.diffuseTexture = texture;
    material.useAlphaFromDiffuseTexture = true;
    material.disableDepthWrite = true;
    const ground = MeshBuilder.CreateGround(`${kind}Plot`, { width: SIZE, height: SIZE }, scene);
    ground.material = material;
    ground.receiveShadows = true;
    return [kind, files.plain(ground)] as const;
  });
  return Object.fromEntries(plots) as Record<TowerKind, Copies>;
}
