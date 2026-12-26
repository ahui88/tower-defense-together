import { describe, expect, it } from "vitest";
import { Sim } from "../sim/sim";
import { fitField, toScreen } from "./cameraMath";
import { towerUnder } from "./pick";

describe("clicking a tower", () => {
  it("finds the near one, also by its roof, and never the one behind", () => {
    for (const [w, h] of [[1280, 720], [390, 844]] as const) {
      const sim = new Sim({ map: "open", players: 1 });
      sim.gold[0] = 100_000;
      // Two in a row, seen from the camera: one hides the foot of the other.
      const [far, near] = w > h ? [[12, 12], [10, 12]] : [[8, 12], [8, 14]];
      for (const [x, y] of [far!, near!]) sim.step([{ type: "build", player: 0, kind: "bolt", x: x!, y: y! }]);
      expect(sim.towers).toHaveLength(2);
      for (const tower of sim.towers) tower.level = 3;
      const view = fitField(sim.field, w, h, 60, 100);
      const point = (at: number[], height: number) => toScreen(view, at[0]! + 1 - sim.field.width / 2, height, sim.field.length / 2 - at[1]! - 1);
      for (const height of [0.5, 1.3, 1.9]) {
        const p = point(near!, height);
        expect(towerUnder(sim, view, p.x, p.y)?.id).toBe(sim.towers[1]!.id);
      }
      // The front wall of the far one shows above the near one.
      const side = w > h ? [far![0]! - 0.8, far![1]!] : [far![0]!, far![1]! + 0.8];
      const wall = point(side, 1.2);
      expect(towerUnder(sim, view, wall.x, wall.y)?.id).toBe(sim.towers[0]!.id);
      const roof = point(far!, 1.95);
      expect(towerUnder(sim, view, roof.x, roof.y)?.id).toBe(sim.towers[0]!.id);
    }
  });

  it("finds nothing on open ground", () => {
    const sim = new Sim({ map: "open", players: 1 });
    const view = fitField(sim.field, 1280, 720, 60, 100);
    expect(towerUnder(sim, view, 640, 360)).toBeUndefined();
  });
});
