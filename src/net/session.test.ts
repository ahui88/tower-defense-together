import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Room, cleanCommand, type Connection } from "../../relay/room";
import { serpentine } from "../bots/bots";
import { replay } from "../sim/match";
import { cleanName, isCode, readCode, showCode, type RefusalReason } from "./protocol";
import { Session, type Socket } from "./session";

/** A pretend network between one room and its players, with delay and cable cutting. */
class Net {
  room = new Room(() => Date.now());
  cables: { cut(): void }[] = [];
  constructor(private readonly delay: () => number) {
    setInterval(() => this.room.pulse(), 50);
  }
  socket = (): Socket => {
    const socket: Socket = { send: () => {}, close: () => cut(), onopen: null, onmessage: null, onclose: null };
    let isOpen = true;
    let upAt = 0;
    let downAt = 0;
    const connection: Connection = {
      send: (data) => {
        // Messages never overtake each other, like on a real connection.
        downAt = Math.max(downAt, Date.now() + this.delay());
        setTimeout(() => isOpen && socket.onmessage?.({ data }), downAt - Date.now());
      },
      close: () => setTimeout(cut, this.delay()),
    };
    const cut = () => {
      if (!isOpen) return;
      isOpen = false;
      this.room.close(connection);
      socket.onclose?.();
    };
    socket.send = (text) => {
      upAt = Math.max(upAt, Date.now() + this.delay());
      setTimeout(() => isOpen && this.room.hear(connection, text), upAt - Date.now());
    };
    setTimeout(() => {
      this.room.open(connection);
      socket.onopen?.();
    }, this.delay());
    this.cables.push({ cut });
    return socket;
  };
}

function join(net: Net, name: string, version = "1", isEasy = false) {
  const seen = { refused: null as RefusalReason | null, resyncs: 0, lobbies: 0 };
  const session = new Session(net.socket, { name, token: `${name}-secret-secret-secret`, version, isEasy, hero: "warden" }, {
    onLobby: () => (seen.lobbies += 1), onMatch: () => {}, onState: () => {}, onConnection: () => {},
    onRefused: (reason) => (seen.refused = reason), onResync: () => (seen.resyncs += 1),
  });
  return { session, seen };
}

type Friend = ReturnType<typeof join>;

/** Lets time pass, with each player's screen drawing at its own rate. */
function pass(ms: number, friends: Friend[], onFrame?: (elapsed: number) => void): void {
  for (let t = 0; t < ms; t += 20) {
    vi.advanceTimersByTime(20);
    friends.forEach((f, i) => {
      if ((t / 20) % (i + 1) === 0) f.session.advance(0.02 * (i + 1), () => {});
    });
    onFrame?.(t);
  }
}

function startTwo(delay: () => number = () => 40): { net: Net; a: Friend; b: Friend } {
  const net = new Net(delay);
  const a = join(net, "Ann");
  pass(200, [a]);
  const b = join(net, "Ben");
  pass(300, [a, b]);
  a.session.tell({ t: "map", map: "open" });
  a.session.tell({ t: "start" });
  pass(500, [a, b]);
  return { net, a, b };
}

/** Both players build and call waves like bots, through the network. */
function shop(friends: Friend[]): () => void {
  const plan = serpentine(3, ["cannon", "ice", "storm", "fire"]);
  let frame = 0;
  return () => {
    if (++frame % 25) return;
    for (const { session } of friends) {
      const { sim } = session.match!;
      if (!session.isConnected || sim.isOver) continue;
      const wish = plan(sim, session.you);
      if (wish) session.command(wish);
      else if (!sim.whyNotCall(session.you) && sim.phase === "ready") session.command({ type: "callWave", player: 0 });
    }
  };
}

/** Plays both to the same tick, then compares. */
function settle(friends: Friend[]): void {
  friends[0]!.session.tell({ t: "pause", paused: true });
  pass(3000, friends);
  const [a, b] = friends.map((f) => f.session.match!.sim);
  expect(a!.tick).toBe(b!.tick);
  expect(a!.fingerprint()).toBe(b!.fingerprint());
}

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe("two players", { timeout: 60_000 }, () => {
  it("meet in the lobby and start on the chosen map", () => {
    const { a, b } = startTwo();
    expect(a.session.seats.map((s) => s.name)).toEqual(["Ann", "Ben"]);
    expect([a.session.you, b.session.you]).toEqual([0, 1]);
    expect(b.session.match!.setup).toEqual({ map: "open", players: 2, easy: [false, false], heroes: ["warden", "warden"], seed: expect.any(Number), weather: false });
    expect(a.session.match!.setup.seed).toBe(b.session.match!.setup.seed);
  });

  it("stay the same through a bad connection", () => {
    let n = 7;
    const { a, b } = startTwo(() => 20 + ((n = (n * 1103515245 + 12345) & 0x7fffffff) % 400));
    pass(120_000, [a, b], shop([a, b]));
    expect(a.session.match!.sim.wave).toBeGreaterThan(1);
    expect(a.session.match!.sim.towers.length).toBeGreaterThan(10);
    settle([a, b]);
    expect(a.seen.resyncs + b.seen.resyncs).toBe(0);
  });

  it("carries on after someone drops out and comes back", () => {
    const { net, a, b } = startTwo();
    pass(20_000, [a, b], shop([a, b]));
    net.cables[1]!.cut();
    const lost = b.session.match;
    let wasAway = false;
    pass(2000, [a, b], () => (wasAway ||= a.session.match!.sim.away[1]!));
    expect(wasAway).toBe(true);
    pass(20_000, [a, b], shop([a, b]));
    expect(a.session.match!.sim.away).toEqual([false, false]);
    expect(b.session.match).toBe(lost); // it went on where it was
    settle([a, b]);
  });

  it("each choose Normal or Easy before the match, and keep it after rejoining", () => {
    const net = new Net(() => 40);
    const a = join(net, "Ann");
    const b = join(net, "Ben", "1", true); // chose it earlier
    pass(300, [a, b]);
    expect(a.session.seats.map((s) => s.isEasy)).toEqual([false, true]);
    b.session.tell({ t: "easy", isEasy: false });
    pass(300, [a, b]);
    expect(a.session.seats.map((s) => s.isEasy)).toEqual([false, false]);
    for (let i = 0; i < 41; i++) { // clicking like mad
      b.session.tell({ t: "easy", isEasy: i % 2 === 0 });
      pass(100, [a, b]);
    }
    expect(b.seen.refused).toBeNull();
    pass(300, [a, b]);
    expect(a.session.seats.map((s) => s.isEasy)).toEqual([false, true]);
    a.session.tell({ t: "start" });
    pass(500, [a, b]);
    a.session.tell({ t: "easy", isEasy: true }); // too late
    pass(20_000, [a, b], shop([a, b]));
    b.session.close();
    pass(1000, [a]);
    const again = join(net, "Ben");
    pass(3000, [a, again]);
    for (const { session } of [a, again]) expect(session.match!.setup.easy).toEqual([false, true]);
    settle([a, again]);
    expect(a.seen.resyncs + again.seen.resyncs).toBe(0);
  });

  it("lets someone back in with an empty browser", () => {
    const { net, a, b } = startTwo();
    pass(30_000, [a, b], shop([a, b]));
    b.session.close();
    pass(5000, [a]);
    const again = join(net, "Ben");
    pass(2000, [a, again]);
    expect(again.session.you).toBe(1);
    settle([a, again]);
    const { log, sim, setup } = again.session.match!;
    expect(replay(log, sim.tick, setup).fingerprint()).toBe(sim.fingerprint());
  });

  it("notices when two computers disagree, and repairs it", () => {
    const { a, b } = startTwo();
    pass(8000, [a, b], shop([a, b]));
    b.session.match!.sim.gold[0]! += 1;
    pass(8000, [a, b], shop([a, b]));
    expect(b.seen.resyncs).toBe(1);
    settle([a, b]);
  });

  it.each([[2, 200], [3, 300]])("play at %d× speed, in step", (speed, ticks) => {
    const { a, b } = startTwo();
    a.session.tell({ t: "speed", speed });
    pass(1000, [a, b], shop([a, b]));
    const before = b.session.match!.sim.tick;
    pass(5000, [a, b], shop([a, b]));
    expect(Math.abs(b.session.match!.sim.tick - before - ticks)).toBeLessThan(12);
    a.session.tell({ t: "speed", speed: 4 }); // not one of ours
    pass(500, [a, b]);
    expect(a.session.speed).toBe(speed);
    settle([a, b]);
    expect(a.seen.resyncs + b.seen.resyncs).toBe(0);
  });

  it("share pause and speed", () => {
    const { a, b } = startTwo();
    b.session.tell({ t: "speed", speed: 2 });
    pass(1000, [a, b]);
    const before = a.session.match!.sim.tick;
    pass(5000, [a, b]);
    expect(a.session.match!.sim.tick - before).toBeGreaterThan(190);
    b.session.tell({ t: "pause", paused: true });
    pass(1000, [a, b]);
    expect(a.session.paused).toBe(true);
    const held = a.session.match!.sim.tick;
    pass(3000, [a, b]);
    expect(a.session.match!.sim.tick).toBe(held);
  });
});

describe("long and unlucky matches", { timeout: 60_000 }, () => {
  /** Ends the match on every computer, as the rules would. */
  const lose = (...friends: Friend[]) => friends.forEach((f) => (f.session.match!.sim.lives = 1));
  const callBoth = ({ a, b }: { a: Friend; b: Friend }) => {
    a.session.command({ type: "callWave", player: 0 });
    b.session.command({ type: "callWave", player: 1 });
  };

  it("lets you back in after 20 minutes", () => {
    const { net, a, b } = startTwo();
    b.session.close();
    pass(20 * 60_000, [a]);
    const again = join(net, "Ben");
    pass(3000, [a, again]);
    expect(again.seen.refused).toBeNull();
    expect(again.session.behind).toBeLessThan(20);
    settle([a, again]);
  });

  it("frees the room when a friend closes the tab before the end", () => {
    const game = startTwo();
    const { net, a, b } = game;
    callBoth(game);
    pass(1000, [a, b]);
    lose(a);
    pass(40_000, [a]); // b's screen stands still, so b hasn't seen the end
    expect(a.session.match!.sim.isOver).toBe(true);
    b.session.close();
    pass(25_000, [a]);
    const c = join(net, "Cat");
    pass(500, [a, c]);
    expect(c.seen.refused).toBeNull();
    expect(a.session.seats).toHaveLength(2);
  });

  it("shows the end to someone who was cut off at that moment, then frees the room", () => {
    const game = startTwo();
    const { net, a, b } = game;
    callBoth(game);
    pass(1000, [a, b]);
    lose(a, b);
    let isCut = false;
    pass(60_000, [a, b], () => {
      if (isCut || !a.session.match!.sim.isOver) return;
      isCut = true;
      net.cables.forEach((cable) => cable.cut());
    });
    expect(isCut).toBe(true);
    expect([a, b].map((f) => f.session.match!.sim.isOver)).toEqual([true, true]);
    const { lobbies } = a.seen;
    expect(lobbies).toBeGreaterThan(2); // back in the lobby
    a.session.tell({ t: "start" });
    pass(1000, [a, b]);
    expect(b.session.match!.sim.isOver).toBe(false);
  });
});

describe("the door", () => {
  it("turns away a third player, an old version and a latecomer", () => {
    const net = new Net(() => 10);
    const a = join(net, "Ann");
    pass(100, [a]);
    const old = join(net, "Old", "0");
    pass(200, [a]);
    expect(old.seen.refused).toBe("version");
    const b = join(net, "Ben");
    pass(200, [a, b]);
    const third = join(net, "Cat");
    pass(200, [a, b]);
    expect(third.seen.refused).toBe("full");
    a.session.tell({ t: "start" });
    pass(200, [a, b]);
    const late = join(net, "Dan");
    pass(200, [a, b]);
    expect(late.seen.refused).toBe("started");
  });

  it("copies only known fields, and never trusts who you say you are", () => {
    expect(cleanCommand({ type: "sell", player: 0, id: 3, extra: "x" }, 1)).toEqual({ type: "sell", player: 1, id: 3 });
    expect(cleanCommand({ type: "upgrade", id: 3, path: "volley" }, 1)).toEqual({ type: "upgrade", player: 1, id: 3, path: "volley" });
    expect(cleanCommand({ type: "move", player: 0, x: 3, y: 4, extra: "x" }, 1)).toEqual({ type: "move", player: 1, x: 3, y: 4 });
    expect(cleanCommand({ type: "move", x: 3.5, y: 4 }, 1)).toBeNull();
    expect(cleanCommand({ type: "help", player: 0, id: 3, extra: "x" }, 1)).toEqual({ type: "help", player: 1, id: 3 });
    expect(cleanCommand({ type: "relic", id: "horn" }, 1)).toEqual({ type: "relic", player: 1, id: "horn" });
    expect(cleanCommand({ type: "relic", id: "toString" }, 1)).toBeNull();
    expect(cleanCommand({ type: "upgrade", id: 3, path: { evil: 1 } }, 1)).toEqual({ type: "upgrade", player: 1, id: 3 });
    for (const bad of [null, 5, {}, { type: "away", away: true }, { type: "build", kind: "castle", x: 1, y: 1 },
      { type: "build", kind: "bolt", x: 1.5, y: 1 }, { type: "give", to: "0", amount: 5 }]) {
      expect(cleanCommand(bad, 0)).toBeNull();
    }
  });

  it("survives garbage and floods", () => {
    const room = new Room(() => 0);
    let isClosed = false;
    const connection: Connection = { send: () => {}, close: () => (isClosed = true) };
    room.open(connection);
    for (const junk of ["", "{", "null", "[]", '{"t":"cmd"}', '{"t":"hello"}',
      '{"t":"hello","version":{"toString":1,"valueOf":1},"name":{"toString":1}}', "x".repeat(9999), 7]) room.hear(connection, junk);
    expect(isClosed).toBe(false);
    for (let i = 0; i < 200; i++) room.hear(connection, '{"t":"ping"}');
    expect(isClosed).toBe(true);
    expect(room.isEmpty).toBe(true);
  });

  it("doesn't let a liar make a friend replay all the time, or fill the log", () => {
    let now = 0;
    const room = new Room(() => now);
    const heard: string[] = [];
    const [a, b] = ["a", "b"].map((id): Connection => {
      const connection: Connection = { send: (text) => heard.push(id + text), close: () => {} };
      room.open(connection);
      room.hear(connection, JSON.stringify({ t: "hello", name: id, token: id.repeat(20), version: "1" }));
      return connection;
    });
    room.hear(a!, '{"t":"start"}');
    for (let i = 0; i < 1200; i++) {
      now += 50;
      room.pulse();
      if (i % 20 === 0) for (const [f, c] of [[1, a!], [2, b!]] as const) room.hear(c, `{"t":"check","match":1,"n":${i / 2},"f":${f}}`);
      room.hear(b!, '{"t":"cmd","c":{"type":"sell","id":1}}');
    }
    expect(heard.filter((text) => text.startsWith('a{"t":"resync"')).length).toBeLessThanOrEqual(5);
    expect(heard.filter((text) => text.startsWith("a") && text.includes('"sell"')).length).toBeLessThan(400);
  });

  it("cleans names and checks codes", () => {
    expect(cleanName("  Ann\n\u200b\u0000 B  ")).toBe("Ann B");
    expect(cleanName(undefined)).toBe("Player");
    expect(cleanName("x".repeat(99))).toHaveLength(16);
    expect(isCode("ABCD2345")).toBe(true);
    expect(isCode("ABCD234O")).toBe(false);
    expect(isCode("abcd2345")).toBe(false);
    for (const typed of ["ABCD2345", " abcd-2345 ", "abcd 2345", "https://example.com/game/#room=ABCD2345", showCode("ABCD2345")]) expect(readCode(typed)).toBe("ABCD2345");
    for (const typed of ["", "ABCD", "ABCD-234O", "ABCD23456"]) expect(readCode(typed)).toBeNull();
  });
});
