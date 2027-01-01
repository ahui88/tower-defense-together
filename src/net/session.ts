// SESSION: this computer's side of an online match. It collects numbered turns from the relay
// and feeds them to the match at a steady pace, reconnects by itself, and reports
// fingerprints so drifting apart gets noticed.

import { TICKS_PER_SECOND, type HeroId } from "../config/gameData";
import type { MapId } from "../config/maps";
import { Match } from "../sim/match";
import type { Command } from "../sim/sim";
import {
  CHECK_EVERY, TICKS_PER_TURN, type FromRelay, type LoggedTurn, type MatchInfo, type RefusalReason, type Seat, type ToRelay,
} from "./protocol";

export interface SessionEvents {
  onLobby(): void;
  onMatch(match: Match): void;
  /** Speed, pause, or who's here changed. `by` is the seat that caused it. */
  onState(by: number): void;
  onConnection(isConnected: boolean): void;
  onRefused(reason: RefusalReason): void;
  /** Rebuilt the match after a disagreement. */
  onResync(): void;
}

/** The part of a browser WebSocket we use, so tests can pretend. */
export interface Socket {
  send(text: string): void;
  close(): void;
  onopen: (() => void) | null;
  onmessage: ((event: { data: unknown }) => void) | null;
  onclose: (() => void) | null;
}

const RETRY_MS = [300, 1000, 2000, 4000];
const PING_MS = 4000;
const SILENCE_MS = 10_000;
/** Behind by more than this many ticks: hurry. Two turns of slack hide an uneven connection. */
const COMFORT = 2 * TICKS_PER_TURN;
const FAR_BEHIND = 40;
const TICKS_PER_FRAME = 400;

export class Session {
  you = 0;
  seats: Seat[] = [];
  map: MapId = "switchback";
  weather = false;
  speed = 1;
  paused = false;
  match: Match | null = null;
  isConnected = false;

  private info: MatchInfo | null = null;
  private socket: Socket | null = null;
  private turns: LoggedTurn[] = [];
  /** The next turn we need from the relay, and the ticks left of the turn being played. */
  private nextTurn = 0;
  private ticksLeft = 0;
  private balance = 0;
  private tries = 0;
  private isClosed = false;
  private lastHeard = 0;
  private toldOver = false;
  private timers: ReturnType<typeof setTimeout>[] = [];

  constructor(
    private readonly connect: () => Socket,
    private readonly me: { name: string; token: string; version: string; isEasy: boolean; hero: HeroId },
    private readonly events: SessionEvents,
  ) {
    this.open();
    this.timers.push(setInterval(() => this.keepAlive(), PING_MS));
  }

  close(): void {
    this.isClosed = true;
    this.timers.forEach(clearTimeout);
    this.socket?.close();
  }

  /** A command arrives a moment later, in a turn, for everyone at once. */
  command(c: Command): void {
    this.tell({ t: "cmd", c });
  }

  tell(message: ToRelay): void {
    if (this.isConnected) this.socket?.send(JSON.stringify(message));
  }

  private open(): void {
    const socket = (this.socket = this.connect());
    this.lastHeard = Date.now();
    socket.onopen = () => {
      if (this.socket !== socket) return;
      this.isConnected = true;
      this.tell({ t: "hello", ...this.me });
    };
    socket.onmessage = (event) => {
      if (this.socket !== socket) return;
      this.lastHeard = Date.now();
      this.hear(JSON.parse(String(event.data)) as FromRelay);
    };
    socket.onclose = () => {
      if (this.socket !== socket) return;
      this.socket = null;
      const was = this.isConnected;
      this.isConnected = false;
      if (this.isClosed) return;
      if (was || this.tries === 0) this.events.onConnection(false);
      this.timers.push(setTimeout(() => this.open(), RETRY_MS[Math.min(this.tries++, RETRY_MS.length - 1)]!));
    };
  }

  private keepAlive(): void {
    if (this.socket && Date.now() - this.lastHeard > SILENCE_MS) {
      // Some lost connections never say goodbye.
      const socket = this.socket;
      socket.close();
      socket.onclose?.();
    } else {
      this.tell({ t: "ping" });
    }
  }

  private hear(message: FromRelay): void {
    switch (message.t) {
      case "lobby":
        this.welcome(message.you, message.seats);
        this.map = message.map;
        this.weather = message.weather === true;
        this.info = null;
        return this.events.onLobby();
      case "match": {
        this.welcome(message.you, message.seats);
        this.speed = message.speed;
        this.paused = message.paused;
        const isSame = this.info?.id === message.match.id && this.match !== null;
        this.info = message.match;
        if (!isSame) this.begin();
        this.fill(message.log, message.next);
        this.toldOver = false; // the relay may have missed it while we were gone
        if (!isSame) this.events.onMatch(this.match!);
        return this.events.onState(message.you);
      }
      case "turn":
        // A gap can't happen on one connection; a repeat can, right after rejoining.
        if (message.n !== this.nextTurn) return;
        this.nextTurn += 1;
        this.turns.push({ n: message.n, c: message.c ?? [] });
        return;
      case "state":
        this.seats = message.seats;
        this.speed = message.speed;
        this.paused = message.paused;
        return this.events.onState(message.by);
      case "resync":
        this.begin();
        this.fill(message.log, message.next);
        this.events.onMatch(this.match!);
        this.events.onState(this.you);
        return this.events.onResync();
      case "no":
        this.close();
        return this.events.onRefused(message.reason);
    }
  }

  private welcome(you: number, seats: Seat[]): void {
    this.you = you;
    this.seats = seats;
    if (this.tries > 0) this.events.onConnection(true);
    this.tries = 0;
  }

  private begin(): void {
    const { map, players, easy, heroes, seed, weather } = this.info!;
    this.match = new Match({ map, players, easy, heroes, seed, weather });
    this.turns = [];
    this.nextTurn = 0;
    this.ticksLeft = 0;
    this.balance = 0;
    this.toldOver = false;
  }

  /** Adds the turns we missed. Those that aren't in the log were empty. */
  private fill(log: LoggedTurn[], next: number): void {
    const commands = new Map(log.map((turn) => [turn.n, turn.c]));
    for (; this.nextTurn < next; this.nextTurn++) {
      this.turns.push({ n: this.nextTurn, c: commands.get(this.nextTurn) ?? [] });
    }
  }

  get matchId(): number {
    return this.info?.id ?? 0;
  }

  /** Ticks we have but haven't played yet. */
  get behind(): number {
    return this.turns.length * TICKS_PER_TURN + this.ticksLeft;
  }

  get isCatchingUp(): boolean {
    return this.behind > FAR_BEHIND;
  }

  /**
   * Plays as many ticks as the passed time allows and the relay has sent.
   * @returns how far we are between two ticks, 0 to 1
   */
  advance(seconds: number, onTick: () => void): number {
    if (!this.match) return 0;
    const alpha = this.play(seconds, onTick);
    if (this.match.sim.isOver && !this.toldOver && this.info && this.isConnected) {
      this.toldOver = true;
      this.tell({ t: "over", match: this.info.id });
    }
    return alpha;
  }

  private play(seconds: number, onTick: () => void): number {
    if (this.isCatchingUp) {
      for (let i = 0; i < TICKS_PER_FRAME && this.behind > COMFORT; i++) this.playTick();
      this.balance = 0;
      return 0;
    }
    // Drift gently toward two turns of slack instead of stopping and jumping.
    const pace = this.behind > COMFORT * 2 ? 1.25 : this.behind < COMFORT / 2 ? 0.92 : 1;
    this.balance += seconds * TICKS_PER_SECOND * this.speed * pace;
    while (this.balance >= 1 && this.behind > 0) {
      this.playTick();
      onTick();
      this.balance -= 1;
    }
    this.balance = Math.min(this.balance, 1);
    return this.balance;
  }

  private playTick(): void {
    const match = this.match!;
    if (this.ticksLeft === 0) {
      const turn = this.turns.shift()!;
      // Not for old turns: after a long absence that would be hundreds of reports at once.
      if (this.info && turn.n % CHECK_EVERY === 0 && !match.sim.isOver && !this.isCatchingUp) {
        this.tell({ t: "check", match: this.info.id, n: turn.n, f: match.sim.fingerprint() });
      }
      for (const c of turn.c) match.send(c);
      this.ticksLeft = TICKS_PER_TURN;
    }
    match.step();
    this.ticksLeft -= 1;
  }
}
