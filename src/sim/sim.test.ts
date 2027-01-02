import { describe, expect, it } from "vitest";
import { BOSS_SLOW_MOST, BURN_BEAT, CELL, ENEMIES, FIRM_TICKS, GEAR, LESSON, SABOTAGE, REACT, RELICS, RELIC_IDS, RELIC, RULES, HERO, HEROES, HERO_IDS, TOWERS, WAVES, costOf, hasBoss, hasFlyers, statsOf, type EnemyKind, type HeroId, type PathId, type ReactionId, type RelicId, type TowerStats, type WeatherId } from "../config/gameData";
import { MAP_IDS, ROAD, SHARED, fieldFor, type MapId } from "../config/maps";
import { MIX, OPEN_PLANS, ROAD_PLANS, beginner, onlyWarden, plansFor, play, roaming, serpentine, thoughtful, withWarden, type Plan } from "../bots/bots";
import { Match, replay } from "./match";
import { UNREACHABLE, cellAt, cellX, cellY, traceRoute } from "./paths";
import { Sim, footprintOf, type Command, type Enemy, type Hero, type MatchSetup } from "./sim";

const build = (x: number, y: number, kind: "bolt" | "cannon" | "mage" = "bolt"): Command =>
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
    expect(sim.gold[0]).toBe(RULES.startGold - costOf("bolt"));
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
          if (ENEMIES[e.kind].flies) continue;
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
  it("a tower loses worth with every level, and half of the rest during a wave", () => {
    const sim = rich();
    sim.step([build(0, 20)]);
    const tower = sim.towers[0]!;
    for (const [i, percent] of RULES.resale.entries()) {
      expect(tower.level).toBe(i + 1);
      expect(sim.refundFor(tower)).toBe(Math.trunc((tower.spent * percent) / 100));
      if (i < 3) sim.step([{ type: "upgrade", player: 0, id: tower.id, ...(i === 2 && { path: "volley" as const }) }]);
    }
    expect(RULES.resale[0]).toBe(100);
    expect([...RULES.resale].sort((p, q) => q - p)).toEqual(RULES.resale);
    sim.step([{ type: "callWave", player: 0 }]);
    const half = sim.refundFor(tower);
    expect(half).toBe(Math.trunc((tower.spent * Math.trunc(RULES.resale[3]! / 2)) / 100));
    const had = sim.gold[0]!;
    sim.step([{ type: "sell", player: 0, id: tower.id }]);
    expect(sim.gold[0]! - had).toBe(half);
    expect(sim.blocked[footprintOf(sim.field, 0, 20)[0]!]).toBe(0);
  });

  it("can't be made from nothing by building, upgrading and selling", () => {
    const sim = new Sim();
    for (let i = 0; i < 50; i++) {
      sim.step([build(0, 20)]);
      const id = sim.towers[0]!.id;
      sim.step([{ type: "sell", player: 0, id }, { type: "sell", player: 0, id }]);
    }
    expect(sim.gold[0]).toBe(RULES.startGold); // level 1 is free to try
    sim.step([build(0, 20)]);
    const { id } = sim.towers[0]!;
    sim.step([{ type: "upgrade", player: 0, id }, { type: "sell", player: 0, id }]);
    expect(sim.gold[0]).toBeLessThan(RULES.startGold);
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

describe("choices and spells", { timeout: 30_000 }, () => {
  const up = (id: number, path?: string): Command => ({ type: "upgrade", player: 0, id, ...(path && { path }) }) as Command;
  /** A level 4 Bolt beside the road, and enemies put exactly where we want them. */
  function scene(path: PathId, spots: [number, number][], health = 1000, level = 4): Sim {
    const kind = path === "pierce" || path === "volley" ? "bolt" : "mage";
    const sim = rich({ map: "switchback", players: 1 });
    let at: [number, number] | null = null;
    for (let y = 8; y < 18 && !at; y++) for (let x = 6; x < 12 && !at; x++) if (!sim.whyNotHere(x, y)) at = [x, y];
    sim.step([build(...at!, kind)]);
    const { id } = sim.towers[0]!;
    // Where there is nothing to choose, the path is ignored.
    for (let i = 1; i < level; i++) sim.step([sim.whyNotUpgrade(0, id) === "choose" ? up(id, path) : up(id)]);
    sim.towers[0]!.wait = 10_000; // not yet
    sim.step([{ type: "callWave", player: 0 }]);
    for (let i = 0; i < 200 && sim.enemies.length < spots.length; i++) sim.step();
    sim.towers[0]!.wait = 0;
    sim.shots = [];
    sim.enemies.length = spots.length;
    sim.enemies.forEach((enemy, i) => {
      const [x, y] = [(at![0] + 1) * CELL + spots[i]![0], (at![1] + 1) * CELL + spots[i]![1]];
      Object.assign(enemy, { x, y, lastX: x, lastY: y, health, maxHealth: health, incoming: 0 });
    });
    return sim;
  }
  /** Fires once and lands everything, with the enemies held in place. */
  function salvo(sim: Sim): number[] {
    const frozen = sim.enemies.map((e) => ({ e, x: e.x, y: e.y, health: e.health }));
    const inside = sim as unknown as { fireTowers(): void; landShots(): void };
    inside.fireTowers();
    for (let i = 0; i < 20; i++) inside.landShots();
    return frozen.map(({ e, health }) => health - e.health);
  }

  it("asks for a choice, once, and only for the Bolt", () => {
    const sim = rich();
    sim.step([build(0, 20), build(4, 20, "cannon")]);
    const [bolt, cannon] = sim.towers as [typeof sim.towers[0] & object, typeof sim.towers[0] & object];
    sim.step([up(bolt.id), up(bolt.id), up(cannon.id), up(cannon.id)]);
    expect(sim.whyNotUpgrade(0, bolt.id)).toBe("choose");
    expect(sim.whyNotUpgrade(0, cannon.id)).toBe("maxLevel");
    sim.step([up(bolt.id), up(bolt.id, "toString"), up(cannon.id, "volley")]);
    expect([bolt.level, bolt.path, cannon.level, cannon.path]).toEqual([3, null, 3, null]);
    const before = sim.gold[0]!;
    sim.step([up(bolt.id, "volley"), up(bolt.id, "pierce")]);
    expect([bolt.level, bolt.path]).toEqual([4, "volley"]);
    expect(before - sim.gold[0]!).toBe(TOWERS.bolt.paths[1]!.levels[0]!.cost);
    expect(sim.refundFor(bolt)).toBe(Math.trunc((bolt.spent * RULES.resale[3]!) / 100));
  });

  it("sends piercing arrows through everyone in line, near and far, and nobody else", () => {
    const { damage } = TOWERS.bolt.paths[0]!.levels[0]!;
    // In line before and behind, beside the line, behind the tower, out of range.
    const sim = scene("pierce", [[3000, 0], [1500, 200], [5500, -300], [3000, 1200], [-2000, 0], [6500, 0]]);
    const target = sim.enemies[0]!;
    for (const e of sim.enemies) if (e !== target) e.incoming = 1000; // so it aims at the first
    expect(salvo(sim)).toEqual([damage, damage, damage, 0, 0, 0]);
  });

  it("spreads a volley, two arrows at most for one enemy", () => {
    const { damage } = TOWERS.bolt.paths[1]!.levels[0]!;
    expect(salvo(scene("volley", [[2000, 0]]))).toEqual([damage * 2]);
    const many = salvo(scene("volley", [[2000, 0], [1500, 900], [-2000, 0], [0, 2000], [0, -2000], [1000, 2000], [900, 900]]));
    expect(many.filter((d) => d === damage)).toHaveLength(5);
    expect(many.filter((d) => d === 0)).toHaveLength(2);
    const two = salvo(scene("volley", [[2000, 0], [-2000, 0]]));
    expect(two).toEqual([damage * 2, damage * 2]);
  });

  const inside = (sim: Sim) => sim as unknown as { fireTowers(): void; landShots(): void; sufferSpells(): void };
  /** Lets only the spells work, with everyone standing still. */
  function suffer(sim: Sim, ticks: number): void {
    for (let i = 0; i < ticks; i++) {
      inside(sim).sufferSpells();
      sim.tick += 1;
    }
  }

  it("fire burns on, spreads once from level 3, and stops", () => {
    for (const level of [2, 3]) {
      const stats = statsOf("mage", level, "fire");
      const sim = scene("fire", [[2000, 0], [2900, 0], [3800, 0]], 1000, level);
      for (const e of sim.enemies.slice(1)) e.incoming = 1000;
      const [first, near, far] = sim.enemies as [Enemy, Enemy, Enemy];
      expect(salvo(sim)).toEqual([stats.damage, 0, 0]);
      sim.tick = 1;
      suffer(sim, 400);
      expect(1000 - first.health).toBe(stats.damage + (stats.burn * stats.burnTicks) / BURN_BEAT);
      expect(near.health < 1000).toBe(level === 3);
      expect(far.health).toBe(1000); // not on and on
      expect(sim.enemies.every((e) => e.burnTicks === 0 && e.burn === 0)).toBe(true);
    }
  });

  it("a second click on a choice buys nothing", () => {
    for (const second of ["storm", "fire"]) {
      const sim = scene("fire", [[2000, 0]], 1000, 1);
      const { id } = sim.towers[0]!;
      const gold = sim.gold[0]!;
      sim.step([up(id, "storm"), up(id, second)]);
      expect(sim.towers[0]).toMatchObject({ level: 2, path: "storm" });
      expect(gold - sim.gold[0]!).toBe(statsOf("mage", 2, "storm").cost);
      sim.step([up(id)]);
      expect(sim.towers[0]!.level).toBe(3);
    }
  });

  it("a hotter fire doesn't inherit the time of a cooler one", () => {
    const stats = statsOf("mage", 2, "fire");
    const sim = scene("fire", [[2000, 0]], 1000, 2);
    const [e] = sim.enemies as [Enemy];
    Object.assign(e, { burn: 1, burnTicks: 500 });
    salvo(sim);
    expect([e.burn, e.burnTicks]).toEqual([stats.burn, stats.burnTicks]);
  });

  it("ice slows more with every hit, freezes on the third, and not again at once", () => {
    const stats = statsOf("mage", 3, "ice");
    const sim = scene("ice", [[2000, 0]], 1000, 3);
    const [e] = sim.enemies as [Enemy];
    const slows: number[] = [];
    for (let i = 0; i < 3; i++) {
      sim.towers[0]!.wait = 0;
      salvo(sim);
      slows.push(e.slow);
    }
    expect(slows).toEqual([stats.slow, stats.slow * 2, stats.slowMax]);
    expect(e.frozen).toBe(stats.freezeTicks);
    sim.towers[0]!.wait = 10_000;
    sim.step();
    const at = [e.x, e.y];
    for (let i = 0; i < stats.freezeTicks - 2; i++) sim.step();
    expect([e.x, e.y]).toEqual(at);
    suffer(sim, 1);
    expect([e.frozen, e.firm]).toEqual([0, FIRM_TICKS]);
    for (let i = 0; i < 3; i++) {
      sim.towers[0]!.wait = 0;
      salvo(sim);
    }
    expect(e.frozen).toBe(0);
  });

  it("frozen enemies burst when they thaw or die, and set off others", () => {
    const { shatter } = statsOf("mage", 4, "ice");
    const freeze = (e: Enemy) => Object.assign(e, { frozen: 5, shatter });
    const thaw = scene("ice", [[2000, 0], [3000, 0], [5000, 0]]);
    freeze(thaw.enemies[0]!);
    const everyone = [...thaw.enemies];
    suffer(thaw, 6);
    expect(everyone.map((e) => 1000 - e.health)).toEqual([0, shatter, 0]);
    // A chain: the first one's death kills the second, which was frozen too and reaches the third.
    const chain = scene("ice", [[2000, 0], [3000, 0], [4000, 0]], shatter);
    const three = [...chain.enemies];
    freeze(three[0]!);
    freeze(three[1]!);
    three[2]!.health = shatter + 1;
    three[0]!.burn = shatter;
    three[0]!.burnTicks = 3;
    chain.tick = 0;
    suffer(chain, 1);
    expect(chain.enemies).toEqual([three[2]]);
    expect(three[2]!.health).toBe(1);
  });

  it("lightning jumps from one to the next, a little weaker each time, and farther in the river", () => {
    const { damage, jumps, riverJumps } = statsOf("mage", 3, "storm");
    const row = Array.from({ length: 7 }, (_, i): [number, number] => [1000 + i * 1000, 0]);
    const sim = scene("storm", row, 1000, 3);
    for (const e of sim.enemies.slice(1)) e.incoming = 1000;
    const hurt = salvo(sim);
    expect(hurt.filter((d) => d > 0)).toHaveLength(1 + jumps + riverJumps); // Switchback is a river
    expect(hurt[0]).toBe(damage);
    for (let i = 1; i <= jumps + riverJumps; i++) expect(hurt[i]).toBe(Math.trunc((hurt[i - 1]! * 85) / 100));
  });

  describe("reactions", () => {
    const reactions = (sim: Sim) => sim.events.filter((e) => e.type === "reaction").map((e) => e.id as ReactionId);
    /** One shot straight into the first enemy. */
    function hit(sim: Sim, kind: "bolt" | "cannon", from = 4000): number[] {
      const before = sim.enemies.map((e) => ({ e, health: e.health }));
      const { id, x, y } = sim.enemies[0]!;
      sim.events = [];
      (sim as unknown as { land(shot: object): void }).land({ id: 9999, kind, level: 1, path: null, isGreat: false, hero: null, owner: 0, target: id, fromX: x - from, fromY: y, toX: x, toY: y });
      return before.map(({ e, health }) => health - e.health);
    }

    it("Icebreaker: a blast hurts frozen enemies twice as much", () => {
      const sim = scene("ice", [[2000, 0], [2500, 0]]);
      sim.enemies[0]!.frozen = 5;
      const { damage } = statsOf("cannon", 1, null);
      expect(hit(sim, "cannon")).toEqual([damage * 2, damage]);
      expect(reactions(sim)).toEqual(["icebreaker"]);
      sim.enemies[0]!.frozen = 0;
      expect(hit(sim, "cannon")).toEqual([damage, damage]);
      expect(reactions(sim)).toEqual([]);
    });

    it("Wildfire: a blast on a burning enemy sets everyone it hits alight", () => {
      const sim = scene("fire", [[2000, 0], [2900, 0], [5000, 0]]);
      hit(sim, "cannon");
      expect(sim.enemies.map((e) => e.burnTicks)).toEqual([0, 0, 0]);
      Object.assign(sim.enemies[0]!, { burn: 12, burnTicks: 17, spread: 1100 });
      hit(sim, "cannon");
      expect(sim.enemies.map((e) => [e.burn, e.burnTicks, e.spread])).toEqual([[12, 17, 1100], [12, 17, 0], [0, 0, 0]]);
      expect(reactions(sim)).toEqual(["wildfire"]);
      hit(sim, "cannon"); // everyone burns already
      expect(reactions(sim)).toEqual([]);
      // Fire that is almost out isn't worth passing on.
      Object.assign(sim.enemies[0]!, { burn: 18, burnTicks: 1 });
      Object.assign(sim.enemies[1]!, { burn: 0, burnTicks: 0 });
      hit(sim, "cannon");
      expect(reactions(sim)).toEqual([]);
    });

    it("Flaming arrows: only those that fly over burning ground", () => {
      const sim = scene("fire", [[6000, 0]]);
      const { x, y } = sim.enemies[0]!;
      for (const [fx, fy, isLit] of [[x - 2000, y + 900, true], [x - 2000, y + 1100, false], [x - 5500, y, false], [x + 1500, y, false]] as const) {
        Object.assign(sim.enemies[0]!, { burn: 0, burnTicks: 0 });
        sim.fires = [{ id: 1, x: fx, y: fy, reach: 1000, burn: 18, ticksLeft: 20 }];
        hit(sim, "bolt");
        expect(reactions(sim), `${fx - x} ${fy - y}`).toEqual(isLit ? ["flaming"] : []);
        expect(sim.enemies[0]!.burn).toBe(isLit ? 18 : 0);
      }
    });

    it("Flaming arrows: past a burning enemy too, for no longer than it burns itself", () => {
      const sim = scene("fire", [[6000, 0], [4000, 900], [4000, 2000]]);
      Object.assign(sim.enemies[2]!, { burn: 12, burnTicks: 19 });
      hit(sim, "bolt");
      expect(sim.enemies[0]!.burnTicks).toBe(0);
      Object.assign(sim.enemies[1]!, { burn: 6, burnTicks: 19 });
      hit(sim, "bolt");
      expect([sim.enemies[0]!.burn, sim.enemies[0]!.burnTicks]).toEqual([6, 19]);
      hit(sim, "bolt"); // it burns already, and no one is close
      expect(reactions(sim)).toEqual([]);
      const { x, y } = sim.enemies[0]!;
      Object.assign(sim.enemies[2]!, { x: x + 1400, y, burn: 0, burnTicks: 0 });
      hit(sim, "bolt"); // now someone is
      expect(reactions(sim)).toEqual(["flaming"]);
      expect([sim.enemies[2]!.burn, sim.enemies[2]!.burnTicks]).toEqual([6, 19]);
    });

    it("Flaming arrows: the Huntress' rain carries fire to one more per beat", () => {
      const sim = scene("fire", [[2000, 0], [2400, 0], [2800, 0], [9000, 0]]);
      const { x, y } = sim.enemies[0]!;
      const beat = () => {
        sim.rains = [{ x, y, reach: 2000, damage: 1, ticksLeft: HERO.rainBeat, player: 0 }] as Sim["rains"];
        sim.events = [];
        suffer(sim, HERO.rainBeat);
        return [reactions(sim).length, sim.enemies.filter((e) => e.burnTicks > 0).length];
      };
      expect(beat()).toEqual([0, 0]);
      Object.assign(sim.enemies[0]!, { burn: 6, burnTicks: 60 });
      expect(beat()).toEqual([1, 2]);
      expect(beat()).toEqual([1, 3]);
      expect(beat()).toEqual([0, 3]);
    });

    it("Cold current: lightning jumps farther, and more often, between chilled enemies", () => {
      const { jumps, riverJumps } = statsOf("mage", 2, "storm");
      const go = (gap: number, isCold: (i: number) => boolean) => {
        const sim = scene("storm", Array.from({ length: 8 }, (_, i): [number, number] => [1000 + i * gap, 0]), 1000, 2);
        sim.enemies.forEach((e, i) => Object.assign(e, { incoming: i ? 1000 : 0, slowTicks: isCold(i) ? 99 : 0 }));
        return [salvo(sim).filter((d) => d > 0).length, sim.reactions.current];
      };
      expect(riverJumps).toBe(0);
      expect(go(1000, () => false)).toEqual([1 + jumps, 0]);
      expect(go(1000, () => true)).toEqual([1 + jumps + REACT.currentJumps, 1]);
      expect(go(3000, () => false)).toEqual([1, 0]);
      expect(go(3000, (i) => i < 2)).toEqual([2, 1]); // only as far as the cold goes
      expect(go(3000, () => true)).toEqual([1 + jumps + REACT.currentJumps, 1]);
    });

    it("works between the towers of two friends in the middle they share", () => {
      const pairs: [ReactionId, PathId | null, PathId | null, "mage", "mage" | "cannon" | "bolt"][] = [
        ["icebreaker", "ice", null, "mage", "cannon"], ["wildfire", "fire", null, "mage", "cannon"],
        ["current", "ice", "storm", "mage", "mage"], ["flaming", "fire", null, "mage", "bolt"],
      ];
      for (const map of ["switchback", "spiral"] as const) for (const [id, mine, theirs, a, b] of pairs) {
        const match = new Match({ map, players: 2 });
        const { sim } = match;
        sim.gold.fill(1_000_000);
        sim.lives = 1_000_000;
        // Spots that both may build on, the ones that see most of the first player's road.
        const way = sim.routeSpots(0);
        const sees = (x: number, y: number) => way.filter((s) => (s.x - (x + 1) * CELL) ** 2 + (s.y - (y + 1) * CELL) ** 2 <= (4 * CELL) ** 2).length;
        const spots = Array.from(sim.field.lane, (_, i) => [cellX(sim.field, i), cellY(sim.field, i)] as const)
          .filter(([x, y]) => !sim.whyNotBuild(0, "mage", x, y) && !sim.whyNotBuild(1, "mage", x, y))
          .sort((p, q) => sees(...q) - sees(...p));
        for (let i = 0; i < 6; i++) {
          const player = i % 2;
          const [x, y] = spots.find(([sx, sy]) => !sim.whyNotBuild(player, "mage", sx, sy))!;
          match.send({ type: "build", player, kind: player ? b : a, x, y });
          match.step();
          const tower = sim.towers.at(-1)!;
          const path = player ? theirs : mine;
          for (let level = 2; level <= 3; level++) {
            match.send({ type: "upgrade", player, id: tower.id, ...(level === 2 && path ? { path } : {}) });
            match.step();
          }
        }
        for (let i = 0; i < 20 * 400 && sim.reactions[id] === 0; i++) {
          if (!sim.whyNotCall(0)) match.send({ type: "callWave", player: 0 });
          if (!sim.whyNotCall(1)) match.send({ type: "callWave", player: 1 });
          match.step();
        }
        expect(sim.reactions[id], `${map} ${id}`).toBeGreaterThan(0);
      }
    });
  });

  it("replays to the same fingerprint with every reaction in it", () => {
    for (const [mix, ids] of [[["ice", "storm"], ["current"]], [["fire", "bolt"], ["flaming"]], [["cannon", "cannon", "fire"], ["wildfire"]]] as const) {
      const { match } = play(thoughtful([...mix], false), { map: "switchback" });
      for (const id of ids) expect(match.sim.reactions[id], id).toBeGreaterThan(0);
      expect(replay(match.log, match.sim.tick, match.setup).fingerprint()).toBe(match.sim.fingerprint());
    }
  });

  it("casts the great spell every fifth time", () => {
    for (const path of ["fire", "storm"] as const) {
      const stats = statsOf("mage", 4, path);
      const sim = scene(path, [[2000, 0]], 100_000);
      const [e] = sim.enemies as [Enemy];
      const hits: number[] = [];
      for (let i = 0; i < 10; i++) {
        const before = e.health;
        sim.towers[0]!.wait = 0;
        salvo(sim);
        hits.push(before - e.health);
        e.burn = e.burnTicks = 0;
      }
      const cycle = [stats.damage, stats.damage, stats.damage, stats.damage, stats.greatDamage];
      expect(hits, path).toEqual([...cycle, ...cycle]);
      expect(e.incoming).toBe(0);
      expect(sim.fires.length > 0).toBe(path === "fire");
      expect(e.stunned > 0).toBe(path === "storm");
    }
  });

  it("replays with every element to the same fingerprint", () => {
    for (const element of ["fire", "ice", "storm"] as const) {
      const { match } = play(beginner(["bolt", "bolt", element], 6), { map: "spiral" });
      expect(match.sim.towers.some((t) => t.path === element && t.level === 4), element).toBe(true);
      expect(replay(match.log, match.sim.tick, match.setup).fingerprint()).toBe(match.sim.fingerprint());
    }
  });

  it("replays to the same fingerprint, with both choices", () => {
    for (const choice of ["pierce", "volley"] as const) {
      const { match } = play(beginner(["bolt"], 6, choice), { map: "spiral" });
      expect(match.sim.towers.some((t) => t.path === choice), choice).toBe(true);
      expect(replay(match.log, match.sim.tick, match.setup).fingerprint()).toBe(match.sim.fingerprint());
    }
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

  it("enemies walk down the middle, as far from one bank as from the other", () => {
    for (const map of ["switchback", "spiral"] as const) for (const players of [1, 2]) {
      const sim = new Sim({ map, players });
      const { field } = sim;
      for (const hero of sim.heroes) hero.down = 1e6;
      sim.step(Array.from({ length: players }, (_, player): Command => ({ type: "callWave", player })));
      const isRoad = (x: number, y: number) => field.ground[cellAt(field, Math.trunc(x / CELL), Math.trunc(y / CELL))] === ROAD;
      let straight = 0;
      let ticks = 0;
      while (sim.lives === sim.startLives) {
        sim.step();
        ticks += 1;
        for (const e of sim.enemies) {
          expect(isRoad(e.x, e.y)).toBe(true);
          // Between bends the road is exactly two cells wide, so both banks are one cell away.
          const { points } = sim.wayOf(e)!;
          const [a, b] = [points[e.leg]!, points[e.leg + 1]!];
          if (Math.abs(b.x - a.x) + Math.abs(b.y - a.y) < 1.5 * CELL) continue;
          const [sx, sy] = a.x === b.x ? [CELL - 1, 0] : [0, CELL - 1];
          expect(isRoad(e.x + sx, e.y + sy) && isRoad(e.x - sx, e.y - sy)).toBe(true);
          straight += 1;
        }
        // Those in the lanes of two players stay level with each other.
        const [left, right] = sim.enemies;
        if (players === 2 && left && right && left.lane !== right.lane) expect([left.x + right.x, left.y]).toEqual([field.width * CELL, right.y]);
      }
      expect(straight).toBeGreaterThan(ticks / 2);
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

  it("closes the gate of someone who left from the next wave, and opens it when they are back", () => {
    const sim = new Sim(duo);
    sim.lives = 1e6;
    const start = () => sim.step([{ type: "callWave", player: 0 }, { type: "callWave", player: 1 }]);
    const finish = () => {
      const lanes = new Set<number>();
      for (let i = 0; i < 4000 && sim.phase === "wave"; i++) {
        sim.step();
        sim.enemies.forEach((e) => lanes.add(e.lane));
      }
      expect(sim.phase).toBe("break");
      return [...lanes].sort();
    };
    start();
    sim.step([{ type: "away", player: 1, away: true }]);
    expect(finish()).toEqual([0, 1]); // the wave that had begun goes on
    sim.step([{ type: "callWave", player: 0 }]);
    expect(sim.enemiesLeft).toBe(WAVES[1]!.reduce((sum, g) => sum + g.count, 0));
    sim.step([{ type: "away", player: 1, away: false }]);
    expect(finish()).toEqual([0]); // back too late for this one
    start();
    expect(finish()).toEqual([0, 1]);
  });

  it("choose Easy each for their own gate", () => {
    const sim = new Sim({ ...duo, easy: [false, true] });
    const both = new Sim(duo);
    for (const s of [sim, both]) s.step([{ type: "callWave", player: 0 }, { type: "callWave", player: 1 }]);
    const health = (s: Sim, lane: number) => s.enemies.find((e) => e.lane === lane)!.maxHealth;
    expect(health(sim, 0)).toBe(health(both, 0));
    expect(Math.abs(health(sim, 1) - (health(both, 1) * RULES.easyHealth) / 100)).toBeLessThan(1); // both are rounded
  });

  it("can give gold, but only gold they have", () => {
    const sim = new Sim(duo);
    const give = (amount: number, to = 1): Command => ({ type: "give", player: 0, to, amount });
    sim.step([give(50), give(1000), give(-5), give(0), give(0.5), give(10, 0), give(10, 7)]);
    expect(sim.gold).toEqual([150, 250]);
  });
});

describe("walls and flyers", { timeout: 30_000 }, () => {
  it("a wall costs little, blocks the way, and becomes a tower in place", () => {
    const sim = new Sim();
    sim.step([{ type: "build", player: 0, kind: "wall", x: 4, y: 10 }]);
    expect(sim.gold[0]).toBe(RULES.startGold - costOf("wall"));
    const { id } = sim.towers[0]!;
    expect(sim.whyNotBuild(0, "wall", 4, 10)).toBe("occupied");
    expect(sim.whyNotBuild(0, "bolt", 5, 10)).toBe("occupied"); // only exactly in its place
    sim.step([build(4, 10, "cannon")]);
    expect(sim.towers).toHaveLength(1);
    expect(sim.towers[0]).toMatchObject({ id, kind: "cannon", level: 1, spent: costOf("cannon") });
    expect(sim.gold[0]).toBe(RULES.startGold - costOf("cannon"));
    sim.step([{ type: "sell", player: 0, id }]);
    expect(sim.gold[0]).toBe(RULES.startGold);
    expect(sim.whyNotHere(4, 10)).toBeNull();
  });

  it("belong to the one who built them, and don't exist on the rivers", () => {
    const duo = rich({ map: "open", players: 2 });
    const y = duo.field.length - 6;
    duo.step([{ type: "build", player: 0, kind: "wall", x: 20, y }]);
    expect(duo.towers).toHaveLength(1);
    expect(duo.whyNotBuild(1, "bolt", 20, y)).toBe("occupied");
    expect(rich({ map: "switchback", players: 1 }).whyNotBuild(0, "wall", 6, 7)).toBe("noWalls");
  });

  /** One flyer, a wave of its own. */
  function flight(map: MapId, players = 1): Sim {
    const sim = rich({ map, players });
    sim.step(Array.from({ length: players }, (_, player) => ({ type: "callWave", player }) as Command));
    while (sim.enemies.length < players) sim.step();
    sim.enemies.length = 1;
    Object.assign(sim.enemies[0]!, { kind: "flyer", health: 1e6, maxHealth: 1e6 });
    return sim;
  }

  it("flyers reach the core on every map, whatever the maze", () => {
    for (const map of MAP_IDS) for (const players of [1, 2]) {
      const sim = flight(map, players);
      for (const hero of sim.heroes) hero.down = 1e6;
      const start = sim.tick;
      let isThrough = false;
      for (let i = 0; i < 1500 && !isThrough; i++) {
        sim.step();
        isThrough = sim.events.some((e) => e.type === "leak");
      }
      expect(isThrough, `${map} ${players}`).toBe(true);
      expect(sim.tick - start, `${map} ${players}`).toBeLessThan(700);
    }
  });

  it("sweep out over Switchback and back, and never leave the field", () => {
    const sim = flight("switchback");
    for (const hero of sim.heroes) hero.down = 1e6;
    const flyer = sim.enemies[0]!;
    const { points, left } = sim.wayOf(flyer)!;
    expect(points.at(-1)!.y).toBeGreaterThan(27 * CELL);
    expect(left[0]!).toBeGreaterThan(38 * CELL); // straight there it's 27
    let farthest = 0;
    let before = { x: flyer.x, y: flyer.y };
    while (sim.enemy(flyer.id)) {
      sim.step();
      expect(flyer.x >= 0 && flyer.x < 20 * CELL && flyer.y >= 0 && flyer.y < 28 * CELL).toBe(true);
      expect(Math.abs(flyer.x - before.x) + Math.abs(flyer.y - before.y)).toBeLessThan(CELL);
      before = { x: flyer.x, y: flyer.y };
      farthest = Math.max(farthest, flyer.x);
    }
    expect(farthest).toBeGreaterThan(16 * CELL);
    expect(sim.lives).toBe(sim.startLives - 1);
  });

  it("Cannons ignore flyers, Bolts and Mages don't", () => {
    for (const [kind, hits] of [["cannon", false], ["bolt", true], ["mage", true]] as const) {
      const sim = flight("open");
      sim.step([build(6, 6, kind)]);
      for (let i = 0; i < 200; i++) sim.step();
      expect(sim.enemies.some((e) => e.kind === "flyer" && e.health < 1e6), kind).toBe(hits);
    }
  });

  it("nobody has to wait for a flyer to build", () => {
    const sim = flight("open");
    while (sim.enemies[0]!.y < 9 * CELL) sim.step();
    const at = { x: Math.floor(sim.enemies[0]!.x / CELL), y: Math.floor(sim.enemies[0]!.y / CELL) };
    expect(sim.whyNotHere(at.x, at.y)).toBeNull();
  });
});

describe("the Warden", { timeout: 30_000 }, () => {
  const inside = (sim: Sim) => sim as unknown as { enchant(e: Enemy, stats: TowerStats, isGreat: boolean): void };
  /** One enemy of a kind, right in front of the Warden, and no towers. */
  function duel(kind: EnemyKind, health = 100_000, level = 1, count = 1): Sim {
    const sim = rich({ map: "switchback", players: 1 });
    for (let i = 1; i < level; i++) Object.assign(sim.heroes[0]!, { level: i + 1, health: HEROES.warden.levels[i]!.health });
    sim.step([{ type: "callWave", player: 0 }]);
    for (let i = 0; i < 300 && sim.enemies.length < count; i++) sim.step();
    sim.enemies.length = count;
    const { points } = sim.field.walks[0]!;
    const leg = points.length - 2;
    for (const e of sim.enemies) Object.assign(e, { kind, health, maxHealth: health, leg, walked: sim.heroes[0]!.post.y - points[leg]!.y });
    return sim;
  }

  it("stands on the road in front of every core", () => {
    for (const map of MAP_IDS) for (const players of [1, 2]) {
      const { field, heroes } = new Sim({ map, players });
      expect(heroes).toHaveLength(players);
      for (const { x, y, post } of heroes) {
        expect([x, y]).toEqual([post.x, post.y]);
        expect(field.ground[cellAt(field, Math.floor(x / CELL), Math.floor(y / CELL))], `${map} ${players}`).toBe(ROAD);
      }
    }
  });

  it("stops one enemy and kills it, so it costs no lives", () => {
    const sim = duel("walker", 100);
    const lives = sim.lives;
    for (let i = 0; i < 200; i++) sim.step();
    expect([sim.kills, sim.lives]).toEqual([1, lives]);
  });

  it("only stops as many as his level allows", () => {
    for (const [level, count] of [[1, 3], [2, 3], [4, 3]] as const) {
      const sim = duel("walker", 100_000, level, count);
      sim.step();
      expect(sim.enemies.filter((e) => e.held > 0).length).toBe(Math.min(count, HEROES.warden.levels[level - 1]!.holds));
    }
  });

  it("falls, stays down, and stands up again whole", () => {
    const sim = duel("boss");
    sim.lives = 1000;
    let fell = 0;
    for (let i = 0; i < 2000 && !fell; i++) {
      sim.step();
      if (sim.events.some((e) => e.type === "fall")) fell = sim.tick;
    }
    expect(fell).toBeGreaterThan(0);
    for (let i = 0; i < HERO.downTicks - 1; i++) sim.step();
    expect(sim.heroes[0]!.down).toBe(1);
    sim.step();
    expect(sim.heroes[0]!).toMatchObject({ down: 0, health: HEROES.warden.levels[0]!.health, x: sim.heroes[0]!.post.x, y: sim.heroes[0]!.post.y });
  });

  it("is trained by their own player, for the listed price, five levels at most", () => {
    const sim = new Sim({ map: "switchback", players: 2 });
    sim.gold = [1000, 1000];
    sim.wave = 9;
    // A double click pays once.
    for (let level = 2; level < 8; level++) sim.step([{ type: "train", player: 1, level }, { type: "train", player: 1, level }]);
    expect(sim.heroes.map((hero) => hero.level)).toEqual([1, 5]);
    expect(sim.heroes[1]!.health).toBe(HEROES.warden.levels[4]!.health);
    expect(sim.gold).toEqual([1000, 1000 - HEROES.warden.levels.reduce((sum, l) => sum + l.cost, 0)]);
  });

  const cellOf = (sim: Sim, player = 0) => [Math.floor(sim.heroes[player]!.x / CELL), Math.floor(sim.heroes[player]!.y / CELL)] as const;
  const move = (x: number, y: number, player = 0): Command => ({ type: "move", player, x, y });

  it("goes where he is sent, around towers and never through them", () => {
    const sim = rich({ map: "open", players: 1 });
    // One wall with a gap on the right, one with a gap on the left.
    sim.step([...Array.from({ length: 9 }, (_, i) => build(i * 2, 10)), ...Array.from({ length: 9 }, (_, i) => build(2 + i * 2, 16)), move(3, 5)]);
    let steps = 0;
    while (sim.heroes[0]!.x !== sim.heroes[0]!.post.x || sim.heroes[0]!.y !== sim.heroes[0]!.post.y) {
      sim.step();
      expect(sim.towerAt(...cellOf(sim))).toBeUndefined();
      expect(++steps).toBeLessThan(600);
    }
    expect(cellOf(sim)).toEqual([3, 5]);
    expect(steps).toBeGreaterThan(200); // the long way round
  });

  it("reaches every free spot on every map", () => {
    for (const map of MAP_IDS) for (const players of [1, 2]) {
      const sim = new Sim({ map, players });
      const roll = dice(players);
      for (let i = 0; i < 12; i++) {
        const [x, y] = [roll(sim.field.width), roll(sim.field.length)];
        if (sim.whyNotMove(x, y)) continue;
        sim.step([move(x, y, players - 1)]);
        for (let t = 0; t < 600; t++) sim.step();
        expect(cellOf(sim, players - 1), `${map} ${players}`).toEqual([x, y]);
      }
    }
  });

  it("can always be sent back to where he started", () => {
    for (const map of MAP_IDS) for (const players of [1, 2]) {
      const sim = new Sim({ map, players });
      for (const { home } of sim.heroes) expect(sim.whyNotMove(Math.floor(home.x / CELL), Math.floor(home.y / CELL)), `${map} ${players}`).toBeNull();
    }
  });

  it("refuses rocks, towers, the crystal, the outside and nonsense", () => {
    const sim = rich({ map: "open", players: 2 });
    sim.step([build(4, 10)]);
    const { width } = sim.field;
    const solo = new Sim({ map: "open", players: 1 });
    expect(solo.field.core.map((cell) => solo.whyNotMove(cell % 20, Math.floor(cell / 20)))).toContain("occupied");
    for (const [x, y] of [[4, 10], [20, 5], [-1, 3], [width, 3], [1.5, 3], [NaN, 3]] as const) {
      expect(sim.whyNotMove(x, y), `${x} ${y}`).not.toBeNull();
      sim.step([move(x, y)]);
      expect(sim.heroes[0]!.post).toEqual(sim.heroes[0]!.home);
    }
  });

  it("leaves a fight when he is sent away, and fights at his new spot", () => {
    const sim = duel("walker");
    sim.step();
    expect(sim.enemies[0]!.held).toBeGreaterThan(0);
    sim.step([move(2, 2)]);
    for (let i = 0; i < 10; i++) sim.step();
    expect(sim.enemies[0]!.held).toBe(0);

    // Even a short step back.
    const close = duel("walker");
    for (let i = 0; i < 20; i++) close.step();
    const [x, y] = cellOf(close);
    close.step([move(x - 2, y)]);
    for (let i = 0; i < 30 && close.heroes[0]!.isSent; i++) close.step();
    expect(cellOf(close)).toEqual([x - 2, y]);

    const next = rich({ map: "switchback", players: 1 });
    next.step([move(3, 4)]);
    for (let i = 0; i < 400; i++) next.step();
    next.step([{ type: "callWave", player: 0 }]);
    for (let i = 0; i < 200 && !next.enemies.some((e) => e.held); i++) next.step();
    expect(next.enemies.some((e) => e.held > 0 && e.y < 6 * CELL)).toBe(true);
  });

  it("only fights flyers at the crystal", () => {
    for (const isHome of [true, false]) {
      const sim = duel("flyer");
      if (!isHome) sim.heroes[0]!.post = { x: 3.5 * CELL, y: 4.5 * CELL };
      for (const at of [sim.heroes[0]!, sim.enemies[0]!]) Object.assign(at, sim.heroes[0]!.post);
      const internal = sim as unknown as { guard(hero: Hero): void };
      internal.guard(sim.heroes[0]!);
      expect(sim.enemies[0]!.held > 0).toBe(isHome);
    }
  });

  it("replays to the same fingerprint while he runs all over the map", () => {
    for (const map of MAP_IDS) {
      const { match } = play([roaming(thoughtful(MIX, false)), roaming(thoughtful(MIX, false))], { map });
      expect(match.log.some(({ command }) => command.type === "move")).toBe(true);
      expect(replay(match.log, match.sim.tick, match.setup).fingerprint()).toBe(match.sim.fingerprint());
    }
  });

  it("steps aside when someone builds on his spot, even when boxed in", () => {
    const sim = rich({ map: "switchback", players: 1 });
    sim.step([move(9, 14)]);
    for (let i = 0; i < 600; i++) sim.step();
    expect(cellOf(sim)).toEqual([9, 14]);
    // All the grass around him, then the ground under his feet.
    sim.step([6, 8, 10, 12].flatMap((x) => [build(x, 12), build(x, 14)]));
    expect(sim.towers).toHaveLength(8);
    expect(sim.towerAt(Math.floor(sim.heroes[0]!.post.x / CELL), Math.floor(sim.heroes[0]!.post.y / CELL))).toBeUndefined();
    for (let i = 0; i < 200; i++) sim.step();
    expect(sim.towerAt(...cellOf(sim))).toBeUndefined();
    expect([sim.heroes[0]!.x, sim.heroes[0]!.y]).toEqual([sim.heroes[0]!.post.x, sim.heroes[0]!.post.y]);
  });

  it("stands up at the crystal after a fall and walks back", () => {
    const sim = rich({ map: "switchback", players: 1 });
    sim.step([move(10, 17)]);
    sim.heroes[0]!.down = 1;
    sim.step();
    expect([sim.heroes[0]!.x, sim.heroes[0]!.y]).toEqual([sim.heroes[0]!.home.x, sim.heroes[0]!.home.y]);
    for (let i = 0; i < 400; i++) sim.step();
    expect(cellOf(sim)).toEqual([10, 17]);
  });

  it("doesn't run around the maze after someone behind a wall", () => {
    const sim = rich({ map: "open", players: 1 });
    sim.step([...Array.from({ length: 9 }, (_, i) => build(i * 2, 10)), move(3, 13)]);
    for (let i = 0; i < 400; i++) sim.step();
    sim.step([{ type: "callWave", player: 0 }]);
    for (let i = 0; i < 100 && !sim.enemies.length; i++) sim.step();
    const cell = 9 * 20 + 3; // just across the wall
    Object.assign(sim.enemies[0]!, { from: cell, to: cell, walked: 0, stepLength: CELL, frozen: 1000, health: 1e6 });
    for (let i = 0; i < 40; i++) sim.step();
    expect(cellOf(sim)).toEqual([3, 13]);
  });

  it("obeys only their own player", () => {
    const sim = new Sim({ map: "spiral", players: 2 });
    const { post } = sim.heroes[0]!;
    sim.step([move(9, 12, 1)]);
    expect(sim.heroes.map((hero) => hero.post)).toEqual([post, { x: 9.5 * CELL, y: 12.5 * CELL }]);
  });

  it("can't win alone, not even when he runs after everyone", () => {
    for (const map of MAP_IDS) for (const players of [1, 2]) for (const plan of [onlyWarden, roaming(onlyWarden)]) {
      expect(play(Array.from({ length: players }, () => plan), { map }).won, `${map} ${players}`).toBe(false);
    }
  });

  it("a Warlord can't be frozen or stunned", () => {
    const sim = duel("boss");
    for (let i = 0; i < 10; i++) inside(sim).enchant(sim.enemies[0]!, statsOf("mage", 4, "ice"), false);
    inside(sim).enchant(sim.enemies[0]!, statsOf("mage", 4, "storm"), true);
    expect(sim.enemies[0]).toMatchObject({ frozen: 0, stunned: 0, slow: BOSS_SLOW_MOST });
  });

  it("pays interest on saved gold, up to a limit", () => {
    for (const [saved, extra] of [[100, 5], [100_000, RULES.interestMost]] as const) {
      const sim = duel("walker", 1);
      const internal = inside(sim) as unknown as { active: { left: number }[] };
      sim.enemies.length = 0;
      internal.active[0]!.left = 0;
      sim.gold[0] = saved;
      sim.step();
      expect(sim.gold[0]).toBe(saved + extra + RULES.clearBonus(1));
    }
  });
});

describe("heroes and their powers", { timeout: 120_000 }, () => {
  /** Enemies that stand still at a spot in the middle of a wave. */
  function crowd(hero: HeroId, kinds: EnemyKind[], level = 1): Sim {
    const sim = rich({ map: "open", players: 1, heroes: [hero] });
    sim.heroes[0]!.level = level;
    sim.step([{ type: "callWave", player: 0 }]);
    for (let i = 0; i < 300 && sim.enemies.length < kinds.length; i++) sim.step();
    sim.enemies.length = kinds.length;
    const cell = 14 * 20 + 9;
    sim.enemies.forEach((e, i) => Object.assign(e, { kind: kinds[i], health: 1e6, maxHealth: 1e6, from: cell, to: cell, walked: 0, stepLength: 1e9 }));
    sim.step();
    return sim;
  }
  const spot = { x: 9.5 * CELL, y: 14.5 * CELL };
  const power = (at = spot, player = 0): Command => ({ type: "power", player, ...at });

  it("the Warden leaps, stuns those on the ground, and guards the spot", () => {
    const sim = crowd("warden", ["walker", "flyer", "boss"]);
    sim.step([power()]);
    expect(sim.heroes[0]).toMatchObject({ ...spot, post: spot });
    expect(sim.enemies.map((e) => e.stunned > 0)).toEqual([true, false, false]);
    expect(sim.enemies.map((e) => 1e6 - e.health > 0)).toEqual([true, false, true]);
  });

  it("the Huntress' arrows rain for a while, on flyers too", () => {
    const sim = crowd("huntress", ["walker", "flyer"]);
    sim.heroes[0]!.wait = 1e6; // only the rain
    const { powerDamage, powerTicks } = HEROES.huntress.levels[0]!;
    const two = sim.enemies.slice();
    const before = two.map((e) => e.health);
    sim.step([power()]);
    for (let i = 0; i < powerTicks + 20; i++) sim.step();
    expect(two.map((e, i) => before[i]! - e.health)).toEqual([0, 0].map(() => (powerDamage * powerTicks) / HERO.rainBeat));
    expect(sim.rains).toEqual([]);
  });

  it("the Runekeeper freezes everyone in the circle, but never a Warlord", () => {
    const sim = crowd("runekeeper", ["walker", "flyer", "boss"]);
    sim.step([power()]);
    expect(sim.enemies.map((e) => e.frozen > 0)).toEqual([true, true, false]);
    expect(sim.enemies[2]!.slow).toBe(BOSS_SLOW_MOST);
  });

  it("the Captain makes towers shoot faster, and twice as fast with a battle cry", () => {
    const shots = (hero: HeroId, cry: boolean) => {
      const sim = crowd(hero, ["walker"]);
      sim.enemies[0]!.health = 1e9;
      sim.step([build(6, 14), ...(hero === "captain" ? [{ type: "move", player: 0, x: 8, y: 14 } as Command] : [])]);
      for (let i = 0; i < 200; i++) sim.step();
      if (cry) sim.step([power()]);
      let count = 0;
      for (let i = 0; i < 100; i++) {
        sim.step();
        sim.enemies.length = 1;
        count += sim.events.filter((e) => e.type === "hit" && e.kind === "bolt").length;
      }
      return count;
    };
    expect(shots("warden", false)).toBe(5);
    expect(shots("captain", false)).toBe(6);
    expect(shots("captain", true)).toBeGreaterThanOrEqual(10);
  });

  it("those who fight from afar stop nobody and reach flyers", () => {
    for (const hero of ["huntress", "runekeeper"] as const) {
      const sim = crowd(hero, ["flyer"]);
      sim.step([{ type: "move", player: 0, x: 9, y: 17 }]);
      for (let i = 0; i < 400; i++) sim.step();
      expect(sim.enemies[0]!.health).toBeLessThan(1e6);
      expect(sim.enemies[0]!.held).toBe(0);
    }
  });

  it("a power needs a wave, a standing hero, a spot on the map, and time to come back", () => {
    const sim = rich({ map: "open", players: 1, heroes: ["huntress"] });
    expect(sim.whyNotPower(0, spot)).toBe("noWave");
    sim.step([{ type: "callWave", player: 0 }]);
    for (const at of [{ x: -1, y: 5 }, { x: 5.5, y: 5 }, { x: 1e9, y: 5 }, { x: NaN, y: 5 }]) expect(sim.whyNotPower(0, at)).toBe("outside");
    sim.heroes[0]!.down = 5;
    expect(sim.whyNotPower(0, spot)).toBe("down");
    sim.heroes[0]!.down = 0;
    sim.step([power(), power()]);
    expect(sim.rains).toHaveLength(1);
    expect(sim.whyNotPower(0, spot)).toBe("recharging");
    sim.enemies.length = 0;
    for (let i = 0; i < HERO.recharge; i++) sim.step();
    expect(sim.heroes[0]!.recharge).toBe(0);
    // The Warden can't land on a tower.
    const leap = crowd("warden", ["walker"]);
    leap.step([build(2, 4)]);
    expect(leap.whyNotPower(0, { x: 2.5 * CELL, y: 4.5 * CELL })).toBe("occupied");
  });

  it("two heroes side by side stop different enemies", () => {
    const sim = rich({ map: "switchback", players: 2 });
    sim.step([{ type: "callWave", player: 0 }, { type: "callWave", player: 1 }]);
    for (let i = 0; i < 300 && sim.enemies.length < 3; i++) sim.step();
    sim.enemies.length = 3;
    for (const e of sim.enemies) {
      const { points } = sim.field.walks[e.lane]!;
      Object.assign(e, { leg: points.length - 2, walked: sim.heroes[0]!.post.y - points.at(-2)!.y, health: 1e6 });
    }
    sim.step();
    expect(sim.enemies.filter((e) => e.held > 0)).toHaveLength(2);
  });

  it("replays every pair of heroes to the same fingerprint, powers and all", () => {
    HERO_IDS.forEach((hero, i) => {
      const heroes = [hero, HERO_IDS[(i + 1) % 4]!];
      const map = MAP_IDS[i % 3]!;
      const { match } = play([withWarden(beginner(MIX)), withWarden(beginner(MIX))], { map, heroes, powers: true });
      expect(match.log.some(({ command }) => command.type === "power"), hero).toBe(true);
      expect(replay(match.log, match.sim.tick, match.setup).fingerprint()).toBe(match.sim.fingerprint());
    });
  });

  it("no hero can win alone, powers and all", () => {
    for (const map of MAP_IDS) for (const hero of HERO_IDS) for (const plan of [onlyWarden, roaming(onlyWarden)]) {
      expect(play(plan, { map, heroes: [hero], powers: true }).won, `${map} ${hero}`).toBe(false);
    }
    // The best spots there are, found by trying them all.
    for (const [map, x, y] of [["spiral", 7, 13], ["spiral", 7, 9], ["switchback", 5, 21]] as const) {
      const parked: Plan = (sim, me) => (sim.tick === 0 ? { type: "move", player: me, x, y } : onlyWarden(sim, me));
      expect(play(parked, { map, heroes: ["huntress"], powers: true }).won, `${map} ${x} ${y}`).toBe(false);
    }
    expect(play([onlyWarden, onlyWarden], { map: "switchback", heroes: ["warden", "huntress"], powers: true }).won).toBe(false);
  });
});

describe("relics", { timeout: 60_000 }, () => {
  /** A match that goes on by itself, up to the first offer. */
  function offered(setup: MatchSetup = { map: "switchback", players: 1, seed: 5 }, kind: "bolt" | "cannon" = "bolt"): Sim {
    const sim = rich(setup);
    sim.lives = 1e6;
    if (kind === "cannon") sim.step([build(8, 8, "cannon")]);
    while (sim.offers.every((o) => o.length === 0) && !sim.isOver) {
      sim.step(sim.whyNotCall(0) ? [] : Array.from({ length: setup.players }, (_, player): Command => ({ type: "callWave", player })));
    }
    return sim;
  }
  const take = (sim: Sim, id: RelicId, player = 0) => {
    sim.offers[player] = [id];
    sim.step([{ type: "relic", player, id }]);
  };

  it("offers three different ones after the listed waves, one of them for a tower you have", () => {
    for (let seed = 0; seed < 30; seed++) {
      const sim = offered({ map: "switchback", players: 1, seed }, "cannon");
      expect(sim.wave).toBeGreaterThanOrEqual(RULES.relicWaves[0]!);
      const offer = sim.offers[0]!;
      expect(new Set(offer).size).toBe(RULES.relicChoices);
      expect(offer.some((id) => RELICS[id].suits.includes("cannon"))).toBe(true);
    }
  });

  it("the seed decides, and friends are offered their own", () => {
    const draw = (seed: number) => offered({ map: "switchback", players: 2, seed }).offers.map((o) => o.join());
    expect(draw(3)).toEqual(draw(3));
    expect(new Set([1, 2, 3, 4, 5].map((n) => draw(n).join("|"))).size).toBeGreaterThan(3);
    expect([1, 2, 3, 4, 5].some((n) => draw(n)[0] !== draw(n)[1])).toBe(true);
  });

  it("takes one, only from your offer, only once, and never offers it again", () => {
    const sim = offered();
    const [id] = sim.offers[0] as [RelicId];
    const other = RELIC_IDS.find((r) => !sim.offers[0]!.includes(r))!;
    sim.step([{ type: "relic", player: 0, id: other }, { type: "relic", player: 0, id: "toString" as RelicId }]);
    expect(sim.relics[0]).toEqual([]);
    sim.step([{ type: "relic", player: 0, id }, { type: "relic", player: 0, id }]);
    expect(sim.relics[0]).toEqual([id]);
    expect(sim.offers[0]).toEqual([]);
    while (sim.wave < RULES.waves && !sim.isOver) {
      sim.step(sim.whyNotCall(0) ? [] : [{ type: "callWave", player: 0 }]);
      expect(sim.offers[0]).not.toContain(id);
    }
  });

  it("a choice waits for you, and the next one comes after it", () => {
    const sim = offered();
    const first = [...sim.offers[0]!];
    while (sim.phase === "wave" || sim.wave < 6) sim.step(sim.whyNotCall(0) || sim.wave >= 6 ? [] : [{ type: "callWave", player: 0 }]);
    expect(sim.offers[0]).toEqual(first);
    sim.step([{ type: "relic", player: 0, id: first[0]! }]);
    expect(sim.offers[0]).toHaveLength(RULES.relicChoices);
    expect(sim.offers[0]).not.toContain(first[0]);
  });

  it("changes prices, interest, the hero and their power", () => {
    const sim = offered(undefined, "cannon");
    const tower = sim.towers[0]!;
    const price = sim.upgradePrice(tower);
    take(sim, "seal");
    expect(sim.upgradePrice(tower)).toBe(Math.trunc((price * RELIC.seal) / 100));
    const { gold } = sim;
    const had = gold[0]!;
    sim.step([{ type: "upgrade", player: 0, id: tower.id }]);
    expect(had - sim.gold[0]!).toBe(Math.trunc((price * RELIC.seal) / 100));
    const { level } = sim.heroes[0]!;
    take(sim, "laurel");
    expect(sim.heroes[0]!.level).toBe(level + 1);
    expect(sim.rechargeOf(0)).toBe(HERO.recharge);
    take(sim, "horn");
    expect(sim.rechargeOf(0)).toBe(RELIC.horn);
  });

  it("never wastes a wreath: trained to the top, another relic takes its place", () => {
    const sim = offered();
    sim.offers[0] = ["laurel", "coin", "horn"];
    while (sim.wave < 8 || sim.phase === "wave") sim.step(sim.whyNotCall(0) || sim.wave >= 8 ? [] : [{ type: "callWave", player: 0 }]);
    for (let level = 2; level <= 5; level++) sim.step([{ type: "train", player: 0, level }]);
    expect(sim.heroes[0]!.level).toBe(5);
    expect(sim.offers[0]).not.toContain("laurel");
    expect(new Set(sim.offers[0]).size).toBe(3);
  });

  it("counts for the towers of its owner only", () => {
    for (const id of ["powder", "falcon"] as const) {
      const sim = offered({ map: "switchback", players: 2, seed: 1 });
      take(sim, id, 1);
      const inside = sim as unknown as { withRelics(shot: object): TowerStats; isLow(kind: string, owner: number): boolean };
      const shot = (owner: number) => ({ kind: "cannon", level: 1, path: null, hero: null, owner });
      if (id === "falcon") expect([inside.isLow("cannon", 0), inside.isLow("cannon", 1)]).toEqual([true, false]);
      else expect(inside.withRelics(shot(1)).splash).toBeGreaterThan(inside.withRelics(shot(0)).splash);
    }
  });

  it("no relic leaves towers waiting for a shot that never lands, and matches replay", () => {
    for (const [i, id] of RELIC_IDS.entries()) {
      const plan: Plan = (sim, me) => {
        if (sim.offers[me]!.length > 0 && !sim.hasRelic(me, id) && sim.offers[me]!.includes(id)) return { type: "relic", player: me, id };
        return thoughtful(MIX, false)(sim, me);
      };
      const { match } = play(plan, { map: "switchback", relics: id, seed: i, powers: true });
      expect(replay(match.log, match.sim.tick, match.setup).fingerprint(), id).toBe(match.sim.fingerprint());
      expect(match.sim.relics[0]!.length, id).toBeGreaterThan(0);
    }
  });
});

describe("saboteurs", { timeout: 60_000 }, () => {
  /** Calls waves until a saboteur comes, with towers that are easy to tell apart. Nobody shoots, so nobody dies on the way. */
  let wave = 10;
  function visited(map: MapId = "switchback", heroes?: HeroId[]): { sim: Sim; best: number } {
    wave = 10;
    const sim = rich({ map, players: 1, heroes });
    sim.lives = 1e9;
    sim.step([build(9, 8), build(12, 8), build(9, 12)]);
    const best = sim.towers[1]!.id;
    for (let i = 0; i < 2; i++) sim.step([{ type: "upgrade", player: 0, id: best }]);
    sim.towers.forEach((t) => (t.spent = t.id === best ? 1e6 : 0)); // the dice go by gold, so there is no doubt
    while (!sim.enemies.some((e) => e.kind === "saboteur")) step(sim);
    wave = sim.wave;
    return { sim, best };
  }
  const step = (sim: Sim, commands: Command[] = []) => {
    sim.shots = [];
    sim.towers.forEach((t) => (t.wait = 99));
    sim.step(sim.whyNotCall(0) || sim.wave >= wave ? commands : [...commands, { type: "callWave", player: 0 }]);
  };
  const until = (sim: Sim, isDone: () => boolean) => {
    for (let i = 0; i < 4000 && !isDone(); i++) step(sim);
    expect(isDone()).toBe(true);
  };

  it("goes for a tower, silences it, and comes down by himself", () => {
    const { sim, best } = visited();
    until(sim, () => sim.climbers.length > 0);
    const [climber] = sim.climbers as [typeof sim.climbers[0]];
    expect(climber.tower).toBe(best);
    expect(sim.saboteurOn(best)).toBeUndefined(); // still climbing
    until(sim, () => sim.saboteurOn(best) !== undefined);
    const tower = sim.towers.find((t) => t.id === best)!;
    // Ready to shoot, with someone right in front of it, and yet it doesn't.
    const inside = sim as unknown as { fireTowers(): void };
    sim.enemies.push({ ...climber.enemy, id: 99_999, kind: "walker", x: tower.x * CELL, y: tower.y * CELL });
    sim.towers.forEach((t) => (t.wait = 0));
    inside.fireTowers();
    expect(sim.shots.length).toBeGreaterThan(0);
    expect(sim.shots.every((s) => s.fromX !== (tower.x + 1) * CELL || s.fromY !== (tower.y + 1) * CELL)).toBe(true);
    sim.enemies.pop();
    const { ticks } = climber;
    until(sim, () => !sim.climbers.includes(climber));
    expect(climber.ticks - ticks).toBeLessThanOrEqual(climber.stays);
    expect(climber.stays).toBeGreaterThanOrEqual(SABOTAGE.least);
    expect(climber.stays).toBeLessThanOrEqual(SABOTAGE.most);
    expect(climber.enemy.health).toBe(climber.enemy.maxHealth);
    until(sim, () => !sim.enemies.includes(climber.enemy)); // once only, then on to the crystal
    expect(sim.climbers.some((c) => c.enemy === climber.enemy)).toBe(false);
  });

  it("comes when the dice say so: another order every match, but nine per gate in all", () => {
    const orders = new Set<string>();
    for (let seed = 0; seed < 25; seed++) {
      const sim = new Sim({ map: "switchback", players: 2, seed });
      sim.lives = 1e9;
      const came = Array.from({ length: RULES.waves }, () => 0);
      const ids = new Set<number>();
      while (!sim.isOver) {
        const isNew = sim.whyNotCall(0) === null && sim.isBetweenWaves;
        sim.step(sim.whyNotCall(0) ? [] : [0, 1].map((player): Command => ({ type: "callWave", player })));
        // The count on the board doesn't give away how many are hiding.
        if (isNew) expect(sim.enemiesLeft).toBe(2 * WAVES[sim.wave - 1]!.reduce((sum, g) => sum + g.count, 0));
        for (const e of sim.enemies) if (e.kind === "saboteur" && !ids.has(e.id)) {
          ids.add(e.id);
          came[e.wave - 1]! += 1;
        }
      }
      expect(came.slice(0, SABOTAGE.from - 1).every((n) => n === 0)).toBe(true);
      expect(Math.max(...came.slice(-SABOTAGE.calm)) / 2).toBeLessThan(Math.max(...SABOTAGE.deck));
      expect(came.slice(SABOTAGE.from - 1).map((n) => n / 2).sort()).toEqual([...SABOTAGE.deck].sort());
      orders.add(came.join());
    }
    expect(orders.size).toBeGreaterThan(15);
  });

  it("can pick any tower near the road, but mostly the valuable ones", () => {
    const picks: Record<number, number> = {};
    for (let seed = 0; seed < 300; seed++) {
      const sim = rich({ map: "switchback", players: 1, seed });
      sim.step([build(9, 8), build(12, 8), build(9, 12)]);
      sim.towers.forEach((t, i) => (t.spent = [100, 200, 700][i]!));
      const inside = sim as unknown as { spawn(kind: string, wave: number, lane: number): void };
      inside.spawn("saboteur", 6, 0);
      while (!sim.enemies[0]!.goal) sim.step();
      picks[sim.enemies[0]!.goal] = (picks[sim.enemies[0]!.goal] ?? 0) + 1;
    }
    const [low, middle, high] = Object.values(picks) as [number, number, number];
    expect(low).toBeGreaterThan(10);
    expect(middle).toBeGreaterThan(low);
    expect(high).toBeGreaterThan(150);
    expect(high).toBeLessThan(255);
  });

  it("is thrown off by a hero close by, or by any power on the tower", () => {
    for (const how of ["stands", "power"] as const) {
      const { sim, best } = visited();
      until(sim, () => sim.saboteurOn(best) !== undefined);
      const climber = sim.saboteurOn(best)!;
      const tower = sim.towers.find((t) => t.id === best)!;
      const spot = sim.spotBeside(0, tower)!;
      Object.assign(sim.heroes[0]!, { down: 0, health: 100, recharge: 0 });
      if (how === "stands") {
        const at = { x: spot.x * CELL + CELL / 2, y: spot.y * CELL + CELL / 2 };
        Object.assign(sim.heroes[0]!, at, { post: at });
        step(sim);
      } else step(sim, [{ type: "power", player: 0, x: spot.x * CELL, y: spot.y * CELL }]);
      expect(sim.events.some((e) => e.type === "freed" && e.isThrown), how).toBe(true);
      expect(climber.enemy.health).toBeLessThanOrEqual(climber.enemy.maxHealth - Math.trunc((climber.enemy.maxHealth * SABOTAGE.fall) / 100));
      expect(climber.enemy.stunned).toBeGreaterThan(0);
    }
  });

  /** A hero at a cell beside the road, with a saboteur on the best tower and a walker right in front of them. */
  function torn(id: HeroId, x: number, y: number) {
    const { sim, best } = visited("switchback", [id]);
    until(sim, () => sim.saboteurOn(best) !== undefined);
    const climber = sim.saboteurOn(best)!;
    const hero = sim.heroes[0]!;
    const at = { x: x * CELL + CELL / 2, y: y * CELL + CELL / 2 };
    Object.assign(hero, at, { lastX: at.x, lastY: at.y, post: at, wayToPost: null, isSent: false, down: 0, health: 1e6, wait: 0 });
    const tower = sim.towers.find((t) => t.id === best)!;
    const middle = { x: (tower.x + 1) * CELL, y: (tower.y + 1) * CELL };
    const gap = () => Math.hypot(hero.x - middle.x, hero.y - middle.y);
    expect(gap()).toBeGreaterThan(SABOTAGE.help); // standing there alone doesn't throw anyone off
    const walker = { ...climber.enemy, id: 99_999, kind: "walker", ...at, health: 1e6, maxHealth: 1e6, held: 0, incoming: 0, hasClimbed: false } as Enemy;
    sim.enemies = [walker];
    (sim as unknown as { enemyById: Map<number, Enemy> }).enemyById.set(walker.id, walker);
    const guard = () => (sim as unknown as { guard(hero: Hero): void }).guard(hero);
    return { sim, best, climber, hero, at, gap, guard };
  }

  it("is the first one a bow or a staff aims at, and one hit throws him off", () => {
    for (const id of ["huntress", "runekeeper"] as const) {
      const { sim, best, climber, hero, guard } = torn(id, 12, 12);
      guard();
      expect(hero.aim, id).toBe(climber.enemy.id);
      expect(sim.shots.map((s) => s.target), id).toEqual([climber.enemy.id]);
      // One is enough: the next goes to someone else.
      hero.wait = 0;
      guard();
      expect(sim.shots.map((s) => s.target), id).toEqual([climber.enemy.id, 99_999]);
      const inside = sim as unknown as { landShots(): void };
      for (let i = 0; i < 40; i++) inside.landShots();
      expect(sim.saboteurOn(best), id).toBeUndefined();
      expect(sim.events.some((e) => e.type === "freed" && e.isThrown), id).toBe(true);
      expect(climber.enemy.incoming, id).toBe(0);
      expect(climber.enemy.stunned, id).toBeGreaterThan(0);
    }
  });

  it("draws the Warden and the Captain away from a fight, but not too far from their post", () => {
    for (const id of ["warden", "captain"] as const) {
      const { sim, best, climber, hero, at, gap, guard } = torn(id, 12, 12);
      const before = gap();
      guard();
      expect(hero.aim, id).toBe(climber.enemy.id);
      expect(gap(), id).toBeLessThan(before);
      until(sim, () => sim.saboteurOn(best) === undefined);
      expect(climber.ticks, id).toBeLessThan(SABOTAGE.climb + SABOTAGE.least); // thrown off, not bored
      sim.enemies = [];
      until(sim, () => hero.x === at.x && hero.y === at.y);

      const far = torn(id, 12, 18);
      far.guard();
      expect(far.hero.aim, id).toBe(99_999);
    }
  });

  it("a hero sent to help comes back to their post, unless you send them elsewhere", () => {
    for (const goesElsewhere of [false, true]) {
      const { sim, best } = visited();
      until(sim, () => sim.saboteurOn(best) !== undefined);
      const hero = sim.heroes[0]!;
      Object.assign(hero, { down: 0, health: 1e6 });
      const post = { ...hero.post };
      step(sim, [{ type: "help", player: 0, id: best }]);
      expect(hero.post).not.toEqual(post);
      if (goesElsewhere) {
        step(sim, [{ type: "move", player: 0, x: 14, y: 20 }]);
        expect(hero.errand).toBe(0);
        continue;
      }
      until(sim, () => sim.saboteurOn(best) === undefined);
      step(sim);
      expect([hero.post, hero.errand]).toEqual([post, 0]);
    }
  });

  it("is thrown off by the Warden's leap at the tower itself, where he otherwise can't land", () => {
    const { sim, best } = visited();
    until(sim, () => sim.saboteurOn(best) !== undefined);
    const tower = sim.towers.find((t) => t.id === best)!;
    Object.assign(sim.heroes[0]!, { down: 0, health: 1e6, recharge: 0 });
    const at = { x: (tower.x + 1) * CELL, y: (tower.y + 1) * CELL };
    const free = sim.towers.find((t) => t.id !== best && !sim.saboteurOn(t.id) && !sim.climbers.some((c) => c.tower === t.id))!;
    expect(sim.whyNotPower(0, { x: (free.x + 1) * CELL, y: (free.y + 1) * CELL })).toBe("occupied");
    expect(sim.whyNotPower(0, at)).toBeNull();
    step(sim, [{ type: "power", player: 0, ...at }]);
    expect(sim.saboteurOn(best)).toBeUndefined();
  });

  it("falls back on the road when his tower is sold, and the wave can end", () => {
    const { sim, best } = visited();
    until(sim, () => sim.saboteurOn(best) !== undefined);
    const { enemy } = sim.saboteurOn(best)!;
    step(sim, [{ type: "sell", player: 0, id: best }]);
    expect(sim.enemies).toContain(enemy);
    until(sim, () => sim.phase === "break");
  });

  it("never finds the way closed behind him on the open field", () => {
    const sim = rich({ map: "open", players: 1 });
    sim.step([build(8, 10)]);
    sim.climbers = [{ enemy: { kind: "saboteur", from: 20 * 20 + 9, to: 20 * 20 + 9 } as Enemy, tower: 1, ticks: 1, stays: 300 }];
    expect(sim.whyNotBuild(0, "bolt", 9, 20)).toBe("enemy");
  });

  it("replays to the same fingerprint, with every new rule on", () => {
    for (const map of MAP_IDS) for (const seed of [1, 2]) {
      const { match } = play([thoughtful(MIX, map === "open"), thoughtful(["ice", "storm", "cannon"], map === "open")], { map, seed, weather: true, helps: true, powers: true, relics: "first", heroes: ["huntress", "warden"] });
      expect(replay(match.log, match.sim.tick, match.setup).fingerprint(), map).toBe(match.sim.fingerprint());
      expect([...match.sim.enemies, ...match.sim.climbers.map((c) => c.enemy)].every((e) => e.incoming >= 0)).toBe(true);
    }
  });
});

describe("the Warlord learns", { timeout: 60_000 }, () => {
  it("prepares his last army for whatever hurt the most in wave 5", () => {
    for (const [mix, craft] of [[["bolt"], "bolt"], [["fire"], "fire"], [["storm"], "storm"]] as const) {
      const { match } = play(thoughtful([...mix], false), { map: "switchback" });
      expect(match.sim.lesson).toBe(craft);
    }
  });

  it("only his army is ready, and only for that", () => {
    const sim = rich({ map: "switchback", players: 1 });
    sim.step([{ type: "callWave", player: 0 }]);
    while (sim.enemies.length < 1) sim.step();
    const inside = sim as unknown as { hurt(e: Enemy, damage: number, craft?: string): void };
    const e = sim.enemies[0]!;
    const lost = (wave: number, craft?: string) => {
      Object.assign(e, { wave, health: 1000 });
      inside.hurt(e, 100, craft);
      return 1000 - e.health;
    };
    sim.lesson = "fire";
    expect(lost(LESSON.strikes, "fire")).toBe(GEAR.fire.through);
    expect([lost(LESSON.strikes, "bolt"), lost(LESSON.strikes), lost(9, "fire")]).toEqual([100, 100, 100]);
    sim.setup.easy = [true]; // half as well prepared
    expect(lost(LESSON.strikes, "fire")).toBe(100 - Math.trunc((100 - GEAR.fire.through) / 2));
  });

  it("keeps watching until something hurts", () => {
    const sim = rich({ map: "switchback", players: 1 });
    sim.lives = 1e9;
    while (sim.wave < 7) sim.step(sim.whyNotCall(0) ? [] : [{ type: "callWave", player: 0 }]);
    expect(sim.lesson).toBeNull();
    sim.step([build(9, 8), build(12, 8)]);
    while (sim.wave < 9) sim.step(sim.whyNotCall(0) ? [] : [{ type: "callWave", player: 0 }]);
    for (let i = 0; i < 3000 && !sim.lesson; i++) sim.step();
    expect(sim.lesson).toBe("bolt");
  });

  /** Arrows in every wave but these, which get fire. Nobody gets through, and waves are cleared by hand. */
  function shown(seed: number, fiery: (wave: number) => boolean, until: number = LESSON.strikes) {
    const sim = new Sim({ map: "switchback", players: 1, seed });
    const inside = sim as unknown as { hurt(e: Enemy, damage: number, craft?: string): void; secondLook: number };
    const news: { wave: number; craft: string; instead: string | null }[] = [];
    while (sim.wave < until) {
      sim.lives = 1e9;
      sim.step(sim.whyNotCall(0) || !sim.isBetweenWaves ? [] : [{ type: "callWave", player: 0 }]);
      for (const e of [...sim.enemies]) inside.hurt(e, 1e9, fiery(e.wave) ? "fire" : "bolt");
      for (const { enemy } of [...(sim as unknown as { climbers: { enemy: Enemy }[] }).climbers]) inside.hurt(enemy, 1e9, "bolt");
      for (const e of sim.events) if (e.type === "lesson") news.push({ wave: sim.wave, craft: e.craft, instead: e.instead });
    }
    return { sim, news, secret: inside.secondLook };
  }

  it("looks again in a secret wave, and changes his mind only then", () => {
    const secrets = new Set<number>();
    for (let seed = 1; seed < 25; seed++) {
      const { sim, news, secret } = shown(seed, (wave) => wave > LESSON.until);
      secrets.add(secret);
      expect(news).toEqual([{ wave: LESSON.until, craft: "bolt", instead: null }, { wave: secret, craft: "fire", instead: "bolt" }]);
      expect(sim.lesson).toBe("fire");
    }
    expect([...secrets].sort()).toEqual(LESSON.again);
  });

  it("says nothing when he sees the same again, and doesn't give away when he looked", () => {
    for (let seed = 1; seed < 9; seed++) {
      const { sim, news, secret } = shown(seed, (wave) => wave > LESSON.until && wave !== secretOf(seed), LESSON.strikes - 1);
      expect(secret).toBe(secretOf(seed));
      expect(news).toEqual([{ wave: LESSON.until, craft: "bolt", instead: null }]);
      expect(sim.isLessonFinal).toBe(false);
      expect(shown(seed, (wave) => wave > LESSON.until && wave !== secret).sim.isLessonFinal).toBe(true);
    }
  });

  it("can't be dodged by calling his wave early", () => {
    const seed = [...Array(50).keys()].find((n) => secretOf(n) === LESSON.strikes - 1)!;
    const sim = new Sim({ map: "switchback", players: 1, seed });
    const inside = sim as unknown as { hurt(e: Enemy, damage: number, craft?: string): void };
    while (sim.wave < LESSON.strikes) {
      sim.lives = 1e9;
      const isLast = sim.wave === LESSON.strikes - 1;
      sim.step(sim.whyNotCall(0) || (!isLast && !sim.isBetweenWaves) ? [] : [{ type: "callWave", player: 0 }]);
      // One of wave 9 stays alive the whole time.
      for (const e of isLast ? sim.enemies.slice(1) : [...sim.enemies]) inside.hurt(e, 1e9, isLast ? "fire" : "bolt");
    }
    expect(sim.enemies.some((e) => e.wave === LESSON.strikes - 1)).toBe(true);
    expect(sim.lesson).toBe("fire");
  });
});

const secretOf = (seed: number) => (new Sim({ map: "switchback", players: 1, seed }) as unknown as { secondLook: number }).secondLook;

describe("weather", () => {
  it("is off unless asked for, and then the same for the same seed", () => {
    expect(new Sim({ map: "spiral", players: 1, seed: 4 }).forecast.every((w) => w === "clear")).toBe(true);
    const draw = (seed: number) => new Sim({ map: "spiral", players: 1, seed, weather: true }).forecast;
    expect(draw(4)).toEqual(draw(4));
    expect(new Set([1, 2, 3, 4, 5, 6].map((n) => draw(n).join())).size).toBeGreaterThan(3);
    for (let seed = 0; seed < 20; seed++) {
      const all = draw(seed);
      expect(all).toHaveLength(RULES.waves);
      all.forEach((w, i) => {
        expect(w === "rain").toBe(hasBoss(i + 1));
        expect(w === "snow").toBe(hasFlyers(i + 1));
      });
      expect(all[0]).toBe("clear");
    }
  });

  it("between waves, towers already show what the next one brings", () => {
    const sim = new Sim({ map: "spiral", players: 1, weather: true });
    (sim as unknown as { forecast: WeatherId[] }).forecast = ["fog", "clear"];
    expect(sim.weather).toBe("fog");
    sim.step([{ type: "callWave", player: 0 }]);
    expect(sim.weather).toBe("fog");
  });

  it("does what it says", () => {
    const at = (weather: WeatherId) => {
      const sim = new Sim({ map: "spiral", players: 1, weather: true });
      (sim as unknown as { forecast: WeatherId[] }).forecast = [weather];
      sim.step([{ type: "callWave", player: 0 }]);
      const shot = (path: PathId, level = 3) => (sim as unknown as { withRelics(s: object): TowerStats }).withRelics({ kind: "mage", level, path, hero: null, owner: 0 });
      const see = (kind: "bolt" | "cannon" | "mage") => sim.statsNow(kind, 1, null).range / CELL;
      return { see: [see("bolt"), see("cannon"), see("mage")], load: sim.statsNow("cannon", 1, null).cooldown, fire: shot("fire", 2), ice: shot("ice"), storm: shot("storm") };
    };
    const clear = at("clear");
    expect(at("sun").see).toEqual([clear.see[0]! + 1, clear.see[1], clear.see[2]]);
    expect(at("wind").see).toEqual([clear.see[0]! - 1, clear.see[1], clear.see[2]]);
    expect(at("fog").see).toEqual([clear.see[0]! - 1, clear.see[1], clear.see[2]! - 1]);
    expect(at("sun").ice.slowTicks).toBe(clear.ice.slowTicks / 2);
    expect(at("rain").fire.burnTicks).toBe(clear.fire.burnTicks / 2);
    expect(at("rain").storm.jumps).toBe(clear.storm.jumps + 2);
    expect(at("snow").ice.freezeAfter).toBe(clear.ice.freezeAfter - 1);
    expect(at("snow").load).toBeGreaterThan(clear.load);
    expect(clear.fire.spread).toBe(0);
    expect(at("wind").fire.spread).toBeGreaterThan(0);
  });
});

it("a treasure hound costs no lives when it gets away, and pays well when it doesn't", () => {
  const sim = rich({ map: "switchback", players: 1 });
  let escaped = 0;
  while (sim.wave < 4) {
    sim.lives = 1000;
    sim.step(sim.whyNotCall(0) ? [] : [{ type: "callWave", player: 0 }]);
    for (const e of sim.events) if (e.type === "escape") escaped += 1;
    for (const e of sim.events) if (e.type === "leak") expect(e.lives).toBeGreaterThan(0);
  }
  for (let i = 0; i < 1500; i++) { sim.step(); for (const e of sim.events) if (e.type === "escape") escaped += 1; }
  expect(escaped).toBe(1);
  expect(ENEMIES.treasure.gold).toBeGreaterThan(5 * ENEMIES.runner.gold);
});

describe("balance", { timeout: 60_000 }, () => {
  it("rewards mazes on the open field", () => {
    for (const [name, plan] of Object.entries(OPEN_PLANS)) {
      if (/^(no maze|beginner)/.test(name)) expect(play(plan()).won, name).toBe(false);
    }
    // A player who uses what there is: the hero helps, and relics are taken.
    const busy = { helps: true, powers: true, relics: "best" } as const;
    for (const mix of [["cannon", "ice"], ["fire", "ice", "storm"]] as const) {
      const won = [1, 2, 3, 4].filter((seed) => play(serpentine(6, [...mix]), { ...busy, seed }).won);
      expect(won.length, mix.join()).toBeGreaterThanOrEqual(3);
    }
  });

  it("rewards a good mix on the fixed roads, alone and together", () => {
    for (const map of ["switchback", "spiral"] as const) for (const players of [1, 2]) {
      const team = (plan: string) => Array.from({ length: players }, ROAD_PLANS[plan]!);
      expect(play(team("beginner, bolts"), { map }).won, map).toBe(false);
      // One match can go wrong, most of them don't.
      const won = [1, 2, 3, 4].filter((seed) => play(team("good spots, mixed"), { map, seed, helps: true, powers: true, relics: "best" }).won);
      expect(won.length, `${map} ${players}`).toBeGreaterThanOrEqual(3);
      // Flyers come, and Cannons can't reach them.
      expect(play(team("good spots, cannons"), { map }).won, map).toBe(false);
    }
  });
});
