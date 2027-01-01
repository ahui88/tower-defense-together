// PROTOCOL: what the game and the relay say to each other. Used by both.
//
// Time online is cut into turns of 2 ticks (a tenth of a second). The relay numbers them and
// puts everyone's commands in one order. Every computer plays the same turns, so every
// computer has the same match, and the list of turns is all a returning player needs.

import type { HeroId } from "../config/gameData";
import type { MapId } from "../config/maps";
import type { Command } from "../sim/sim";

export const TICKS_PER_TURN = 2;
export const TURN_MS = 100;
/** How fast a match can run. The speed button goes through them in this order. */
export const SPEEDS = [1, 2, 3];
/** How often everyone reports a fingerprint, in turns. */
export const CHECK_EVERY = 50;

export interface LoggedTurn {
  n: number;
  c: Command[];
}

export interface Seat {
  name: string;
  isHere: boolean;
  /** Chose weaker enemies for their own gate. */
  isEasy: boolean;
  hero: HeroId;
}

export interface MatchInfo {
  id: number;
  map: MapId;
  players: number;
  easy: boolean[];
  heroes: HeroId[];
  /** Decides which relics are offered. */
  seed: number;
  weather: boolean;
}

export type ToRelay =
  | { t: "hello"; name: string; token: string; version: string; isEasy: boolean; hero: HeroId }
  | { t: "map"; map: MapId }
  | { t: "easy"; isEasy: boolean }
  | { t: "hero"; hero: HeroId }
  /** Whether the weather changes the battle. For everyone, so either of you can switch it. */
  | { t: "weather"; isOn: boolean }
  | { t: "start" }
  | { t: "cmd"; c: Command }
  | { t: "speed"; speed: number }
  | { t: "pause"; paused: boolean }
  | { t: "check"; match: number; n: number; f: number }
  | { t: "over"; match: number }
  | { t: "ping" };

export type RefusalReason = "full" | "version" | "started" | "replaced" | "busy";

export type FromRelay =
  | { t: "lobby"; you: number; seats: Seat[]; map: MapId; weather: boolean }
  /** Everything needed to join or rejoin a match: all turns so far that had commands. */
  | { t: "match"; you: number; seats: Seat[]; match: MatchInfo; log: LoggedTurn[]; next: number; speed: number; paused: boolean }
  | { t: "turn"; n: number; c?: Command[] }
  | { t: "state"; seats: Seat[]; speed: number; paused: boolean; by: number }
  /** Our computers disagreed. Play the match again from the list. */
  | { t: "resync"; log: LoggedTurn[]; next: number }
  | { t: "no"; reason: RefusalReason }
  | { t: "pong" };

/** Room codes: no letters or digits that look alike. */
export const CODE_LETTERS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const CODE_LENGTH = 8;
export const isCode = (text: string) =>
  text.length === CODE_LENGTH && [...text].every((letter) => CODE_LETTERS.includes(letter));

/** What someone typed or pasted: small letters, spaces and dashes are fine, and so is the whole link. */
export function readCode(typed: string): string | null {
  const code = (/#room=(.+)$/.exec(typed.trim())?.[1] ?? typed).toUpperCase().replace(/[^A-Z0-9]/g, "");
  return isCode(code) ? code : null;
}

/** Two groups of four are easier to read out loud. */
export const showCode = (code: string) => `${code.slice(0, 4)}-${code.slice(4)}`;

/** Player names are other people's text: keep them short and free of control characters. */
export const cleanName = (value: unknown) =>
  (typeof value === "string" ? value : "").replace(/[\p{C}\p{Z}]+/gu, " ").trim().slice(0, 16).trim() || "Player";
