// `npm run balance` prints this table.
import { test } from "vitest";
import { PLANS, play } from "./bots";

test("balance report", () => {
  const rows = Object.entries(PLANS).flatMap(([name, plan]) =>
    [false, true].map((callEarly) => {
      const r = play(plan(), { callEarly });
      return {
        plan: name, early: callEarly ? "yes" : "", result: r.won ? "WON" : `lost in wave ${r.wave}`,
        lives: r.lives, kills: r.match.sim.kills, route: r.route, towers: r.towers, minutes: +(r.seconds / 60).toFixed(1),
      };
    }));
  console.table(rows);
});
