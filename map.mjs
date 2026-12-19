export const slope = 0.079;
export const elevation = (z) => slope * z;
export const buildings = [],
  cars = [],
  trees = [];
for (let s of [-1, 1])
  for (let t of [-1, 1]) {
    buildings.push(
      [s * 20, t * 20, 24, 24, 15],
      [s * 20, t * 53, 24, 16, 17],
      [s * 52, t * 20, 16, 24, 14],
      [s * 52, t * 53, 16, 16, 15],
    );
    cars.push(
      [s * 5.2, t * (s === t ? 15 : 25), 1.94, 4.65, 1.48],
      [s * 19, t * 5.3, 4.65, 1.94, 1.48],
      [s * 27, t * 35, 4.65, 1.94, 1.48],
    );
    for (let j of [14, 21, 29])
      trees.push(
        [s * 7, t * j, 0.33, 0.33, 3.7],
        [s * j, t * 7, 0.33, 0.33, 3.7],
      );
  }
export const walls = [...buildings, ...cars, ...trees];
export const spawns = [
  [0, 39],
  [0, -39],
  [39, 0],
  [-39, 0],
  [37, 38],
  [-37, -38],
  [37, -38],
  [-37, 38],
];
export function blocked(x, z) {
  return (
    Math.max(Math.abs(x), Math.abs(z)) > 48 ||
    walls.some(
      ([a, b, w, d]) =>
        Math.abs(x - a) < w / 2 + 0.42 && Math.abs(z - b) < d / 2 + 0.42,
    )
  );
}
export function ray(p, x, z, w, d, h, base = elevation(z)) {
  if (w === 24 && d === 24) {
    base -= 1.2;
    h += 3.16;
  }
  let lo = 0,
    hi = 160;
  for (let [v, u, r] of [
    [x - p.x, -Math.sin(p.a) * Math.cos(p.b), w / 2],
    [z - p.z, -Math.cos(p.a) * Math.cos(p.b), d / 2],
    [h / 2 - 1.6 + base - ground(p), Math.sin(p.b), h / 2],
  ]) {
    u = u || 1e-9;
    let l = (v - r) / u,
      k = (v + r) / u;
    lo = Math.max(lo, Math.min(l, k));
    hi = Math.min(hi, Math.max(l, k));
  }
  return lo <= hi ? lo : Infinity;
}

// Four central blocks have accessible decks and ladders on both street fronts.
export const roofs = buildings.filter((b) => b[2] === 24 && b[3] === 24);
export const deck = (b) => elevation(b[1]) + b[4] + 1.96;
export const ladders = roofs.flatMap(([x, z], i) =>
  [-1, 1].map((s) => ({ i, x: x - Math.sign(x) * 9, z: z + s * 12.94, s })),
);
export const ground = (p) => p.y ?? elevation(p.z);
export function nearLadder(p) {
  return ladders.find(
    (l) =>
      Math.hypot(p.x - l.x, p.z - l.z) < (p.roof >= 0 ? 3.2 : 2.25) &&
      (p.roof < 0 || p.roof === l.i),
  );
}
export function traverse(p, x, z, now) {
  if (p.use && !p.climb) {
    const l = nearLadder(p);
    if (l) p.climb = { l, start: now, down: p.roof >= 0 };
  }
  p.use = false;
  if (p.climb) {
    const { l, start, down } = p.climb;
    const t = Math.min(1, (now - start) / 3150),
      f = down ? 1 - t : t;
    p.x = l.x;
    p.z = l.z - l.s * 2.15 * Math.max(0, (f - 0.87) / 0.13);
    p.y =
      elevation(l.z) +
      (deck(roofs[l.i]) - elevation(l.z)) * Math.min(1, f / 0.87);
    if (t === 1) {
      p.roof = down ? -1 : l.i;
      p.climb = null;
    }
    return;
  }
  if (p.roof >= 0) {
    const r = roofs[p.roof];
    p.x = Math.min(r[0] + 11.9, Math.max(r[0] - 11.9, x));
    p.z = Math.min(r[1] + 11.9, Math.max(r[1] - 11.9, z));
    p.y = deck(r);
  } else {
    if (!blocked(x, p.z)) p.x = x;
    if (!blocked(p.x, z)) p.z = z;
    p.y = elevation(p.z);
  }
}
