import { describe, expect, it } from "vitest";
import { CELL, RULES, TOWERS } from "../config/gameData";
import { MAP_IDS, ROAD, SHARED, fieldFor } from "../config/maps";
import { OPEN_PLANS, ROAD_PLANS, plansFor, play, serpentine } from "../bots/bots";
import { replay } from "./match";
import { UNREACHABLE, cellAt, cellX, cellY, traceRoute } from "./paths";
import { Sim, footprintOf, type Command, type MatchSetup } from "./sim";

const build = (x: number, y: number, kind: "bolt" | "cannon" | "frost" = "bolt"): Command =>
  ({ type: "build", player: 0, kind, x, y });

/** A sim with plenty of gold. */
function rich(setup?: MatchSetup): Sim {
  const sim = new Sim(setup);
  sim.gold.fill(1_000_000);
  return sim;
}

/** Repeatable "random" numbers for tests. */
function dice(seed: number): (sides: number) => number {
  let n = seed;
  return (sides) => {
    n = (Math.imul(n, 1103515245) + 12345) >>> 0;
    return (n >>> 8) % sides;
  };
}

describe("building", () => {
  it("takes gold and blocks the ground", () => {
    const sim = new Sim();
    sim.step([build(4, 10)]);
    expect(sim.gold[0]).toBe(RULES.startGold - TOWERS.bolt.cost);
    expect(sim.towerAt(5, 11)?.kind).toBe("bolt");
    expect(sim.whyNotHere(5, 11)).toBe("occupied");
    expect(sim.whyNotHere(6, 10)).toBeNull();
  });

  it("refuses the gate, the core and the outside", () => {
    const sim = new Sim();
    for (const [x, y] of [[-1, 5], [19, 5], [2.5, 5], [NaN, 5], [0, 27]] as const) {
      expect(sim.whyNotHere(x, y)).toBe("outside");
    }
    for (const [x, y] of [[0, 1], [0, 25]] as const) expect(sim.whyNotHere(x, y)).toBe("road");
  });

  it("refuses what you can't pay for", () => {
    const sim = new Sim();
    sim.gold[0] = 19;
    expect(sim.whyNotBuild(0, "bolt", 4, 10)).toBe("gold");
    sim.step([build(4, 10)]);
    expect(sim.towers).toHaveLength(0);
  });

  it("never lets a wall close", () => {
    const sim = rich();
    sim.step(Array.from({ length: 9 }, (_, i) => build(i * 2, 10)));
    expect(sim.towers).toHaveLength(9);
    expect(sim.whyNotHere(18, 10)).toBe("sealed");
    sim.step([build(18, 10)]);
    expect(sim.towers).toHaveLength(9);
  });

  it("counts two towers touching at a corner as closed", () => {
    const sim = rich();
    sim.step([...Array.from({ length: 8 }, (_, i) => build(i * 2, 10)), build(16, 12)]);
    expect(sim.towers).toHaveLength(9);
    expect(sim.whyNotHere(18, 10)).toBe("sealed");
  });

  it("won't build on top of an enemy", () => {
    const sim = rich();
    sim.step([{ type: "callWave", player: 0 }]);
    for (let i = 0; i < 100; i++) sim.step();
    const enemy = sim.enemies[0]!;
    const x = Math.floor(enemy.x / CELL);
    const y = Math.floor(enemy.y / CELL);
    expect(sim.whyNotHere(x, y)).toBe("enemy");
  });
});

describe("no way to seal the path or trap anyone", () => {
  it("survives 15 matches of wild building and selling", { timeout: 60_000 }, () => {
    for (let seed = 1; seed <= 15; seed++) {
      const roll = dice(seed);
      const sim = rich();
      sim.lives = 100_000;
      sim.step([{ type: "callWave", player: 0 }]);
      for (let i = 0; i < 1500 && !sim.isOver; i++) {
        const commands: Command[] = [build(roll(20), 2 + roll(24))];
        if (roll(4) === 0 && sim.towers.length) commands.push({ type: "sell", player: 0, id: sim.towers[roll(sim.towers.length)]!.id });
        if (roll(100) === 0) commands.push({ type: "callWave", player: 0 });
        sim.step(commands);
        expect(sim.distance[sim.field.gates[0]![0]!]).not.toBe(UNREACHABLE);
        for (const e of sim.enemies) {
          expect(sim.distance[e.to]).not.toBe(UNREACHABLE);
          expect(sim.blocked[e.to]).toBe(0);
        }
      }
    }
  });
});

describe("the route", () => {
  it("never cuts a corner", () => {
    const { match } = play(serpentine(3));
    const { blocked, distance, field } = match.sim;
    const route = traceRoute(field, blocked, distance);
    expect(route.length).toBeGreaterThan(50);
    for (let i = 1; i < route.length; i++) {
      const [ax, ay] = [cellX(field, route[i - 1]!), cellY(field, route[i - 1]!)];
      const [bx, by] = [cellX(field, route[i]!), cellY(field, route[i]!)];
      expect(blocked[cellAt(field, ax, by)]).toBe(0);
      expect(blocked[cellAt(field, bx, ay)]).toBe(0);
    }
  });

  it("sends enemies around a new tower at once", () => {
    const sim = rich();
    const before = sim.routeLength();
    sim.step(Array.from({ length: 9 }, (_, i) => build(i * 2, 10)));
    expect(sim.routeLength()).toBeGreaterThan(before);
  });
});

describe("gold", () => {
  it("gives everything back between waves and half during one", () => {
    const sim = new Sim();
    sim.step([build(0, 20)]);
    const id = sim.towers[0]!.id;
    sim.step([{ type: "upgrade", player: 0, id }]);
    expect(sim.gold[0]).toBe(150);
    expect(sim.refundFor(sim.towers[0]!)).toBe(50);
    sim.step([{ type: "callWave", player: 0 }]);
    expect(sim.refundFor(sim.towers[0]!)).toBe(25);
    sim.step([{ type: "sell", player: 0, id }]);
    expect(sim.gold[0]).toBe(175);
    expect(sim.blocked[footprintOf(sim.field, 0, 20)[0]!]).toBe(0);
  });

  it("can't be made from nothing by building, upgrading and selling", () => {
    const sim = new Sim();
    for (let i = 0; i < 50; i++) {
      sim.step([build(0, 20)]);
      const id = sim.towers[0]!.id;
      sim.step([{ type: "upgrade", player: 0, id }, { type: "sell", player: 0, id }, { type: "sell", player: 0, id }]);
    }
    expect(sim.gold[0]).toBe(RULES.startGold);
  });
});

describe("waves", () => {
  it("waits for you before the first wave", () => {
    const sim = new Sim();
    for (let i = 0; i < 5000; i++) sim.step();
    expect(sim.phase).toBe("ready");
    expect(sim.earlyBonus).toBe(0);
  });

  it("is lost without towers", () => {
    const sim = new Sim();
    sim.step([{ type: "callWave", player: 0 }]);
    for (let i = 0; i < 20_000 && !sim.isOver; i++) sim.step();
    expect(sim.phase).toBe("lost");
    expect(sim.lives).toBe(0);
  });

  it("won't start the next wave while one is still coming through the gate", () => {
    const sim = new Sim();
    sim.step([{ type: "callWave", player: 0 }, { type: "callWave", player: 0 }]);
    expect(sim.wave).toBe(1);
  });
});

describe("multiplayer promises", { timeout: 60_000 }, () => {
  it("replays every scripted match to exactly the same fingerprint", () => {
    for (const map of MAP_IDS) for (const players of [1, 2]) {
      const plan = Object.values(plansFor(map))[4]!;
      const { match } = play(Array.from({ length: players }, plan), { callEarly: true, map });
      const again = replay(match.log, match.sim.tick, match.setup);
      expect(again.fingerprint()).toBe(match.sim.fingerprint());
    }
  });

  it("notices one different command", () => {
    const { match } = play(serpentine(2));
    const again = replay(match.log.slice(0, -1), match.sim.tick);
    expect(again.fingerprint()).not.toBe(match.sim.fingerprint());
  });

  it("ignores nonsense commands", () => {
    const nonsense = [
      { type: "build", player: 0, kind: "toString", x: 4, y: 4 }, { type: "build", player: 9, kind: "bolt", x: 4, y: 4 },
      { type: "build", player: 0, kind: "bolt", x: "4", y: 4 }, { type: "sell", player: 0, id: 77 },
      { type: "upgrade", player: -1, id: 1 }, { type: "dance", player: 0 }, { type: "sell", player: 0.5, id: 1 },
      null, undefined, 7, { type: "build", player: 0, kind: ["bolt"], x: 4, y: 4 },
    ] as unknown as Command[];
    const sim = new Sim();
    const quiet = new Sim();
    sim.step(nonsense);
    quiet.step();
    expect(sim.fingerprint()).toBe(quiet.fingerprint());
  });

  it("keeps the rules free of clocks, chance and the screen", () => {
    const files = import.meta.glob(["./*.ts", "!./*.test.ts"], { query: "?raw", import: "default", eager: true }) as Record<string, string>;
    expect(Object.keys(files).length).toBeGreaterThan(2);
    for (const [name, text] of Object.entries(files)) {
      const found = text.match(/Math\.(random|sin|cos|tan|atan2?|pow|exp|log|hypot)\b|\bDate\b|performance\.|babylon|document\.|window\./i);
      expect(found, `${name} uses ${found?.[0]}`).toBeNull();
    }
  });
});

describe("fixed roads", () => {
  it("lead every gate to the core, with grass beside them", () => {
    for (const map of MAP_IDS) for (const players of [1, 2]) {
      const sim = new Sim({ map, players });
      const { field } = sim;
      expect(field.gates).toHaveLength(players);
      const lengths = field.gates.map((_, i) => sim.routeLength(i));
      expect(new Set(lengths).size, `${map} is fair`).toBe(1);
      if (field.isFixed) {
        expect(lengths[0]).toBeGreaterThan(60);
        for (const cell of traceRoute(field, sim.blocked, sim.distance)) expect(field.ground[cell]).toBe(ROAD);
      }
    }
  });

  it("stay the same whatever you build", () => {
    const sim = rich({ map: "spiral", players: 1 });
    const before = sim.distance.slice();
    for (let y = 0; y < 28; y++) for (let x = 0; x < 20; x++) sim.step([build(x, y)]);
    expect(sim.towers.length).toBeGreaterThan(40);
    expect(sim.distance).toEqual(before);
    for (const t of sim.towers) {
      for (const cell of footprintOf(sim.field, t.x, t.y)) expect(sim.field.ground[cell]).not.toBe(ROAD);
    }
  });
});

describe("two players", () => {
  const duo: MatchSetup = { map: "open", players: 2 };
  const by = (player: number, command: Command): Command => ({ ...command, player });

  it("build in their own lane and in the shared part", () => {
    const sim = rich(duo);
    expect(sim.whyNotHere(4, 6, 0)).toBeNull();
    expect(sim.whyNotHere(4, 6, 1)).toBe("theirLane");
    expect(sim.whyNotHere(30, 6, 1)).toBeNull();
    expect(sim.whyNotHere(20, 6, 0)).toBe("outside");
    const shared = fieldFor("open", 2).lane.lastIndexOf(SHARED) - 42 * 3 - 4;
    expect(sim.whyNotHere(shared % 42, Math.trunc(shared / 42), 0)).toBeNull();
    sim.step([by(0, { type: "away", player: 0, away: true })]);
    expect(sim.whyNotHere(4, 6, 1)).toBeNull();
  });

  it("can't sell or upgrade each other's towers", () => {
    const sim = rich(duo);
    sim.step([build(4, 6)]);
    const { id } = sim.towers[0]!;
    expect(sim.whyNotSell(1, id)).toBe("notYours");
    expect(sim.whyNotUpgrade(1, id)).toBe("notYours");
  });

  it("start a wave when both are ready, or when the one who stays says so", () => {
    const sim = new Sim(duo);
    sim.step([{ type: "callWave", player: 0 }]);
    expect(sim.wave).toBe(0);
    expect(sim.whyNotCall(0)).toBe("voted");
    sim.step([{ type: "callWave", player: 1 }]);
    expect(sim.wave).toBe(1);

    const alone = new Sim(duo);
    alone.step([{ type: "callWave", player: 0 }]);
    alone.step([{ type: "away", player: 1, away: true }]);
    expect(alone.wave).toBe(0);
    alone.step([{ type: "callWave", player: 0 }]);
    expect(alone.wave).toBe(1);

    const nobody = new Sim(duo);
    nobody.step([{ type: "away", player: 0, away: true }, { type: "away", player: 1, away: true }]);
    expect(nobody.wave).toBe(0);
  });

  it("earn the gold of their own lane, and hold it for someone who left", () => {
    const sim = new Sim(duo);
    const gifts = sim.gold.slice();
    sim.step([{ type: "callWave", player: 0 }, { type: "callWave", player: 1 }, build(6, 6), build(12, 6), build(6, 9), build(12, 9)]);
    for (let i = 0; i < 250; i++) sim.step();
    expect(sim.kills).toBeGreaterThan(0);
    expect(sim.gold[0]).toBe(gifts[0]! - 80 + sim.kills * 4);
    expect(sim.gold[1]).toBe(gifts[1]);
    sim.step([{ type: "away", player: 0, away: true }]);
    const before = sim.gold.slice();
    const kills = sim.kills;
    for (let i = 0; i < 200; i++) sim.step();
    expect(sim.kills).toBeGreaterThan(kills);
    expect(sim.gold).toEqual([before[0], before[1]! + (sim.kills - kills) * 4]);
  });

  it("can give gold, but only gold they have", () => {
    const sim = new Sim(duo);
    const give = (amount: number, to = 1): Command => ({ type: "give", player: 0, to, amount });
    sim.step([give(50), give(1000), give(-5), give(0), give(0.5), give(10, 0), give(10, 7)]);
    expect(sim.gold).toEqual([150, 250]);
  });
});

describe("balance", { timeout: 60_000 }, () => {
  it("rewards mazes on the open field", () => {
    for (const [name, plan] of Object.entries(OPEN_PLANS)) {
      if (/^(no maze|beginner)/.test(name)) expect(play(plan()).won, name).toBe(false);
    }
    expect(play(serpentine(6)).won).toBe(true);
    expect(play(serpentine(6, ["cannon", "frost"])).won).toBe(true);
  });

  it("rewards a good mix on the fixed roads, alone and together", () => {
    for (const map of ["switchback", "spiral"] as const) for (const players of [1, 2]) {
      const team = (plan: string) => Array.from({ length: players }, ROAD_PLANS[plan]!);
      expect(play(team("beginner, bolts"), { map }).won, map).toBe(false);
      expect(play(team("good spots, cannons + frost"), { map }).won, map).toBe(true);
    }
  });
});
