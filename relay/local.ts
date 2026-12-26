// LOCAL RELAY: the same rooms on your own computer, for testing. Run `npm run relay`, then
// open http://localhost:5173/?relay=local in two windows.

import { WebSocketServer } from "ws";
import { TURN_MS, isCode } from "../src/net/protocol";
import { Room, type Connection } from "./room";

const port = Number(process.env.PORT ?? 8787);
const rooms = new Map<string, Room>();

new WebSocketServer({ port, host: "127.0.0.1" }).on("connection", (socket, request) => {
  const code = /^\/room\/([^/]+)$/.exec(request.url ?? "")?.[1] ?? "";
  if (!isCode(code)) return socket.close();
  let room = rooms.get(code);
  if (!room) rooms.set(code, (room = new Room()));
  const connection: Connection = { send: (text) => socket.send(text), close: () => socket.close() };
  room.open(connection);
  socket.on("message", (data) => room.hear(connection, String(data)));
  socket.on("close", () => room.close(connection));
  socket.on("error", () => room.close(connection));
});
setInterval(() => rooms.forEach((room) => room.pulse()), TURN_MS / 2);
console.log(`Relay on ws://localhost:${port}`);
