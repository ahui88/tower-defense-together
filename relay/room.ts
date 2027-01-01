// ROOM: one group of friends. It hands out seats, numbers the turns and puts everyone's
// commands in order. It knows no game rules: it only checks that a message has the right
// shape. No Cloudflare and no Node in here, so it can be tested without a network.

import { RELIC_IDS, TOWERS, TOWER_KINDS, isHeroId, type HeroId } from "../src/config/gameData";
import { MAX_PLAYERS, isMapId, type MapId } from "../src/config/maps";
import { SPEEDS, cleanName, type FromRelay, type LoggedTurn, type Seat, type ToRelay } from "../src/net/protocol";
import type { Command } from "../src/sim/sim";

export interface Connection {
  send(text: string): void;
  close(): void;
}

interface Player {
  name: string;
  /** A secret only this player's browser knows, to get the same seat back. */
  token: string;
  connection: Connection | null;
  isEasy: boolean;
  hero: HeroId;
}

interface Guard {
  allowance: number;
  /** Commands have their own, tighter limit, because every one is kept for the whole match. */
  commands: number;
  lastHeard: number;
}

/** Messages allowed at once, and per second after that. */
const BURST = 80;
const PER_SECOND = 30;
const COMMAND_BURST = 40;
const COMMANDS_PER_SECOND = 5;
const MAX_MESSAGE = 600;
/** When a match ends while someone's connection is down, wait this long for them to see it. */
const FAREWELL_MS = 20_000;
/** Replaying a match is heavy, so a client that lies about fingerprints can't ask for it all the time. */
const RESYNC_PAUSE_MS = 15_000;
const MAX_RESYNCS = 5;
/** Fingerprints older than this many turns no longer count. */
const CHECK_WINDOW = 600;
/** After this long without a word, a connection counts as lost. */
const SILENCE_MS = 15_000;
/** Two hours. Nobody needs a longer match, and a forgotten one shouldn't run forever. */
const MAX_TURNS = 72_000;

export class Room {
  private players: Player[] = [];
  private guards = new Map<Connection, Guard>();
  private version = "";
  private map: MapId = "switchback";
  private weather = false;
  private matchId = 0;
  private seed = 0;
  private isPlaying = false;
  private log: LoggedTurn[] = [];
  private next = 0;
  private waiting: Command[] = [];
  private speed = 1;
  private paused = false;
  private over = new Set<number>();
  private checks = new Map<number, Map<number, number>>();
  private overSince = 0;
  private resyncs = 0;
  private lastResync = 0;
  private beat = 0;

  constructor(private readonly now: () => number = Date.now) {}

  get isEmpty(): boolean {
    return this.guards.size === 0;
  }

  open(connection: Connection): void {
    this.guards.set(connection, { allowance: BURST, commands: COMMAND_BURST, lastHeard: this.now() });
  }

  close(connection: Connection): void {
    if (!this.guards.delete(connection)) return;
    const seat = this.seatOf(connection);
    if (seat < 0) return;
    this.players[seat]!.connection = null;
    if (this.isPlaying) {
      this.waiting.push({ type: "away", player: seat, away: true });
      this.tellState(seat);
      this.endIfSeen();
    } else {
      // Nothing to come back to, so the seat is free again.
      this.players = this.players.filter((p) => p.connection);
      if (this.players.length === 0) this.version = "";
      this.tellLobby();
    }
  }

  /** Whatever a stranger sends, it must never bring down the relay. */
  hear(connection: Connection, text: unknown): void {
    try {
      this.read(connection, text);
    } catch {
      this.refuse(connection, "busy");
    }
  }

  private read(connection: Connection, text: unknown): void {
    const guard = this.guards.get(connection);
    if (!guard) return;
    const now = this.now();
    const passed = (now - guard.lastHeard) / 1000;
    guard.allowance = Math.min(BURST, guard.allowance + passed * PER_SECOND) - 1;
    guard.commands = Math.min(COMMAND_BURST, guard.commands + passed * COMMANDS_PER_SECOND);
    guard.lastHeard = now;
    if (guard.allowance < 0) return this.refuse(connection, "busy");
    if (typeof text !== "string" || text.length > MAX_MESSAGE) return;
    let message: ToRelay;
    try {
      message = JSON.parse(text);
    } catch {
      return;
    }
    if (typeof message !== "object" || message === null) return;
    if (message.t === "ping") return this.tell(connection, { t: "pong" });
    if (message.t === "hello") return this.seat(connection, message);
    const seat = this.seatOf(connection);
    if (seat < 0) return;
    if (message.t === "cmd") {
      if (guard.commands < 1) return;
      guard.commands -= 1;
    }
    this.obey(seat, message);
  }

  private seat(connection: Connection, hello: Extract<ToRelay, { t: "hello" }>): void {
    if (this.seatOf(connection) >= 0) return;
    const token = typeof hello.token === "string" ? hello.token.slice(0, 64) : "";
    const version = typeof hello.version === "string" ? hello.version.slice(0, 64) : "";
    const known = token.length >= 16 ? this.players.findIndex((p) => p.token === token) : -1;
    if (this.players.length > 0 && version !== this.version) return this.refuse(connection, "version");

    if (known >= 0) {
      const player = this.players[known]!;
      const old = player.connection;
      player.connection = connection;
      if (old) {
        this.guards.delete(old);
        this.tell(old, { t: "no", reason: "replaced" });
        old.close();
      }
      if (!this.isPlaying) {
        // They may have changed their mind while the connection was down.
        player.isEasy = hello.isEasy === true;
        if (isHeroId(hello.hero)) player.hero = hello.hero;
        return this.tellLobby();
      }
      this.waiting.push({ type: "away", player: known, away: false });
      this.tellMatch(known);
      return this.tellState(known);
    }
    if (this.isPlaying) return this.refuse(connection, "started");
    if (this.players.length >= MAX_PLAYERS) return this.refuse(connection, "full");
    this.version = version;
    this.players.push({ name: cleanName(hello.name), token, connection, isEasy: hello.isEasy === true, hero: isHeroId(hello.hero) ? hello.hero : "warden" });
    this.tellLobby();
  }

  private obey(seat: number, message: ToRelay): void {
    switch (message.t) {
      case "map":
        if (this.isPlaying || !isMapId(message.map)) return;
        this.map = message.map;
        return this.tellLobby();
      case "easy":
        if (this.isPlaying) return;
        this.players[seat]!.isEasy = message.isEasy === true;
        return this.tellLobby();
      case "hero":
        if (this.isPlaying || !isHeroId(message.hero)) return;
        this.players[seat]!.hero = message.hero;
        return this.tellLobby();
      case "weather":
        if (this.isPlaying) return;
        this.weather = message.isOn === true;
        return this.tellLobby();
      case "start":
        if (!this.isPlaying && this.players.length > 1 && this.players.every((p) => p.connection)) this.start();
        return;
      case "cmd": {
        const command = this.isPlaying ? cleanCommand(message.c, seat) : null;
        if (command && this.waiting.length < 200) this.waiting.push(command);
        return;
      }
      case "speed":
        if (!this.isPlaying || !SPEEDS.includes(message.speed)) return;
        this.speed = message.speed;
        return this.tellState(seat);
      case "pause":
        if (!this.isPlaying) return;
        this.paused = message.paused === true;
        return this.tellState(seat);
      case "check":
        if (this.isPlaying && message.match === this.matchId) this.compare(seat, message.n, message.f);
        return;
      case "over":
        if (!this.isPlaying || message.match !== this.matchId) return;
        if (this.over.size === 0) this.overSince = this.now();
        this.over.add(seat);
        this.endIfSeen();
    }
  }

  /** Back to the lobby once everyone has seen the end, or has been gone too long to see it. */
  private endIfSeen(): void {
    if (!this.isPlaying || this.over.size === 0) return;
    const isLate = this.now() - this.overSince >= FAREWELL_MS;
    if (!this.players.every((p, i) => this.over.has(i) || (!p.connection && isLate))) return;
    this.isPlaying = false;
    this.players = this.players.filter((p) => p.connection);
    if (this.players.length === 0) this.version = "";
    this.tellLobby();
  }

  private start(): void {
    this.isPlaying = true;
    this.matchId += 1;
    this.seed = Math.floor(Math.random() * 2 ** 31);
    this.log = [];
    this.next = 0;
    this.waiting = [];
    this.speed = 1;
    this.paused = false;
    this.over.clear();
    this.checks.clear();
    this.resyncs = 0;
    this.players.forEach((_, seat) => this.tellMatch(seat));
  }

  /** Call this every TURN_MS / 2. At normal speed every second call makes a turn, and at triple speed three turns come in every two calls. */
  pulse(): void {
    const now = this.now();
    for (const [connection, guard] of [...this.guards]) {
      if (now - guard.lastHeard < SILENCE_MS) continue;
      connection.close();
      this.close(connection);
    }
    this.endIfSeen();
    this.beat += 1;
    if (!this.isPlaying || this.paused) return;
    const due = Math.floor((this.beat * this.speed) / 2) - Math.floor(((this.beat - 1) * this.speed) / 2);
    for (let i = 0; i < due; i++) this.turn();
  }

  private turn(): void {
    if (this.next >= MAX_TURNS || !this.players.some((p) => p.connection)) return;
    const n = this.next++;
    const c = this.waiting;
    this.waiting = [];
    if (c.length > 0) this.log.push({ n, c });
    this.tellAll(c.length > 0 ? { t: "turn", n, c } : { t: "turn", n });
  }

  /** With the same turns, everyone must get the same fingerprint. */
  private compare(seat: number, n: unknown, f: unknown): void {
    if (!Number.isSafeInteger(n) || !Number.isSafeInteger(f) || (n as number) > this.next || (n as number) < this.next - CHECK_WINDOW) return;
    let reports = this.checks.get(n as number);
    if (!reports) this.checks.set(n as number, (reports = new Map()));
    reports.set(seat, f as number);
    if (new Set(reports.values()).size > 1) {
      this.checks.clear();
      const now = this.now();
      if (this.resyncs >= MAX_RESYNCS || (this.resyncs > 0 && now - this.lastResync < RESYNC_PAUSE_MS)) return;
      this.resyncs += 1;
      this.lastResync = now;
      this.tellAll({ t: "resync", log: this.log, next: this.next });
    }
    for (const old of [...this.checks.keys()]) if (this.checks.size > 20) this.checks.delete(old);
  }

  // ── Talking back ───────────────────────────────────────────────────────────

  private seatOf(connection: Connection): number {
    return this.players.findIndex((p) => p.connection === connection);
  }

  private get seats(): Seat[] {
    return this.players.map((p) => ({ name: p.name, isHere: p.connection !== null, isEasy: p.isEasy, hero: p.hero }));
  }

  private tell(connection: Connection, message: FromRelay): void {
    try {
      connection.send(JSON.stringify(message));
    } catch { /* already gone; its close event follows */ }
  }

  private tellAll(message: FromRelay): void {
    for (const player of this.players) if (player.connection) this.tell(player.connection, message);
  }

  private refuse(connection: Connection, reason: Extract<FromRelay, { t: "no" }>["reason"]): void {
    this.tell(connection, { t: "no", reason });
    connection.close();
    this.close(connection);
  }

  private tellLobby(): void {
    this.players.forEach((player, you) => {
      if (player.connection) this.tell(player.connection, { t: "lobby", you, seats: this.seats, map: this.map, weather: this.weather });
    });
  }

  private tellMatch(you: number): void {
    const { connection } = this.players[you]!;
    if (!connection) return;
    this.tell(connection, {
      t: "match", you, seats: this.seats, match: { id: this.matchId, map: this.map, players: this.players.length, easy: this.players.map((p) => p.isEasy), heroes: this.players.map((p) => p.hero), seed: this.seed, weather: this.weather },
      log: this.log, next: this.next, speed: this.speed, paused: this.paused,
    });
  }

  private tellState(by: number): void {
    this.tellAll({ t: "state", seats: this.seats, speed: this.speed, paused: this.paused, by });
  }
}

/** Copies only the fields we know, and signs it with the sender's own seat. */
export function cleanCommand(value: unknown, player: number): Command | null {
  if (typeof value !== "object" || value === null) return null;
  const { type, kind, x, y, id, to, amount, path, level } = value as Record<string, unknown>;
  const whole = (n: unknown): n is number => Number.isSafeInteger(n);
  switch (type) {
    case "build": {
      const known = TOWER_KINDS.find((k) => k === kind);
      return known && whole(x) && whole(y) ? { type, player, kind: known, x, y } : null;
    }
    case "upgrade": {
      if (!whole(id)) return null;
      const known = TOWER_KINDS.flatMap((k) => TOWERS[k].paths).find((p) => p.id === path)?.id;
      return known ? { type, player, id, path: known } : { type, player, id };
    }
    case "relic": {
      const known = RELIC_IDS.find((r) => r === id);
      return known ? { type, player, id: known } : null;
    }
    case "sell":
    case "help":
      return whole(id) ? { type, player, id } : null;
    case "train":
      return whole(level) ? { type, player, level } : null;
    case "move":
    case "power":
      return whole(x) && whole(y) ? { type, player, x, y } : null;
    case "callWave":
      return { type, player };
    case "give":
      return whole(to) && whole(amount) ? { type, player, to, amount } : null;
    default:
      return null; // "away" too: only the relay itself may say that
  }
}
