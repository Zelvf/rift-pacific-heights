import http from "node:http";
import fs from "node:fs";
import { WebSocketServer } from "ws";
import { PublicKey } from "@solana/web3.js";
import { local, rpc, offer, accept, award, history } from "./ledger.mjs";
import {
  walls,
  ray,
  traverse,
  ground,
  elevation,
  spawns,
  slope,
} from "./map.mjs";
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
    "default-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self' ws: wss:; frame-ancestors 'none'",
  );
  res.setHeader("X-Content-Type-Options", "nosniff");
  if (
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
let queue = [],
  rounds = [],
  locks = new Set(),
  live = null;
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
const cap = (x, n) => Math.max(-n, Math.min(n, Number.isFinite(x) ? x : 0));
function leave(p) {
  queue = queue.filter((q) => q !== p);
  if (p.ticket && !p.room) {
    award(p.ticket, p.pub, "Queue refund");
    locks.delete(p.pub);
    p.ticket = null;
  }
  if (p.room) {
    p.left = true;
    p.hp = 0;
  }
}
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
        p.a = cap(m.a, 1e5);
        p.b = cap(m.b, 1.45);
        p.dx = cap(m.dx, 1);
        p.dz = cap(m.dz, 1);
        p.fire = !!m.fire;
        p.aim = !!m.aim;
        if (m.use) p.use = true;
        if (!p.loading && !p.climb && p.sniper !== !!m.sniper) {
          p.mag[+p.sniper] = p.ammo;
          p.sniper = !!m.sniper;
          p.ammo = p.mag[+p.sniper];
          p.next = Math.max(Date.now() + 220, p.next);
        }
        p.reload = !!m.reload;
        p.run = !!m.run;
        p.last = Date.now();
        return;
      }
      if (m.type === "leave" && !p.pending) {
        leave(p);
        if (!p.room) send(p, { status: "Lobby" });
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
      if (p.pending || p.ticket || p.room || !p.pub) return;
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
        if (live?.players.length >= limit)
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
        queue.push(p);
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

function assign(room, field, preferred) {
  const used = new Set(room.players.map((p) => p[field]));
  if (preferred != null && !used.has(preferred)) return preferred;
  const options = Array.from({ length: 10 }, (_, i) => i).filter(
    (i) => !used.has(i),
  );
  return (
    options[Math.floor(Math.random() * options.length)] ??
    Math.floor(Math.random() * 10)
  );
}
function join(room, p) {
  let options = spawns.concat([
    [-38, 18],
    [38, 18],
    [18, 38],
    [-18, 38],
    [38, -18],
    [-38, -18],
    [18, -38],
    [-18, -38],
  ]);
  const dist = ([x, z]) =>
    Math.min(...room.players.map((q) => Math.hypot(x - q.x, z - q.z)));
  let [x, z] = room.practice
    ? spawns[room.players.length]
    : options.sort((u, v) => dist(v) - dist(u))[0];
  if (
    room.players.length === 1 &&
    !room.practice &&
    room.players[0].x === 0 &&
    room.players[0].z === 39
  ) {
    x = 0;
    z = -39;
  }
  const a = Math.atan2(x, z);
  Object.assign(p, {
    x,
    z,
    y: elevation(z),
    a,
    b: -Math.atan(slope * Math.cos(a)),
    room,
    hp: 100,
    ammo: 30,
    mag: [30, 5],
    sniper: false,
    shot: 0,
    serial: 0,
    roof: -1,
    climb: null,
    use: false,
    left: false,
    aim: false,
    run: false,
    kills: 0,
    next: 0,
    loading: 0,
    dx: 0,
    dz: 0,
    fire: false,
    reload: false,
    last: 0,
    shield: Date.now() + 3000,
    face: assign(room, "face", p.face),
    color: assign(room, "color", p.color),
  });
  room.players.push(p);
  send(p, {
    start: true,
    a,
    b: p.b,
    practice: room.practice,
    face: p.face,
    color: p.color,
  });
}
function start(players, practice = false) {
  const room = { players: [], practice, begin: Date.now() + 3000 };
  if (!practice) live = room;
  rounds.push(room);
  players.forEach((p) => join(room, p));
}
function finish(p, reason) {
  if (p.ticket) {
    award(p.ticket, p.pub, "Survivor refund");
    p.ticket = null;
    locks.delete(p.pub);
  }
  send(p, { result: reason, kills: p.kills, practice: p.room.practice });
  p.room = null;
}
function tick(r, now) {
  const active = r.players.filter((p) => p.hp > 0);
  if (now >= r.begin)
    for (let p of active) {
      if (p.hp <= 0) continue;
      if (p.bot) {
        const enemies = active
          .filter((q) => q !== p && q.hp > 0)
          .sort(
            (a, b) =>
              Math.hypot(p.x - a.x, p.z - a.z) -
              Math.hypot(p.x - b.x, p.z - b.z),
          );
        if (!enemies.length) continue;
        let q = enemies.find((e) => {
          const view = {
            x: p.x,
            z: p.z,
            a: Math.atan2(p.x - e.x, p.z - e.z),
            b: Math.atan2(
              ground(e) - ground(p),
              Math.hypot(p.x - e.x, p.z - e.z),
            ),
          };
          return !walls.some(
            (w) => ray(view, ...w) < Math.hypot(p.x - e.x, p.z - e.z),
          );
        });
        // Return to the nearest intersection when a block occludes all opponents.
        const goal =
          q ||
          (Math.abs(p.x - 38 * Math.round(p.x / 38)) <
          Math.abs(p.z - 38 * Math.round(p.z / 38))
            ? { x: 38 * Math.round(p.x / 38), z: 0 }
            : { x: 0, z: 38 * Math.round(p.z / 38) });
        let range = Math.hypot(p.x - goal.x, p.z - goal.z);
        p.a =
          Math.atan2(p.x - goal.x, p.z - goal.z) +
          0.066 * Math.sin(now / 410 + p.z);
        p.b = Math.atan2(ground(goal) - ground(p) - 0.25, range);
        p.dz = !q || range > 9 ? 1 : 0;
        p.dx = 0.6 * Math.sin(now / 900);
        p.fire = !!q && range < 46;
        p.last = now;
      } else if (now - p.last > 450) {
        p.dx = p.dz = 0;
        p.fire = false;
      }
      let s =
          (p.bot ? 3 : p.run && !p.fire ? 8 : 5) /
          30 /
          Math.max(1, Math.hypot(p.dx, p.dz)),
        c = Math.cos(p.a),
        u = Math.sin(p.a);
      let x = p.x + s * (p.dx * c - p.dz * u),
        z = p.z - s * (p.dx * u + p.dz * c);
      traverse(p, x, z, now);
      if (p.climb) continue;
      if (p.loading && now >= p.loading) {
        p.ammo = p.sniper ? 5 : 30;
        p.loading = 0;
      }
      if ((p.reload || !p.ammo) && p.ammo < (p.sniper ? 5 : 30) && !p.loading)
        p.loading = now + (p.sniper ? 2300 : 1550);
      if (
        active.length < 2 ||
        !p.fire ||
        p.loading ||
        now < p.next ||
        now < p.shield
      )
        continue;
      p.next = now + (p.bot ? 520 : p.sniper ? 1200 : 110);
      p.ammo--;
      p.shot = now;
      p.serial++;
      let best = Math.min(...walls.map((w) => ray(p, ...w))),
        target;
      for (let q of active)
        if (p !== q && q.hp > 0 && now >= q.shield) {
          let d = ray(p, q.x, q.z, 0.54, 0.54, 1.85, ground(q));
          if (d < best) {
            best = d;
            target = q;
          }
        }
      if (target) {
        let q = target;
        q.hp = Math.max(
          0,
          q.hp -
            (p.bot
              ? 9
              : 1.6 + ground(p) - ground(q) + Math.sin(p.b) * best > 1.72
                ? p.sniper
                  ? 100
                  : 50
                : p.sniper
                  ? 85
                  : 25),
        );
        send(q, { damage: true });
        send(p, { hit: true });
        if (!q.hp) {
          p.kills++;
          if (q.ticket) {
            award(q.ticket, p.pub, "Elimination");
            q.ticket = null;
            locks.delete(q.pub);
          }
          for (let a of active) send(a, { feed: p.name + "  ›  " + q.name });
        }
      }
    }
  r.players = r.players.filter((p) => {
    if (p.hp > 0) return true;
    finish(p, p.left ? "Extracted" : "Eliminated");
    return false;
  });
  if (r.practice && !r.players.some((p) => !p.bot)) return false;
  if (!r.players.length) {
    if (r === live) live = null;
    return false;
  }
  if (r.practice && r.players.length === 1) {
    finish(r.players[0], "Victory");
    return false;
  }
  const state = r.players.map((p) => ({
    id: p.id,
    x: p.x,
    y: p.y,
    z: p.z,
    a: p.a,
    hp: p.hp,
    ammo: p.ammo,
    kills: p.kills,
    name: p.name,
    face: p.face,
    color: p.color,
    roof: p.roof,
    climbing: !!p.climb,
    serial: p.serial,
    sniper: p.sniper,
    loading: !!p.loading,
    shot: now - p.shot < 85,
    shield: Math.max(0, Math.ceil((p.shield - now) / 1000)),
  }));
  for (let p of r.players)
    send(p, {
      state,
      practice: r.practice,
      clock: now / 1000,
      wait: state.find((q) => q.id === p.id).shield,
    });
  return true;
}
setInterval(() => {
  const now = Date.now();
  rounds = rounds.filter((r) => tick(r, now));
  if (!live && queue.length >= 2) start(queue.splice(0, 2));
  while (live && queue.length && live.players.length < limit)
    join(live, queue.shift());
}, 1000 / 30);
setInterval(() => {
  for (let { p } of wss.clients) {
    p.tokens = 120;
    if (!p.room)
      send(p, {
        queue: queue.map((q) => q.name),
        online: wss.clients.size,
        active: live?.players.length || 0,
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
