import {
  walls,
  ray,
  traverse,
  ground,
  elevation,
  spawns,
  slope,
} from "./map.mjs";
import { fixtures, objectHit } from "./props.mjs";
const cap = (x, n) => Math.max(-n, Math.min(n, Number.isFinite(x) ? x : 0));
export function applyInput(p, m) {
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
}
export function createArena(
  send,
  award = () => {},
  locks = new Set(),
  interval = 0,
) {
  let queue = [],
    rounds = [],
    live = null;
  const limit = 16;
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
      credits: 0,
      killer: null,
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
    const room = {
      players: [],
      broken: 0,
      hp: {},
      practice,
      begin: Date.now() + 3000,
    };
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
    send(p, {
      result: reason,
      killer: p.killer,
      kills: p.kills,
      credits: p.credits,
      practice: p.room.practice,
    });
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
        const obstacle = fixtures.some(
          (f, i) =>
            f.kind === "crate" &&
            !(r.broken & (1 << i)) &&
            Math.abs(x - f.x) < 0.9 &&
            Math.abs(z - f.z) < 0.9,
        );
        traverse(p, obstacle ? p.x : x, obstacle ? p.z : z, now);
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
        const event = objectHit(r, p, now, best);
        if (event) {
          for (const viewer of active) send(viewer, event);
          continue;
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
            q.killer = p.name;
            if (q.ticket) {
              if (award(q.ticket, p.pub, "Elimination") === true) p.credits++;
              q.ticket = null;
              locks.delete(q.pub);
            }
            send(p, { frag: q.name, streak: p.kills, credits: p.credits });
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
    if (now - (r.lastSnapshot || 0) < interval) return true;
    r.lastSnapshot = now;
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
        broken: r.broken,
        practice: r.practice,
        clock: now / 1000,
        wait: state.find((q) => q.id === p.id).shield,
      });
    return true;
  }
  function advance() {
    const now = Date.now();
    rounds = rounds.filter((r) => tick(r, now));
    if (!live && queue.length >= 2) start(queue.splice(0, 2));
    while (live && queue.length && live.players.length < limit)
      join(live, queue.shift());
  }

  return {
    advance,
    start,
    leave,
    enqueue(p) {
      if (!queue.includes(p)) queue.push(p);
    },
    get queue() {
      return queue;
    },
    get live() {
      return live;
    },
  };
}
