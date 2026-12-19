import bs58 from "bs58";
import { DurableObject } from "cloudflare:workers";
import { createArena, applyInput } from "../arena.mjs";
export default {
  fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/health")
      return Response.json({ game: "PvP", mode: "free" });
    const match = url.pathname.match(/^\/play\/([a-z0-9-]{1,48})$/);
    if (!match) return new Response("Unknown room", { status: 404 });
    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket")
      return new Response("WebSocket required", { status: 426 });
    if (request.headers.get("Origin") !== url.origin)
      return new Response("Wrong origin", { status: 403 });
    return env.ROOMS.getByName(match[1]).fetch(request);
  },
};
function send(p, m) {
  if (p?.ws?.readyState !== 1) return;
  try {
    if (m.state) {
      const compact = m.state.map((q) => [
        q.id,
        Math.round(q.x * 100),
        Math.round(q.y * 100),
        Math.round(q.z * 100),
        Math.round(q.a * 1000),
        q.hp,
        q.ammo,
        q.kills,
        q.face,
        q.color,
        q.roof,
        q.serial,
        q.shield,
        +q.climbing + 2 * q.sniper + 4 * q.loading + 8 * q.shot,
        q.name,
      ]);
      p.ws.send(
        JSON.stringify({
          compact,
          broken: m.broken,
          clock: m.clock,
          practice: m.practice,
        }),
      );
    } else p.ws.send(JSON.stringify(m));
  } catch {
    p.ws.close(1011, "Disconnected");
  }
}
export class CityRoom extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.players = new Set();
    this.arena = createArena(send, undefined, undefined, 48);
    this.last = 0;
    this.timer = null;
    this.counter = 0;
  }
  fetch(request) {
    if (this.players.size >= 32)
      return new Response("Room full", { status: 429 });
    const site = request.headers.get("Origin");
    const [client, ws] = Object.values(new WebSocketPair());
    ws.accept();
    const p = {
      ws,
      id: ++this.counter,
      name: "Scout",
      face: Math.floor(Math.random() * 10),
      color: Math.floor(Math.random() * 10),
      tokens: 100,
    };
    this.players.add(p);
    p.nonce = crypto.randomUUID();
    send(p, {
      nonce: p.nonce,
      id: p.id,
      face: p.face,
      color: p.color,
      free: true,
      clock: Date.now() / 1000,
    });
    const drop = () => {
      if (!this.players.delete(p)) return;
      this.arena.leave(p);
      if (!this.players.size) {
        clearInterval(this.timer);
        this.timer = null;
        this.arena = createArena(send, undefined, undefined, 48);
      }
    };
    ws.addEventListener("close", drop);
    ws.addEventListener("error", drop);
    ws.addEventListener("message", async (event) => {
      if (
        typeof event.data !== "string" ||
        event.data.length > 600 ||
        --p.tokens < 0
      ) {
        ws.close(1008, "Invalid input");
        drop();
        return;
      }
      let m;
      try {
        m = JSON.parse(event.data);
      } catch {
        return;
      }
      if (!m || typeof m !== "object") return;
      const arena = this.arena;
      if (m.type === "logout") {
        p.identity = null;
        return;
      }
      if (m.type === "login") {
        let ok = false;
        const old = p.nonce;
        p.nonce = crypto.randomUUID();
        try {
          const text =
            site +
            " requests a PvP sign-in.\nWallet: " +
            m.address +
            "\nThis does not authorize a transaction.\nNonce: " +
            old;
          const pub = await crypto.subtle.importKey(
            "raw",
            bs58.decode(m.address),
            "Ed25519",
            false,
            ["verify"],
          );
          ok = await crypto.subtle.verify(
            "Ed25519",
            pub,
            bs58.decode(m.signature),
            new TextEncoder().encode(text),
          );
          if (ok) p.identity = m.address;
        } catch (e) {
          console.error(e.name);
        }
        send(p, { login: ok, nonce: p.nonce });
        return;
      }
      if (m.type === "leave") {
        arena.leave(p);
        if (!p.room) send(p, { status: "Lobby" });
        return;
      }
      if (p.room) {
        if (m.type === "input") applyInput(p, m);
        return;
      }
      if (arena.queue.includes(p) || !["join", "practice"].includes(m.type))
        return;
      p.name =
        String(m.name || "Scout")
          .replace(/[^a-zA-Z0-9_-]/g, "")
          .slice(0, 14) || "Scout";
      if (m.type === "practice") {
        if ([...this.players].filter((q) => q.room?.practice).length >= 5)
          return send(p, {
            error: "Practice is busy. Join multiplayer or try again shortly.",
          });
        arena.start(
          [
            p,
            ...["Mako", "Nova", "Ember", "Flint", "Raven"].map((name) => ({
              name,
              id: ++this.counter,
              bot: true,
            })),
          ],
          true,
        );
      } else {
        if ((arena.live?.players.length || 0) + arena.queue.length >= 16)
          return send(p, {
            error: "City full. Try again when a player leaves.",
          });
        arena.enqueue(p);
        send(p, { status: "Queued" });
      }
    });
    if (!this.timer)
      this.timer = setInterval(() => {
        this.arena.advance();
        const now = Date.now();
        if (now - this.last >= 1000) {
          this.last = now;
          for (const player of this.players) {
            player.tokens = 100;
            if (!player.room)
              send(player, {
                queue: this.arena.queue.map((q) => q.name),
                active: this.arena.live?.players.length || 0,
                limit: 16,
              });
          }
        }
      }, 1000 / 30);
    return new Response(null, { status: 101, webSocket: client });
  }
}
