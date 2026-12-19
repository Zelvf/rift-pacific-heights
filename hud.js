import { buildings, ladders, nearLadder } from "./map.mjs";
import { portrait } from "./face.js";
import { uniforms } from "./operator.js";
import { step, blast, reload } from "./audio.js";
const $ = (id) => document.getElementById(id);
let last = new Map();
export function reset() {
  last.clear();
  $("scope").hidden = true;
}
export function identify(p) {
  const { url, tile } = portrait(p.face);
  let style = $("identity").style;
  style.backgroundImage = "url(" + url + ")";
  style.backgroundSize = tile < 0 ? "100% 100%" : "200% 200%";
  style.backgroundPosition =
    tile < 0
      ? "center"
      : (tile % 2 ? 100 : 0) + "% " + (tile >= 2 ? 100 : 0) + "%";
  style.borderColor = "#" + uniforms[p.color].toString(16).padStart(6, "0");
}
export function status(m, me, yaw, hands) {
  const now = performance.now(),
    ctx = $("radar").getContext("2d");
  const degrees = (360 - (Math.round((yaw * 180) / Math.PI) % 360)) % 360;
  $("bearing").textContent =
    ["N", "NE", "E", "SE", "S", "SW", "W", "NW"][Math.round(degrees / 45) % 8] +
    "  " +
    degrees +
    "°";
  ctx.setTransform(2.5, 0, 0, 2.5, 130, 130);
  ctx.clearRect(-52, -52, 104, 104);
  ctx.fillStyle = "#46535a";
  for (let [x, z, w, d] of buildings) ctx.fillRect(x - w / 2, z - d / 2, w, d);
  ctx.fillStyle = "#ffad40";
  for (let l of ladders) ctx.fillRect(l.x - 1.35, l.z - 1.35, 2.7, 2.7);
  let current = new Map();
  for (let p of m.state) {
    let prev = last.get(p.id),
      self = p === me;
    const dx = p.x - me.x,
      dz = p.z - me.z,
      r = Math.hypot(dx, dz);
    const pan = (dx * Math.cos(yaw) - dz * Math.sin(yaw)) / Math.max(1, r);
    let dist =
      (prev?.stride || 0) +
      (prev ? Math.hypot(p.x - prev.x, p.y - prev.y, p.z - prev.z) : 0);
    if (dist > 1.61) {
      if (r < 17) step(self ? 1 : 0.67 / (1 + r / 5), pan);
      dist = 0;
    }
    const shot = p.serial > (prev?.serial ?? 0);
    if (shot) blast(p.sniper, self ? 1 : 0.64 / (1 + r / 16), pan);
    if (self && p.loading && !prev?.loading) reload();
    let seen = shot ? now : prev?.seen || 0;
    if (!self && seen && now - seen < 900) {
      ctx.fillStyle = "#ff5e49";
      ctx.beginPath();
      ctx.arc(p.x, p.z, 1.9, 0, 7);
      ctx.fill();
    }
    current.set(p.id, {
      x: p.x,
      y: p.y,
      z: p.z,
      stride: dist,
      serial: p.serial,
      seen,
      loading: p.loading,
    });
  }
  last = current;
  ctx.save();
  ctx.translate(me.x, me.z);
  ctx.rotate(-yaw);
  ctx.fillStyle = "#73ffdb";
  ctx.beginPath();
  ctx.moveTo(0, -4);
  ctx.lineTo(3, 3);
  ctx.lineTo(0, 2);
  ctx.lineTo(-3, 3);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  $("timer").textContent =
    (m.practice ? "Practice" : "Live") + "  /  " + m.state.length + " active";
  $("health").textContent = me.hp + " HP";
  $("bar").style.width = me.hp + "%";
  $("bar").style.background = me.hp > 30 ? "#76efc5" : "#ff684a";
  $("score").textContent =
    me.kills +
    " kills" +
    (m.practice || m.free ? "" : " · " + (me.kills * 0.1).toFixed(1) + " SOL");
  $("ammo").textContent =
    (me.sniper ? "M7  /  6×" : "AR  /  Auto") +
    "\n" +
    (me.loading ? "Reloading" : me.ammo + (me.sniper ? " / 5" : " / 30"));
  $("hint").textContent = me.shield
    ? "Deploying · " + me.shield
    : me.climbing
      ? "On ladder"
      : nearLadder(me)
        ? (hands ? "Climb / A" : "E") +
          (me.roof >= 0 ? " · Descend" : " · Climb roof")
        : m.state.length === 1
          ? m.free
            ? "Waiting for opponents · Your room is open"
            : "Waiting for opponents · Leave to recover entry"
          : !hands && !document.pointerLockElement
            ? "Click to aim · Q to leave"
            : "";
}
