import { elevation, ray } from "./map.mjs";
export const fixtures = [];
for (const z of [-35, 0, 35])
  for (const x of [-6.35, 6.35]) fixtures.push({ kind: "lamp", x, z });
for (const [x, z] of [
  [-4, 30],
  [4, 30],
  [5, -12],
  [-5, -12],
  [16, 3],
  [-16, -3],
  [32, 36],
  [-32, -36],
])
  fixtures.push({ kind: "crate", x, z });
for (const [x, z] of [
  [-2, 31],
  [3, 23],
  [2, -31],
  [-3, -23],
  [13, -2],
  [-13, 2],
  [32, 3],
  [-32, -3],
])
  fixtures.push({ kind: "bird", x, z });
export function pose(i, now) {
  const { kind, x, z } = fixtures[i];
  if (kind !== "bird") return fixtures[i];
  const t = now / 1000 + i * 3;
  return {
    kind,
    x: x + 1.4 * Math.sin(t * 0.91),
    z: z + 0.96 * Math.cos(t * 1.2),
    angle: Math.atan2(1.274 * Math.cos(t * 0.91), -1.152 * Math.sin(t * 1.2)),
  };
}
export function objectHit(room, p, now, best) {
  let picked = -1;
  for (let i = 0; i < fixtures.length; i++) {
    if (room.broken & (1 << i)) continue;
    const { kind, x, z } = pose(i, now);
    const d =
      kind === "lamp"
        ? Math.min(
            ray(p, x, z, 0.26, 0.26, 4.7),
            ray(p, x * 0.8, z, 0.57, 0.57, 0.58, elevation(z) + 4.08),
            ray(p, x * 0.9, z, 1.5, 0.22, 0.22, elevation(z) + 4.46),
          )
        : kind === "crate"
          ? ray(p, x, z, 1.14, 1.14, 1.18)
          : ray(p, x, z, 0.62, 0.62, 0.84);
    if (d < best) {
      picked = i;
      best = d;
    }
  }
  if (picked < 0) return;
  const kind = fixtures[picked].kind;
  const hp = room.hp[picked] ?? (kind === "crate" ? 3 : 1);
  room.hp[picked] = hp - (p.sniper ? 3 : 1);
  if (room.hp[picked] <= 0) room.broken |= 1 << picked;
  return { prop: picked, broken: room.hp[picked] <= 0 };
}
