import http from "node:http";
import fs from "node:fs";
import { WebSocketServer } from "ws";
import { PublicKey } from "@solana/web3.js";
import { local, rpc, offer, accept, award, history } from "./ledger.mjs";
import { createArena, applyInput } from "./arena.mjs";
import { randomUUID } from "node:crypto";
const pool = process.env.RIFT_VIEWS
  ? (await import("./stream-server.mjs")).pool(
      Number(process.env.RIFT_VIEWS),
      Number(process.env.PORT || 4173),
    )
  : null;
const server = http.createServer((req, res) => {
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self' ws: wss: https://api.devnet.solana.com; frame-ancestors 'none'",
  );
  res.setHeader("X-Content-Type-Options", "nosniff");
  if (
    req.url === "/pvp.png" ||
    req.url === "/campaigns.png" ||
    req.url === "/block.png" ||
    ["/face.png", "/face1.png", "/face2.png", "/face3.png"].includes(req.url)
  ) {
    res.setHeader("Content-Type", "image/png");
    return fs.createReadStream("public" + req.url).pipe(res);
  }
  if (req.url === "/favicon.ico") return res.writeHead(204).end();
  if (req.url === "/health") return res.end("ok");
  if (!["/", "/game.js"].includes(req.url)) return res.writeHead(404).end();
  res.setHeader(
    "Content-Type",
    req.url === "/" ? "text/html" : "application/javascript",
  );
  res.setHeader("Cache-Control", "no-store");
  res.end(
    fs.readFileSync(req.url === "/" ? "public/index.html" : "public/game.js"),
  );
});
const wss = new WebSocketServer({
  server,
  maxPayload: 1024,
  verifyClient: ({ origin, req }) => {
    try {
      return !origin || new URL(origin).host === req.headers.host;
    } catch {
      return false;
    }
  },
});
const locks = new Set();
const limit = 16;
const send = (p, msg) => {
  if (
    msg.state &&
    p?.slot?.view?.readyState === 1 &&
    p.slot.view.bufferedAmount < 65536
  ) {
    p.slot.view.send(
      JSON.stringify({
        id: p.id,
        a: p.a,
        b: p.b,
        aim: !!p.aim,
        state: msg.state,
        time: Date.now() / 1000,
      }),
    );
  }
  if (msg.result && p?.slot?.view?.readyState === 1)
    p.slot.view.send(JSON.stringify({ idle: true }));
  if (p?.ws?.readyState === 1 && p.ws.bufferedAmount < 65536)
    p.ws.send(JSON.stringify(msg));
};
const arena = createArena(send, award, locks);
const { leave, start, advance } = arena;
wss.on("connection", (ws) => {
  if (wss.clients.size > 128) return ws.close();
  let p = (ws.p = { ws, id: randomUUID(), name: "Ranger", tokens: 120 });
  p.face = Math.floor(Math.random() * 10);
  p.color = Math.floor(Math.random() * 10);
  send(p, {
    id: p.id,
    face: p.face,
    color: p.color,
    local,
    clock: Date.now() / 1000,
  });
  ws.on("pong", () => (ws.alive = true));
  ws.alive = true;
  ws.on("close", () => {
    pool?.release(p);
    leave(p);
  });
  ws.on("message", async (raw) => {
    try {
      if (--p.tokens < 0) return ws.terminate();
      let m = JSON.parse(raw);
      if (m.type === "view") {
        if (!pool) send(p, { streamLost: true });
        else if (m.on) pool.attach(p);
        else pool.release(p);
        return;
      }
      if (m.type === "input" && p.room) {
        applyInput(p, m);
        return;
      }
      if (m.type === "leave" && !p.pending) {
        leave(p);
        if (!p.room) send(p, { status: "Lobby" });
        return;
      }
      if (m.type === "logout" && !p.pending && !p.room && !p.ticket) {
        p.pub = null;
        p.quote = null;
        p.check = 0;
        return;
      }
      if (m.type === "wallet" && !p.pub) {
        let pub = new PublicKey(m.pub);
        if (!PublicKey.isOnCurve(pub.toBytes())) return;
        p.pub = pub.toBase58();
      }
      if (["wallet", "balance"].includes(m.type) && p.pub) {
        if (p.check > Date.now()) return;
        p.check = Date.now() + 2500;
        send(p, {
          balance: Number(await rpc.getBalance(new PublicKey(p.pub))),
          history: history(p.pub),
        });
        return;
      }
      if (p.pending || p.ticket || p.room || (!p.pub && m.type !== "practice"))
        return;
      p.name =
        String(m.name || p.name)
          .replace(/[^\w-]/g, "")
          .slice(0, 14) || "Ranger";
      if (m.type === "practice") {
        p.quote = null;
        start(
          [
            p,
            ...["Mako", "Flint", "Ghost", "Atlas", "Nova"].map((name) => ({
              name,
              id: randomUUID(),
              bot: true,
            })),
          ],
          true,
        );
      }
      if (m.type === "offer") {
        if (arena.live?.players.length >= limit)
          throw Error("City full. Try again when a slot opens.");
        if (p.cool > Date.now()) return;
        p.cool = Date.now() + 2500;
        p.pending = true;
        try {
          p.quote = await offer(p.pub);
          send(p, {
            message: Buffer.from(p.quote.tx.serializeMessage()).toString(
              "base64",
            ),
          });
        } finally {
          p.pending = false;
        }
      }
      if (m.type === "pay" && p.quote) {
        if (locks.has(p.pub)) throw Error("Wallet already playing");
        let o = p.quote;
        p.quote = null;
        locks.add(p.pub);
        p.pending = true;
        try {
          p.ticket = await accept(o, m.signature);
        } catch (e) {
          locks.delete(p.pub);
          throw e;
        } finally {
          p.pending = false;
        }
        if (ws.readyState !== 1) return leave(p);
        arena.enqueue(p);
        p.joined = Date.now();
        send(p, { status: "Queued", entry: p.ticket.entry });
      }
    } catch (e) {
      send(p, { error: String(e.message).slice(0, 110) });
    }
  });
});
setInterval(() => {
  for (let w of wss.clients) {
    if (!w.alive) w.terminate();
    else {
      w.alive = false;
      w.ping();
    }
  }
}, 10000);

setInterval(advance, 1000 / 30);
setInterval(() => {
  for (let { p } of wss.clients) {
    p.tokens = 120;
    if (!p.room)
      send(p, {
        queue: arena.queue.map((q) => q.name),
        online: wss.clients.size,
        active: arena.live?.players.length || 0,
        limit,
        history: history(p.pub),
      });
  }
}, 1000);
server.listen(
  Number(process.env.PORT || 4173),
  process.env.HOST || "127.0.0.1",
  () =>
    console.log("Rift online", server.address(), local ? "LOCAL" : "DEVNET"),
);
