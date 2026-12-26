// `npm run balance -- lab`: how much gold each kind of tower needs to hold a wave, in the best spots.
// The scripted players of the other report spread their gold, so they rarely reach the last level.
import { test } from "vitest";
import { CELL, maxLevel, statsOf, type PathId, type TowerKind } from "../config/gameData";
import { MAPS, MAP_IDS, type MapId } from "../config/maps";
import { cellX, cellY, traceRoute } from "../sim/paths";
import { Sim, towerCenter } from "../sim/sim";
import { wallSpots } from "./bots";

type Piece = { kind: TowerKind; level: number; path: PathId | null };
/** Towers bought in turns. */
type Mix = Piece[];
const cost = ({ kind, level, path }: Piece) => Array.from({ length: level }, (_, i) => statsOf(kind, i + 1, path).cost).reduce((a, b) => a + b, 0);

/** Fills the best spots until the gold is gone, then sends one wave and counts what gets through. */
function trial(map: MapId, count: number, mix: Mix, wave: number): number {
  const sim = new Sim({ map, players: 1 });
  sim.gold[0] = 1e6;
  if (map === "open") for (const [x, y] of wallSpots(3)) sim.step([{ type: "build", player: 0, kind: "bolt", x, y }]);
  for (const t of sim.towers) t.wait = 1e6; // only walls, they don't shoot
  const walls = new Set(sim.towers.map((t) => t.id));
  const route = traceRoute(sim.field, sim.blocked, sim.distance);
  const reach = 5000;
  const spots: { x: number; y: number; seen: number }[] = [];
  for (let y = 0; y < sim.field.length - 1; y++) for (let x = 0; x < sim.field.width - 1; x++) {
    const seen = route.filter((c) => (cellX(sim.field, c) * CELL + 500 - towerCenter(x)) ** 2 + (cellY(sim.field, c) * CELL + 500 - towerCenter(y)) ** 2 <= reach ** 2).length;
    spots.push({ x, y, seen });
  }
  spots.sort((a, b) => b.seen - a.seen);
  let placed = 0;
  for (const { x, y } of spots) {
    if (placed >= count) break;
    const { kind, level, path } = mix[placed % mix.length]!;
    const wall = sim.towers.find((t) => t.x === x && t.y === y && walls.has(t.id));
    if (map === "open" ? !wall : sim.whyNotBuild(0, kind, x, y)) continue;
    if (wall) { walls.delete(wall.id); Object.assign(wall, { kind, level, path, wait: 0 }); }
    else { sim.step([{ type: "build", player: 0, kind, x, y }]); Object.assign(sim.towers.at(-1)!, { level, path }); }
    placed += 1;
  }
  sim.wave = wave - 1;
  sim.lives = 1e6;
  sim.step([{ type: "callWave", player: 0 }]);
  for (let i = 0; i < 20_000 && sim.wave === wave && sim.phase === "wave"; i++) sim.step();
  return 1e6 - sim.lives;
}

test("lab", () => {
  const top = (kind: TowerKind, path: PathId | null = null): Piece => ({ kind, level: maxLevel(kind), path });
  const mage = (path: PathId, level: number): Piece => ({ kind: "mage", level, path });
  const mixes: Record<string, Mix> = {
    "bolt 3": [{ kind: "bolt", level: 3, path: null }],
    pierce: [top("bolt", "pierce")], volley: [top("bolt", "volley")], "cannon 3": [top("cannon")],
    ...Object.fromEntries((["fire", "ice", "storm"] as const).flatMap((p) => [2, 3, 4].map((l) => [`${p} ${l}`, [mage(p, l)]]))),
    "2 cannon + 1 ice 3": [top("cannon"), mage("ice", 3), top("cannon")],
    "2 volley + 1 ice 3": [top("bolt", "volley"), mage("ice", 3), top("bolt", "volley")],
    "2 storm + 1 ice": [top("mage", "storm"), top("mage", "ice"), top("mage", "storm")],
    "2 fire + 1 ice": [top("mage", "fire"), top("mage", "ice"), top("mage", "fire")],
  };
  for (const map of MAP_IDS) {
    console.log(`\n${MAPS[map].name}: gold it takes to hold a wave (at most 2 lives lost)`);
    console.table(Object.entries(mixes).map(([name, mix]) => {
      const row: Record<string, string | number> = { name };
      for (const wave of [5, 6, 7, 8, 9, 10]) {
        const count = [...Array(45).keys()].map((n) => n + 1).find((n) => trial(map, n, mix, wave) <= 2);
        row[`wave ${wave}`] = count === undefined ? "-" : Array.from({ length: count }, (_, i) => cost(mix[i % mix.length]!)).reduce((a, b) => a + b, 0);
      }
      return row;
    }));
  }
});
