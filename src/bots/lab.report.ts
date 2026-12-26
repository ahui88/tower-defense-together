// `npm run balance -- lab`: how much gold each kind of tower needs to hold a wave, in the best spots.
// The scripted players of the other report spread their gold, so they rarely reach the last level.
import { test } from "vitest";
import { CELL, TOWERS, maxLevel, statsOf, type PathId, type TowerKind } from "../config/gameData";
import { MAPS, MAP_IDS, type MapId } from "../config/maps";
import { cellX, cellY, traceRoute } from "../sim/paths";
import { Sim, towerCenter } from "../sim/sim";
import { wallSpots } from "./bots";

type Mix = { kind: TowerKind; level: number; path: PathId | null };
const cost = ({ kind, level, path }: Mix) => TOWERS[kind].cost
  + TOWERS[kind].upgradeCost.slice(0, level - 1).reduce((a, b) => a + b, 0) + (TOWERS[kind].paths.find((p) => p.id === path)?.cost ?? 0);

/** Fills the best spots until the gold is gone, then sends one wave and counts what gets through. */
function trial(map: MapId, budget: number, mix: Mix, wave: number): { leaks: number; towers: number } {
  const sim = new Sim({ map, players: 1 });
  sim.gold[0] = 1e6;
  if (map === "open") for (const [x, y] of wallSpots(3)) sim.step([{ type: "build", player: 0, kind: "bolt", x, y }]);
  for (const t of sim.towers) t.wait = 1e6; // only walls, they don't shoot
  const walls = new Set(sim.towers.map((t) => t.id));
  const route = traceRoute(sim.field, sim.blocked, sim.distance);
  const reach = statsOf(mix.kind, mix.level, mix.path).range;
  const spots: { x: number; y: number; seen: number }[] = [];
  for (let y = 0; y < sim.field.length - 1; y++) for (let x = 0; x < sim.field.width - 1; x++) {
    const seen = route.filter((c) => (cellX(sim.field, c) * CELL + 500 - towerCenter(x)) ** 2 + (cellY(sim.field, c) * CELL + 500 - towerCenter(y)) ** 2 <= reach ** 2).length;
    spots.push({ x, y, seen });
  }
  spots.sort((a, b) => b.seen - a.seen);
  let left = budget;
  for (const { x, y } of spots) {
    if (left < cost(mix)) break;
    const wall = sim.towers.find((t) => t.x === x && t.y === y && walls.has(t.id));
    if (map === "open" ? !wall : sim.whyNotBuild(0, mix.kind, x, y)) continue;
    if (wall) { walls.delete(wall.id); Object.assign(wall, { kind: mix.kind, level: mix.level, path: mix.path, wait: 0 }); }
    else { sim.step([{ type: "build", player: 0, kind: mix.kind, x, y }]); Object.assign(sim.towers.at(-1)!, { level: mix.level, path: mix.path }); }
    left -= cost(mix);
  }
  sim.wave = wave - 1;
  sim.lives = 1e6;
  sim.step([{ type: "callWave", player: 0 }]);
  for (let i = 0; i < 20_000 && sim.wave === wave && sim.phase === "wave"; i++) sim.step();
  return { leaks: 1e6 - sim.lives, towers: Math.floor(budget / cost(mix)) };
}

test("lab", () => {
  const mixes: Record<string, Mix> = {
    "level 3": { kind: "bolt", level: 3, path: null },
    pierce: { kind: "bolt", level: maxLevel("bolt"), path: "pierce" },
    volley: { kind: "bolt", level: maxLevel("bolt"), path: "volley" },
    "cannon 3": { kind: "cannon", level: 3, path: null },
  };
  for (const map of MAP_IDS) {
    console.log(`\n${MAPS[map].name}: gold it takes to hold a wave (at most 2 lives lost)`);
    console.table(Object.entries(mixes).map(([name, mix]) => {
      const row: Record<string, string | number> = { name };
      for (const wave of [5, 6, 7, 8, 9, 10]) {
        const towers = [...Array(60).keys()].find((n) => trial(map, (n + 1) * cost(mix), mix, wave).leaks <= 2);
        row[`wave ${wave}`] = towers === undefined ? "-" : (towers + 1) * cost(mix);
      }
      return row;
    }));
  }
});
