// `npm run balance` prints these tables.
import { test } from "vitest";
import { MAPS, MAP_IDS } from "../config/maps";
import { plansFor, play } from "./bots";

for (const map of MAP_IDS) {
  test(map, () => {
    const rows = Object.entries(plansFor(map)).flatMap(([name, plan]) =>
      [1, 2].flatMap((players) => [false, true].map((callEarly) => {
        const r = play(Array.from({ length: players }, plan), { callEarly, map });
        return {
          plan: name, players, early: callEarly ? "yes" : "", result: r.won ? "WON" : `lost in wave ${r.wave}`,
          lives: r.lives, kills: r.match.sim.kills, route: r.route, towers: r.towers, minutes: +(r.seconds / 60).toFixed(1),
        };
      })));
    console.log(`\n${MAPS[map].name}`);
    console.table(rows);
  });
}
