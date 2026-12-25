// ─────────────────────────────────────────────────────────────────────────────
// GAME DATA: every number you might want to change.
//
// Distances are in thousandths of a cell and times are in ticks (20 = 1 second),
// because the rules use whole numbers only. Whole numbers give the same answer on
// every computer, which multiplayer needs. The helpers below do the conversion.
// ─────────────────────────────────────────────────────────────────────────────

export const TICKS_PER_SECOND = 20;
export const CELL = 1000;

const cells = (n: number) => Math.round(n * CELL);
const seconds = (n: number) => Math.round(n * TICKS_PER_SECOND);
const cellsPerSecond = (n: number) => Math.round((n * CELL) / TICKS_PER_SECOND);

export const FIELD = {
  width: 20,
  length: 28,
  /** Rows at each end where nobody can build, so the gate and the core stay clear. */
  clearRows: 2,
  /** Columns of the gate (first row) and the core (last row). */
  gateColumns: [9, 10],
};

export const RULES = {
  startGold: 200,
  startLives: 20,
  waves: 10,
  breakTicks: seconds(20),
  /** Gold per second skipped when you call a wave early. */
  earlyGoldPerSecond: 1,
  /** Percent of everything spent on a tower that you get back. */
  refundBetweenWaves: 100,
  refundDuringWave: 50,
  /** Enemy health grows by this many percent per wave. */
  healthGrowth: 35,
  clearBonus: (wave: number) => 10 + 3 * wave,
};

export type TowerKind = "bolt" | "cannon" | "frost";
export const TOWER_KINDS: TowerKind[] = ["bolt", "cannon", "frost"];

export interface TowerData {
  name: string;
  job: string;
  cost: number;
  /** Price of level 2 and level 3. */
  upgradeCost: number[];
  /** Per level. */
  damage: number[];
  cooldown: number;
  range: number;
  shotSpeed: number;
  /** Everything this close to the hit is hurt too. 0 = one target. */
  splash: number;
  /** Percent slower, per level. */
  slow: number[];
  slowTicks: number;
}

export const TOWERS: Record<TowerKind, TowerData> = {
  bolt: {
    name: "Bolt", job: "Cheap. The bricks of your maze",
    cost: 20, upgradeCost: [30, 45], damage: [5, 10, 20],
    cooldown: seconds(1), range: cells(5), shotSpeed: cellsPerSecond(16),
    splash: 0, slow: [0, 0, 0], slowTicks: 0,
  },
  cannon: {
    name: "Cannon", job: "Hits groups",
    cost: 60, upgradeCost: [90, 135], damage: [14, 28, 56],
    cooldown: seconds(1.35), range: cells(5), shotSpeed: cellsPerSecond(10),
    splash: cells(1.5), slow: [0, 0, 0], slowTicks: 0,
  },
  frost: {
    name: "Frost", job: "Slows groups, so everything else hits more",
    cost: 40, upgradeCost: [60, 90], damage: [3, 6, 12],
    cooldown: seconds(1), range: cells(4.5), shotSpeed: cellsPerSecond(14),
    splash: cells(1.5), slow: [35, 45, 55], slowTicks: seconds(2),
  },
};

export type EnemyKind = "walker" | "runner" | "brute";

export interface EnemyData {
  name: string;
  /** In wave 1 terms; see healthGrowth. */
  health: number;
  speed: number;
  gold: number;
  /** Lives lost when it reaches the core. */
  lives: number;
}

export const ENEMIES: Record<EnemyKind, EnemyData> = {
  walker: { name: "Walker", health: 30, speed: cellsPerSecond(1.5), gold: 4, lives: 1 },
  runner: { name: "Runner", health: 18, speed: cellsPerSecond(2.6), gold: 4, lives: 1 },
  brute: { name: "Brute", health: 120, speed: cellsPerSecond(1), gold: 12, lives: 3 },
};

export interface WaveGroup {
  kind: EnemyKind;
  count: number;
  /** Ticks between two of them. */
  gap: number;
}

const walkers = (count: number): WaveGroup => ({ kind: "walker", count, gap: seconds(0.8) });
const runners = (count: number): WaveGroup => ({ kind: "runner", count, gap: seconds(0.5) });
const brutes = (count: number): WaveGroup => ({ kind: "brute", count, gap: seconds(2) });

/** Groups arrive one after another. */
export const WAVES: WaveGroup[][] = [
  [walkers(10)],
  [walkers(14)],
  [runners(14)],
  [walkers(12), runners(8)],
  [brutes(4), walkers(8)],
  [walkers(22)],
  [runners(26)],
  [brutes(8), runners(8)],
  [walkers(18), brutes(5), runners(10)],
  [runners(12), walkers(20), brutes(10)],
];
