import { addFace, weave } from "./face.js";
const pattern = weave();
import * as T from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { elevation } from "./map.mjs";
const rounded = new RoundedBoxGeometry(1, 1, 1, 2, 0.16),
  oval = new T.SphereGeometry(0.5, 24, 16),
  tube = new T.CylinderGeometry(0.5, 0.5, 1, 18),
  materials = new Map();
const ink = 0x171a1d,
  carbon = 0x292e2e,
  metal = 0x454849,
  strap = 0x343630,
  boot = 0x282523,
  tag = 0xe97d25;
export const uniforms = [
  0x688652, 0x446ba1, 0xc3904d, 0x9f4242, 0x348a84, 0x8a579b, 0xc1683f,
  0x9cabb2, 0x4f5564, 0xa97581,
];
export function operator(scene, index, face = 0, color = index % 10) {
  const fabric = uniforms[color],
    khaki = index % 2 ? 0x595949 : 0x81765d;
  function pivot(parent, x = 0, y = 0, z = 0) {
    let g = new T.Group();
    g.position.set(x, y, z);
    parent.add(g);
    return g;
  }
  function piece(p, x, y, z, w, h, d, c, geo = rounded) {
    if (!materials.has(c))
      materials.set(
        c,
        new T.MeshStandardMaterial({
          color: c,
          map: c === fabric || c === khaki ? pattern : null,
          roughness: c === 0x392618 ? 0.15 : 0.78,
          metalness: c === metal ? 0.55 : 0.04,
        }),
      );
    let m = new T.Mesh(geo, materials.get(c));
    p.add(m);
    m.position.set(x, y, z);
    m.scale.set(w, h, d);
    m.castShadow = m.receiveShadow = true;
    return m;
  }
  const soft = (...args) => piece(...args, oval);
  function segment(p, a, b, width, c) {
    let A = new T.Vector3(...a),
      B = new T.Vector3(...b),
      v = B.clone().sub(A);
    let g = piece(
      p,
      ...A.lerp(B, 0.5).toArray(),
      width,
      v.length() + width * 0.6,
      width,
      c,
      oval,
    );
    g.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), v.normalize());
    return g;
  }
  const g = pivot(scene),
    hips = pivot(g, 0, 0.922, 0),
    body = pivot(hips),
    head = pivot(body, 0, 0.734, -0.075);
  soft(hips, 0, 0.02, 0, 0.395, 0.29, 0.295, fabric);
  piece(hips, 0, 0.092, 0, 0.405, 0.077, 0.307, ink);
  piece(hips, 0, 0.09, -0.16, 0.082, 0.052, 0.024, metal);
  let legs = [];
  for (let s of [-1, 1]) {
    let thigh = pivot(hips, s * 0.101, -0.018, 0),
      shin = pivot(thigh, 0, -0.403, 0),
      foot = pivot(shin, 0, -0.392, 0);
    legs.push({ thigh, shin, foot, s });
    thigh.rotation.z = s * 0.095;
    soft(thigh, 0, -0.182, 0, 0.206, 0.535, 0.247, fabric);
    piece(thigh, s * 0.082, -0.2, 0.015, 0.076, 0.153, 0.152, fabric);
    piece(thigh, s * 0.087, -0.152, 0.015, 0.083, 0.063, 0.161, khaki);
    for (let j = 0; j < 2; j++)
      piece(
        thigh,
        0,
        -0.248 - j * 0.079,
        0,
        0.199 - j * 0.015,
        0.027,
        0.235 - j * 0.03,
        strap,
      );
    soft(shin, 0, -0.138, 0.012, 0.174, 0.473, 0.204, fabric);
    piece(shin, 0, -0.01, -0.088, 0.143, 0.17, 0.067, carbon);
    piece(shin, 0, -0.01, -0.121, 0.102, 0.118, 0.025, metal);
    for (let j = 0; j < 4; j++)
      soft(
        shin,
        0,
        -0.17 - j * 0.032,
        0.006,
        0.18 - j * 0.004,
        0.067,
        0.2 - j * 0.007,
        fabric,
      ).rotation.z = 0.13 * Math.sin(j * 2);
    piece(foot, 0, 0.045, 0, 0.156, 0.21, 0.186, boot);
    soft(foot, 0, -0.017, -0.058, 0.175, 0.144, 0.32, boot);
    piece(foot, 0, -0.071, -0.058, 0.174, 0.046, 0.315, ink);
    for (let j = 0; j < 4; j++)
      piece(foot, 0, 0.018 + j * 0.02, -0.103, 0.105, 0.009, 0.018, strap);
  }
  soft(body, 0, 0.343, 0, 0.455, 0.63, 0.304, fabric);
  soft(body, 0, 0.49, 0, 0.535, 0.285, 0.288, fabric);
  piece(body, 0, 0.355, -0.012, 0.416, 0.411, 0.338, strap);
  piece(body, 0, 0.352, -0.167, 0.34, 0.362, 0.089, carbon);
  piece(body, 0, 0.367, 0.188, 0.335, 0.422, 0.158, strap);
  for (let j = 0; j < 7; j++)
    piece(body, 0, 0.215 + j * 0.045, -0.214, 0.327, 0.016, 0.016, metal);
  for (let s of [-1, 1]) {
    piece(
      body,
      0.143 * s,
      0.529,
      -0.092,
      0.074,
      0.229,
      0.181,
      strap,
    ).rotation.x = 0.44;
    piece(body, 0.149 * s, 0.49, -0.192, 0.07, 0.055, 0.03, ink);
    piece(body, 0.205 * s, 0.11, 0.037, 0.097, 0.141, 0.139, strap);
    for (let i = 0; i < 2; i++) {
      let x = s * (0.049 + i * 0.096);
      piece(body, x, 0.275, -0.236, 0.087, 0.166, 0.064, khaki);
      piece(body, x, 0.331, -0.245, 0.089, 0.065, 0.071, strap);
      piece(body, x, 0.29, -0.274, 0.019, 0.064, 0.012, carbon);
    }
  }
  piece(body, 0, 0.45, -0.221, 0.178, 0.065, 0.018, ink);
  for (let i = 0; i < 3; i++)
    piece(
      body,
      (i - 1) * 0.034,
      0.449,
      -0.234,
      0.017,
      0.04,
      0.009,
      tag,
    ).rotation.z = -0.32;
  soft(body, 0, 0.554, -0.04, 0.245, 0.136, 0.226, ink);
  addFace(head, face);
  head.scale.x = 1 + 0.045 * Math.sin(index * 2);
  if (index % 2 === 1) {
    for (let s of [-1, 1]) {
      soft(
        head,
        0.048 * s,
        0.011,
        -0.122,
        0.109,
        0.052,
        0.059,
        0x141b22,
      ).rotation.y = -s * 0.27;
      piece(head, 0.102 * s, 0.018, -0.047, 0.007, 0.013, 0.095, ink);
    }
    piece(head, 0, 0.021, -0.145, 0.053, 0.01, 0.01, ink);
  }
  if (index > 0 && index % 3 === 0)
    soft(head, 0, -0.094, -0.073, 0.213, 0.157, 0.179, carbon);

  soft(head, 0, 0.004, 0.034, 0.208, 0.226, 0.176, 0x251912);
  soft(head, 0, -0.131, 0.021, 0.165, 0.138, 0.165, 0x60392a);
  for (let s of [-1, 1]) {
    piece(head, 0.116 * s, 0.01, -0.009, 0.021, 0.039, 0.141, ink);
    soft(head, 0.124 * s, -0.013, 0.01, 0.058, 0.145, 0.107, ink);
    piece(head, 0.145 * s, -0.01, 0.012, 0.032, 0.102, 0.08, strap);
  }
  soft(head, 0, 0.124, 0.008, 0.272, 0.192, 0.301, khaki);
  soft(head, 0, 0.095, 0.001, 0.285, 0.048, 0.324, strap);
  piece(head, 0, 0.115, -0.137, 0.075, 0.078, 0.035, ink).rotation.x = -0.32;
  piece(head, 0, 0.118, -0.16, 0.045, 0.043, 0.026, metal);
  for (let s of [-1, 1]) {
    piece(head, 0.133 * s, 0.091, 0.02, 0.026, 0.038, 0.161, carbon);
    for (let i = 0; i < 4; i++)
      piece(
        head,
        0.148 * s,
        0.094,
        0.066 - i * 0.032,
        0.008,
        0.013,
        0.015,
        metal,
      );
  }
  segment(head, [0.147, -0.042, 0.01], [0.082, -0.112, -0.159], 0.012, ink);
  soft(head, 0.068, -0.112, -0.16, 0.061, 0.027, 0.035, ink);
  let rifle = pivot(body, 0.107, 0.46, -0.196);
  piece(rifle, 0, 0, -0.12, 0.074, 0.115, 0.296, ink);
  piece(rifle, 0, 0.011, -0.407, 0.065, 0.079, 0.296, metal);
  piece(rifle, 0, 0.015, -0.62, 0.029, 0.029, 0.178, carbon);
  piece(rifle, 0, 0.015, -0.73, 0.05, 0.05, 0.13, ink);
  piece(rifle, 0, -0.111, -0.21, 0.054, 0.165, 0.089, carbon).rotation.x = 0.2;
  piece(rifle, 0, -0.083, -0.058, 0.054, 0.128, 0.057, ink);
  piece(rifle, 0, 0.062, -0.23, 0.05, 0.017, 0.54, ink);
  piece(rifle, 0, 0.104, -0.122, 0.065, 0.069, 0.118, carbon);
  for (let i = 0; i < 9; i++)
    piece(rifle, 0, 0.012, -0.3 - i * 0.027, 0.067, 0.026, 0.013, ink);
  const arms = [];
  for (let s of [-1, 1]) {
    let shoulder = [s * 0.225, 0.49, 0],
      elbow = [s * 0.308, 0.218, -0.18];
    soft(body, ...shoulder, 0.192, 0.203, 0.213, fabric);
    segment(body, shoulder, elbow, 0.168, fabric);
    soft(body, ...elbow, 0.154, 0.158, 0.141, fabric);
    piece(body, s * 0.278, 0.409, -0.054, 0.141, 0.05, 0.167, tag).rotation.x =
      0.48;
    let arm = piece(body, 0, 0, 0, 0.134, 0.365, 0.144, fabric, oval);
    let hand = soft(
      rifle,
      s * 0.031,
      -0.059,
      s > 0 ? -0.065 : -0.414,
      0.099,
      0.123,
      0.138,
      carbon,
    );
    for (let i = 0; i < 4; i++)
      soft(hand, -s * 0.27, 0.2 - i * 0.142, -0.17, 0.79, 0.16, 0.39, ink);
    arms.push({ elbow: new T.Vector3(...elbow), arm, hand });
  }
  let last = 0,
    step = 0,
    velocity = 0,
    target = new T.Vector3(),
    moving = 0,
    shoot = false,
    loading = false;
  g.update = (p) => {
    let next = new T.Vector3(p.x, p.y ?? elevation(p.z), p.z);
    if (!last || target.distanceTo(next) > 3) g.position.copy(next);
    moving = target.distanceTo(next) > 0.01 ? 1 : 0;
    target.copy(next);
    g.rotation.y = p.a;
    shoot = p.shot;
    loading = p.loading;
  };
  g.animate = (t) => {
    let dt = Math.min(0.08, (t - last) / 1000);
    last = t;
    if (index) g.position.lerp(target, 1 - Math.exp(-26 * dt));
    velocity += (moving - velocity) * Math.min(1, dt * 15);
    step += dt * 12;
    for (let { s, thigh, shin, foot } of legs) {
      let f = Math.sin(step) * s;
      thigh.rotation.x = 0.145 + s * 0.11 + velocity * (f * 0.55 + 0.18);
      shin.rotation.x =
        -0.255 - velocity * (Math.max(0, -s * Math.cos(step)) * 0.86 + 0.06);
      foot.rotation.x = -thigh.rotation.x - shin.rotation.x;
    }
    hips.position.y = 0.925 + 0.018 * velocity * Math.cos(step * 2);
    body.rotation.x = -0.065 + 0.008 * Math.sin(t * 0.002) - velocity * 0.075;
    head.rotation.y = index ? 0 : 0.36 + Math.sin(t * 0.0009) * 0.076;
    rifle.rotation.set(
      !index ? -0.39 : loading ? -0.77 : shoot ? 0.055 : 0.012,
      index ? 0.155 : 1.23,
      0,
      "YXZ",
    );
    rifle.position.z = shoot ? -0.17 : -0.196;
    rifle.updateMatrix();
    for (let { elbow, arm, hand } of arms) {
      let v = hand.position.clone().applyMatrix4(rifle.matrix).sub(elbow);
      arm.position.copy(elbow).addScaledVector(v, 0.5);
      arm.scale.y = v.length() + 0.063;
      arm.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), v.normalize());
    }
  };
  return g;
}
