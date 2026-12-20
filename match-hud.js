import { Vector3 } from "three";
import { ray, walls } from "./map.mjs";
import { fixtures } from "./props.mjs";
import { creditSound } from "./audio.js";

const tags = new Map();
const projection = new Vector3();
const el = (id) => document.getElementById(id);
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
let total = 0,
  lastAward = 0,
  test = false;

export function resetMatchHud(paid = false, dev = false) {
  total = 0;
  lastAward = 0;
  test = dev;
  el("earnings").hidden = !paid;
  el("earned").textContent = dev ? "0.0 DEV SOL" : "0.0 SOL";
  el("credits").replaceChildren();
  tags.clear();
  el("nameTags").replaceChildren();
}

export function showAward(count) {
  if (el("earnings").hidden || !Number.isSafeInteger(count) || count <= total)
    return;
  total = count;
  lastAward = performance.now();
  const popup = document.createElement("div");
  popup.textContent = test ? "+0.1 DEV SOL" : "+0.1 SOL";
  el("credits").replaceChildren(popup);
  setTimeout(() => popup.remove(), 1400);
  creditSound();
  if (!reduced.matches)
    el("earnings").animate(
      [
        { boxShadow: "0 0 24px #ffae40", transform: "scale(1.06)" },
        { boxShadow: "0 0 0 transparent", transform: "scale(1)" },
      ],
      420,
    );
  paintEarnings();
}

function paintEarnings() {
  if (!lastAward) return;
  const f = reduced.matches
    ? 1
    : Math.min(1, (performance.now() - lastAward) / 320);
  const value = (total - (1 - f) ** 3) / 10;
  el("earned").textContent =
    value.toFixed(f === 1 ? 1 : 2) + (test ? " DEV SOL" : " SOL");
  if (f === 1) lastAward = 0;
}

export function syncTags(state, self) {
  const present = new Set();
  for (const p of state) {
    if (p === self || p.hp <= 0) continue;
    present.add(p.id);
    if (tags.has(p.id)) continue;
    const label = document.createElement("span");
    label.hidden = true;
    label.textContent = p.name;
    el("nameTags").append(label);
    tags.set(p.id, label);
  }
  for (const [id, label] of tags)
    if (!present.has(id)) {
      label.remove();
      tags.delete(id);
    }
}

// Test sight to the head, not the text above it, against the arena's collision geometry.
function visible(cam, pos, broken) {
  const dx = cam.x - pos.x,
    dz = cam.z - pos.z,
    dy = pos.y + 1.65 - cam.y;
  const distance = Math.hypot(dx, dy, dz);
  const view = {
    x: cam.x,
    y: cam.y - 1.6,
    z: cam.z,
    a: Math.atan2(dx, dz),
    b: Math.atan2(dy, Math.hypot(dx, dz)),
  };
  for (const w of walls) if (ray(view, ...w) < distance - 0.02) return false;
  for (let i = 0; i < fixtures.length; i++) {
    const f = fixtures[i];
    if (
      f.kind === "crate" &&
      !(broken & (1 << i)) &&
      ray(view, f.x, f.z, 1.14, 1.14, 1.18) < distance
    )
      return false;
  }
  return true;
}
export function drawMatchHud(camera, models, broken, scoped) {
  paintEarnings();
  const width = innerWidth,
    height = innerHeight;
  const placed = [];
  for (const [id, label] of tags) {
    const pos = models.get(id)?.position;
    label.hidden = true;
    if (!pos) continue;
    projection.copy(pos);
    projection.y += 1.98;
    projection.project(camera);
    if (
      Math.abs(projection.x) >= 1 ||
      Math.abs(projection.y) >= 1 ||
      Math.abs(projection.z) >= 1
    )
      continue;
    const x = ((1 + projection.x) * width) / 2,
      y = ((1 - projection.y) * height) / 2;
    if (
      scoped &&
      Math.hypot(x - width / 2, y - height / 2) > 0.38 * Math.min(width, height)
    )
      continue;
    if (!visible(camera.position, pos, broken)) continue;
    let top = y - 7;
    while (
      placed.some(
        (pt) =>
          Math.abs(x - pt.x) <
            Math.max(pt.w, label.textContent.length * 8 + 18) &&
          Math.abs(top - pt.y) < 25,
      )
    )
      top -= 25;
    if (top < 23) continue;
    placed.push({ x, y: top, w: label.textContent.length * 8 + 18 });
    label.style.transform =
      "translate(" +
      Math.round(x) +
      "px," +
      Math.round(top) +
      "px) translate(-50%,-100%)";
    label.hidden = false;
  }
}
