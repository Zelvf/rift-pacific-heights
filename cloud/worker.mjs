import { Rankings } from "./rankings.mjs";
import { Bank } from "./bank.mjs";
import { verifyLogin } from "./auth.mjs";
import { DurableObject } from "cloudflare:workers";
import { createArena, applyInput } from "../arena.mjs";
export default {
  fetch(request, env) {
    const url = new URL(request.url);
    if (env.PAID && url.pathname === "/health")
      return env.ROOMS.getByName("mainnet").fetch(request);
    if (url.pathname === "/health")
      return Response.json({ game: "PvP", mode: "free" });
    const match = url.pathname.match(/^\/play\/([a-z0-9-]{1,48})$/);
    if (!match || (env.PAID && match[1] !== "mainnet"))
      return new Response("Unknown room", { status: 404 });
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
    if (env.PAID) {
      this.bank = new Bank(ctx, env);
      this.rankings = new Rankings(ctx.storage.sql);
    }
    const settle = this.bank
      ? (ticket, to, reason) => {
          const credited = this.bank.award(ticket, to, reason);
          if (credited) this.rankings.invalidate();
          return credited;
        }
      : undefined;
    this.arena = createArena(send, settle, this.bank?.locks, 48);
    this.last = 0;
    this.timer = null;
    this.counter = 0;
  }
  async alarm() {
    await this.bank?.alarm();
  }
  async fetch(request) {
    const bank = this.bank;
    if (bank && new URL(request.url).pathname === "/health") {
      if (!this.health || Date.now() > this.health.until) {
        let status = "ready";
        try {
          await bank.ready();
        } catch (e) {
          status = [
            "Entry paused",
            "Escrow reserve below minimum",
            "Solana RPC unavailable",
            "Solana request failed",
            "Vault not configured",
            "Settlement review pending",
          ].includes(e.message)
            ? e.message
            : "Unavailable";
        }
        this.health = { until: Date.now() + 15000, status };
      }
      return Response.json(
        {
          game: "PvP",
          mode: "mainnet",
          escrow: bank.address,
          status: this.health.status,
        },
        { headers: { "Cache-Control": "no-store" } },
      );
    }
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
    p.nonceTime = Date.now();
    send(p, {
      nonce: p.nonce,
      authVersion: 2,
      walletBalance: !!bank,
      id: p.id,
      face: p.face,
      color: p.color,
      free: !bank,
      escrow: bank?.address,
      clock: Date.now() / 1000,
    });
    const drop = () => {
      if (!this.players.delete(p)) return;
      this.arena.leave(p);
      if (!this.players.size && !bank) {
        clearInterval(this.timer);
        this.timer = null;
        this.arena = createArena(send, this.bank?.award, this.bank?.locks, 48);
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
      if (!this.players.has(p)) return;
      let m;
      try {
        m = JSON.parse(event.data);
      } catch {
        return;
      }
      if (!m || typeof m !== "object") return;
      const arena = this.arena;
      if (
        bank &&
        m.type === "playerBalance" &&
        p.identity &&
        !p.room &&
        Number.isSafeInteger(m.request)
      ) {
        const owner = p.identity;
        if (
          !p.balanceRead ||
          p.balanceRead.owner !== owner ||
          p.balanceRead.until < Date.now()
        ) {
          if (p.balanceLimit > Date.now())
            return send(p, { balanceId: m.request, owner, lamports: null });
          p.balanceLimit = Date.now() + 800;
          p.balanceRead = {
            owner,
            until: Date.now() + 2500,
            value: bank
              .check()
              .then(() => bank.playerBalance(owner))
              .catch(() => null),
          };
        }
        const lamports = await p.balanceRead.value;
        if (p.identity === owner)
          send(p, { balanceId: m.request, owner, lamports });
        return;
      }
      if (p.pending) return;
      if (m.type === "challenge" && !p.room && !p.ticket) {
        if (
          Number.isSafeInteger(m.request) ||
          Date.now() - p.nonceTime > 180000
        ) {
          p.nonce = crypto.randomUUID();
          p.nonceTime = Date.now();
          send(p, { nonce: p.nonce, challenge: m.request });
        }
        return;
      }
      if (bank && (p.room || p.ticket) && !["input", "leave"].includes(m.type))
        return;
      if (bank && m.type === "balance") {
        send(p, { history: bank.history(p.identity) });
        return;
      }
      if (m.type === "logout") {
        p.quote = null;
        p.identity = null;
        return;
      }
      if (m.type === "login") {
        if (p.lastLogin > Date.now())
          return send(p, {
            login: false,
            nonce: p.nonce,
            request: m.request,
            reason: "retry",
          });
        p.lastLogin = Date.now() + 1500;
        p.pending = true;
        p.identity = null;
        p.quote = null;
        const old = p.nonce;
        const valid = Date.now() - p.nonceTime < 300000;
        p.nonce = crypto.randomUUID();
        p.nonceTime = Date.now();
        const ok =
          valid &&
          m.address !== bank?.address &&
          (await verifyLogin(site, old, m.address, m.signature));
        if (ok) {
          p.identity = m.address;
          p.lastLogin = 0;
        }
        p.pending = false;
        send(p, {
          login: ok,
          nonce: p.nonce,
          request: m.request,
          reason: ok
            ? undefined
            : !valid
              ? "expired"
              : m.address === bank?.address
                ? "escrow"
                : "signature",
        });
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
      if (bank && m.type !== "practice") {
        if (!["offer", "pay"].includes(m.type)) return;
        if (!p.identity)
          return send(p, { error: "Sign in with your wallet first." });
        if (p.ticket || arena.queue.includes(p)) return;
        p.pending = true;
        try {
          bank.assertOpen();
          if (m.type === "offer") {
            p.quote = null;
            if (p.cool > Date.now())
              throw Error("Please wait before retrying.");
            p.cool = Date.now() + 5000;
            if (bank.locks.size >= 16) throw Error("City full.");
            p.name =
              String(m.name || "Scout")
                .replace(/[^a-zA-Z0-9_-]/g, "")
                .slice(0, 14) || "Scout";
            p.quote = await bank.quote(
              p.identity,
              undefined,
              true,
              m.version === 0 ? 0 : "legacy",
              m.fixedBudget === true,
            );
            send(p, {
              quoteId: p.quote.id,
              version: p.quote.version,
              fixedBudget: p.quote.fixedBudget,
              blockhash: p.quote.blockhash,
              lamports: p.quote.balance,
              until: p.quote.until,
              serverNow: Date.now(),
            });
          } else {
            const q = p.quote;
            p.quote = null;
            if (!q || q.owner !== p.identity || bank.locks.size >= 16)
              throw Error("Request a fresh entry.");
            p.pub = p.identity;
            p.ticket = await bank.accept(
              q,
              m.signature,
              () => this.players.has(p) && ws.readyState === 1,
            );
            if (!this.players.has(p) || ws.readyState !== 1)
              return arena.leave(p);
            arena.enqueue(p);
            try {
              this.rankings.recordName(p.pub, p.name);
            } catch {
              console.warn("Callsign update unavailable");
            }
            send(p, { status: "Queued", entry: p.ticket.entry });
          }
        } catch (e) {
          send(p, {
            error:
              /^(Insufficient SOL|Escrow reserve|Entry |City full|Please wait|Request a fresh|Settlement review|Solana RPC)/.test(
                e.message,
              )
                ? e.message
                : "Paid entry unavailable. Check wallet history.",
          });
        } finally {
          p.pending = false;
        }
        return;
      }
      p.quote = null;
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
        if (bank && !this.players.size) {
          clearInterval(this.timer);
          this.timer = null;
          return;
        }
        const now = Date.now();
        if (now - this.last >= 1000) {
          this.last = now;
          for (const player of this.players) {
            player.tokens = 100;
            if (!player.room) {
              if (
                this.rankings &&
                (player.rankRevision !== this.rankings.revision ||
                  player.rankIdentity !== player.identity)
              ) {
                try {
                  send(player, {
                    standings: this.rankings.snapshot(player.identity),
                  });
                  player.rankRevision = this.rankings.revision;
                  player.rankIdentity = player.identity;
                } catch {
                  console.warn("Leaderboard temporarily unavailable");
                }
              }
              send(player, {
                history:
                  bank &&
                  player.identity &&
                  (!(player.nextHistory > now) ||
                    player.lastIdentity !== player.identity)
                    ? ((player.nextHistory = now + 5000),
                      (player.lastIdentity = player.identity),
                      bank.history(player.identity))
                    : undefined,
                queue: this.arena.queue.map((q) => q.name),
                active: this.arena.live?.players.length || 0,
                limit: 16,
              });
            }
          }
        }
      }, 1000 / 30);
    return new Response(null, { status: 101, webSocket: client });
  }
}
