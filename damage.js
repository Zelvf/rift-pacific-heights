import * as T from "three";
import { fixtures, pose } from "./props.mjs";
import { elevation } from "./map.mjs";
import { foley } from "./audio.js";
export function damageScene(scene) {
  const cube = new T.BoxGeometry(),
    sphere = new T.SphereGeometry(0.5, 10, 7),
    materials = new Map(),
    fragments = [];
  function part(parent, c, x, y, z, w, h, d, geo = cube) {
    if (!materials.has(c))
      materials.set(
        c,
        new T.MeshStandardMaterial({ color: c, roughness: 0.7 }),
      );
    const o = new T.Mesh(geo, materials.get(c));
    o.position.set(x, y, z);
    o.scale.set(w, h, d);
    o.castShadow = true;
    o.receiveShadow = true;
    parent.add(o);
    return o;
  }
  const groups = fixtures.map(({ x, z, kind }, i) => {
    const g = new T.Group();
    if (kind === "lamp") {
      for (let node of scene.userData.lamps[i]) g.add(node);
    } else if (kind === "crate") {
      g.position.set(x, elevation(z), z);
      part(g, 0x684629, 0, 0.58, 0, 1.08, 1.12, 1.08);
      for (let s of [-1, 1]) {
        for (let j = 0; j < 6; j++)
          part(
            g,
            j % 2 ? 0xb17b45 : 0xa46d3c,
            0,
            0.1 + 0.19 * j,
            s * 0.545,
            1.09,
            0.18,
            0.025,
          );
        for (let t of [-1, 1])
          part(g, 0x403831, s * 0.5, 0.59, t * 0.5, 0.13, 1.16, 0.13);
        for (let h of [0.085, 1.08])
          part(g, 0xd09b61, 0, h, 0, 1.15, 0.13, 1.15);
        part(g, 0xd09b61, 0, 0.59, s * 0.568, 1.31, 0.13, 0.04).rotation.z =
          0.75;
      }
    } else {
      const ivory = i % 2 ? 0xfaefce : 0xc57436;
      part(g, ivory, 0, 0.38, 0, 0.4, 0.43, 0.55, sphere);
      part(g, ivory, 0, 0.59, 0.18, 0.235, 0.32, 0.24, sphere);
      part(g, 0xe23722, 0, 0.754, 0.18, 0.068, 0.13, 0.18, sphere);
      part(g, 0xf5ae25, 0, 0.598, 0.32, 0.125, 0.08, 0.13);
      part(g, 0xb72a14, 0, 0.526, 0.289, 0.056, 0.12, 0.06, sphere);
      for (const s of [-1, 1]) {
        part(g, 0x191811, s * 0.099, 0.65, 0.232, 0.04, 0.042, 0.04, sphere);
        part(g, ivory, s * 0.177, 0.37, -0.03, 0.13, 0.3, 0.42, sphere);
        const leg = part(
          g,
          0xffb42f,
          s * 0.092,
          0.115,
          0.01,
          0.032,
          0.24,
          0.033,
        );
        leg.name = "leg" + s;
        part(g, 0xffb42f, s * 0.092, 0.018, 0.057, 0.071, 0.034, 0.15);
      }
      for (let j = 0; j < 3; j++)
        part(
          g,
          j === 1 ? 0x49372f : ivory,
          (j - 1) * 0.061,
          0.5,
          -0.26,
          0.118,
          0.31,
          0.105,
          sphere,
        ).rotation.x = -0.85;
    }
    scene.add(g);
    return g;
  });
  function strike(event, now, me) {
    const { kind, x, z } = pose(event.prop, now);
    const dist = Math.hypot(x - me.x, z - me.z);
    foley(kind, Math.min(1, 9 / (1 + dist)));
    let v = elevation(z) + (kind === "lamp" ? 4.25 : 0.52);
    if (event.broken) groups[event.prop].visible = false;
    for (
      let j = 0;
      j < (event.broken ? 24 : 6) && fragments.length < 160;
      j++
    ) {
      const size = 0.03 + Math.random() * 0.082;
      const mesh = part(
        scene,
        kind === "lamp" ? 0xffbf4d : kind === "bird" ? 0xf3ead0 : 0xb98857,
        kind === "lamp" ? x * 0.8 : x,
        v,
        z,
        size,
        size * 0.35,
        size * 1.3,
      );
      fragments.push({
        mesh,
        t: now,
        origin: mesh.position.clone(),
        velocity: new T.Vector3(
          Math.random() * 6 - 3,
          Math.random() * 4,
          Math.random() * 6 - 3,
        ),
      });
    }
  }
  function frame(now, active, broken) {
    groups.forEach((g, i) => {
      g.visible = !(active && broken & (1 << i));
      if (!g.visible || fixtures[i].kind !== "bird") return;
      const { x, z, angle } = pose(i, now);
      g.position.set(
        x,
        elevation(z) + 0.033 * Math.abs(Math.sin(now * 0.012)),
        z,
      );
      g.rotation.y = angle;
      for (let s of [-1, 1])
        g.getObjectByName("leg" + s).rotation.x =
          0.65 * s * Math.sin(now * 0.014);
    });
    for (let j = fragments.length - 1; j >= 0; j--) {
      const { mesh, t, origin, velocity } = fragments[j],
        age = (now - t) / 1000;
      mesh.position.copy(origin).addScaledVector(velocity, age);
      mesh.position.y -= 4.9 * age * age;
      mesh.rotation.set(age * 8, age * 4, age * 11);
      if (
        !active ||
        age > 1.4 ||
        mesh.position.y < elevation(mesh.position.z)
      ) {
        scene.remove(mesh);
        fragments.splice(j, 1);
      }
    }
  }
  return { strike, frame };
}
