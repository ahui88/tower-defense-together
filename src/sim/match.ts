// MATCH: a simulation plus the list of everything the players did, with the tick
// it happened on. That list is a complete replay. Online, it's also all that has to travel.

import { SOLO, Sim, type Command, type MatchSetup } from "./sim";

export interface LoggedCommand {
  tick: number;
  command: Command;
}

export class Match {
  readonly sim: Sim;
  readonly log: LoggedCommand[] = [];
  private waiting: Command[] = [];

  constructor(readonly setup: MatchSetup = SOLO) {
    this.sim = new Sim(setup);
  }

  /** Takes effect on the next tick. */
  send(command: Command): void {
    this.waiting.push(command);
  }

  step(): void {
    const commands = this.waiting;
    this.waiting = [];
    for (const command of commands) this.log.push({ tick: this.sim.tick, command });
    this.sim.step(commands);
  }
}

/** Plays a recorded match again, up to a tick. */
export function replay(log: readonly LoggedCommand[], untilTick: number, setup: MatchSetup = SOLO): Sim {
  const sim = new Sim(setup);
  let next = 0;
  while (sim.tick < untilTick && !sim.isOver) {
    const commands: Command[] = [];
    while (next < log.length && log[next]!.tick === sim.tick) commands.push(log[next++]!.command);
    sim.step(commands);
  }
  return sim;
}
