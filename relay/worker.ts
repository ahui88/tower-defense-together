// WORKER: the relay on Cloudflare. Each room code gets its own Durable Object: one small
// program that all players of that room are connected to, wherever they are.

import { DurableObject } from "cloudflare:workers";
import { TURN_MS, isCode } from "../src/net/protocol";
import { Room, type Connection } from "./room";

interface Env {
  ROOMS: DurableObjectNamespace<RoomObject>;
  /** Websites that may use this relay, separated by spaces. */
  ALLOWED_ORIGINS: string;
  /** A fingerprint of this relay's code, so publishing can skip a relay that hasn't changed. */
  BUILD?: string;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === "/") return new Response("The relay is running.");
    if (url.pathname === "/build") return new Response(env.BUILD ?? "");
    const code = /^\/room\/([^/]+)$/.exec(url.pathname)?.[1] ?? "";
    if (!isCode(code)) return new Response("No such room", { status: 404 });
    if (request.headers.get("Upgrade") !== "websocket") return new Response("WebSocket only", { status: 426 });
    if (!env.ALLOWED_ORIGINS.split(" ").includes(request.headers.get("Origin") ?? "")) {
      return new Response("Not from this website", { status: 403 });
    }
    return env.ROOMS.get(env.ROOMS.idFromName(code)).fetch(request);
  },
};

export class RoomObject extends DurableObject<Env> {
  private room = new Room();
  private timer: ReturnType<typeof setInterval> | null = null;

  override async fetch(): Promise<Response> {
    const { 0: client, 1: server } = new WebSocketPair();
    server.accept();
    const connection: Connection = {
      send: (text) => server.send(text),
      close: () => server.close(1000),
    };
    this.room.open(connection);
    server.addEventListener("message", (event) => this.room.hear(connection, event.data));
    const gone = () => {
      this.room.close(connection);
      this.rest();
    };
    server.addEventListener("close", gone);
    server.addEventListener("error", gone);
    this.timer ??= setInterval(() => {
      this.room.pulse();
      this.rest();
    }, TURN_MS / 2);
    return new Response(null, { status: 101, webSocket: client });
  }

  /** An empty room stops its clock, so Cloudflare can put it to sleep. */
  private rest(): void {
    if (!this.room.isEmpty || !this.timer) return;
    clearInterval(this.timer);
    this.timer = null;
  }
}
