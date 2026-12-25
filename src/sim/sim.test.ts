import { describe, expect, it } from "vitest";
import { CELL, FIELD, RULES, TOWERS } from "../config/gameData";
import { PLANS, play, serpentine } from "../bots/bots";
import { replay } from "./match";
import { GATE_CELLS, UNREACHABLE, cellAt, cellX, cellY, traceRoute } from "./paths";
import { Sim, footprintOf, type Command } from "./sim";

const build = (x: number, y: number, kind: "bolt" | "cannon" | "frost" = "bolt"): Command =>
  ({ type: "build", player: 0, kind, x, y });

/** A sim with plenty of gold. */
function rich(): Sim {
  const sim = new Sim();
  sim.gold[0] = 1_000_000;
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
    for (const [x, y] of [[0, 1], [0, FIELD.length - 3], [-1, 5], [FIELD.width - 1, 5], [2.5, 5], [NaN, 5]] as const) {
      expect(sim.whyNotHere(x, y)).toBe("outside");
    }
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
        expect(sim.distance[GATE_CELLS[0]!]).not.toBe(UNREACHABLE);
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
    const { blocked, distance } = match.sim;
    const route = traceRoute(blocked, distance);
    expect(route.length).toBeGreaterThan(50);
    for (let i = 1; i < route.length; i++) {
      const [ax, ay, bx, by] = [cellX(route[i - 1]!), cellY(route[i - 1]!), cellX(route[i]!), cellY(route[i]!)];
      expect(blocked[cellAt(ax, by)]).toBe(0);
      expect(blocked[cellAt(bx, ay)]).toBe(0);
    }
  });

  it("sends enemies around a new tower at once", () => {
    const sim = rich();
    const before = sim.routeLength;
    sim.step(Array.from({ length: 9 }, (_, i) => build(i * 2, 10)));
    expect(sim.routeLength).toBeGreaterThan(before);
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
    expect(sim.blocked[footprintOf(0, 20)[0]!]).toBe(0);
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
    for (const plan of [PLANS["loose maze, mixed"]!, PLANS["6 walls, cannon + frost"]!]) {
      const { match } = play(plan(), { callEarly: true });
      const again = replay(match.log, match.sim.tick);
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

describe("balance", { timeout: 60_000 }, () => {
  it("rewards mazes: no plan without one wins, and long mazes do", () => {
    for (const [name, plan] of Object.entries(PLANS)) {
      if (/^(no maze|beginner)/.test(name)) expect(play(plan()).won, name).toBe(false);
    }
    expect(play(serpentine(6)).won).toBe(true);
    expect(play(serpentine(6, ["cannon", "frost"])).won).toBe(true);
  });
});
