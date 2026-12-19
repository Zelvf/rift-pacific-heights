import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import * as T from "three";
import {
  roofs,
  ladders,
  deck,
  buildings,
  cars,
  trees,
  elevation as y,
  slope,
} from "./map.mjs";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
export function city(scene, sun) {
  const sky = document.createElement("canvas");
  sky.width = 4;
  sky.height = 512;
  const skyCtx = sky.getContext("2d"),
    grad = skyCtx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0, "#5898ca");
  grad.addColorStop(0.52, "#d4e4e9");
  grad.addColorStop(1, "#ffe4c7");
  skyCtx.fillStyle = grad;
  skyCtx.fillRect(0, 0, 4, 512);
  const skyMap = new T.CanvasTexture(sky);
  skyMap.colorSpace = T.SRGBColorSpace;
  scene.background = skyMap;
  scene.fog = new T.FogExp2(0xd4e4e9, 0.0063);
  sun.position.set(-36, 52, 25);
  sun.intensity = 2.45;
  sun.shadow.camera.far = 170;
  let seed = 681,
    rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  let auto = new RoundedBoxGeometry(1, 1, 1, 2, 0.19),
    cube = new T.BoxGeometry(),
    ball = new T.IcosahedronGeometry(0.5, 1),
    rod = new T.CylinderGeometry(0.5, 0.5, 1, 10),
    sets = new Map();
  function shape(x, v, z, w, h, d, c, geo = cube, rot = 0, tilt = 0) {
    let o = new T.Object3D();
    o.position.set(x, v, z);
    o.scale.set(w, h, d);
    o.rotation.set(tilt, rot, 0, "XYZ");
    if (!sets.has(geo)) sets.set(geo, []);
    sets.get(geo).push([o, c]);
    return o;
  }
  const street = (x, v, z, w, h, d, c) =>
    shape(x, y(z) + v, z, w, h, d, c, cube, 0, -Math.atan(slope));
  const road = new T.Mesh(
    new T.PlaneGeometry(140, 140),
    new T.MeshStandardMaterial({ color: 0x686762 }),
  );
  road.rotation.x = -Math.PI / 2 - Math.atan(slope);
  road.receiveShadow = true;
  scene.add(road);
  let data = new Uint8Array(512 * 512 * 4);
  for (let i = 0; i < data.length; i += 4) {
    data.fill(103 + rand() * 145, i, i + 3);
    data[i + 3] = 255;
  }
  let grain = new T.DataTexture(data, 512, 512);
  grain.wrapS = grain.wrapT = T.RepeatWrapping;
  grain.repeat.set(19, 19);
  grain.needsUpdate = true;
  grain.minFilter = T.LinearMipMapLinearFilter;
  grain.generateMipmaps = true;
  grain.magFilter = T.LinearFilter;
  road.material.map = grain;
  const steel = 0x343b3e,
    white = 0xede4cf,
    red = 0xab3721;
  let atlas = new T.TextureLoader().load("/block.png");
  atlas.colorSpace = T.SRGBColorSpace;
  atlas.anisotropy = 8;
  const planes = [];
  for (let [x, z, w, d, H] of buildings) {
    street(x, 0, z, w + 3.6, 0.19, d + 3.6, 0xb0aaa1);
    for (let s of [-1, 1]) {
      street(x + s * (w / 2 + 1.75), 0.091, z, 0.14, 0.05, d + 3.6, 0xdfdbcc);
      street(x, 0.091, z + s * (d / 2 + 1.75), w + 3.6, 0.05, 0.14, 0xdfdbcc);
    }
    shape(x, y(z) + H / 2 - 1.2, z, w - 0.06, H, d - 0.06, 0x91877a);
    for (let a of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
      let sin = Math.sin(a),
        cos = Math.cos(a),
        width = Math.abs(sin) > 0.5 ? d : w,
        depth = width === w ? d : w;
      let count = Math.round(width / 6.6),
        unit = width / count;
      for (let j = 0; j < count; j++) {
        let u = (j + 0.5) * unit - width / 2,
          X = x + (sin * depth) / 2 + cos * u,
          Z = z + (cos * depth) / 2 - sin * u;
        let style =
            (j + Math.round(x + z) + 20 + Math.round((a * 2) / Math.PI)) & 3,
          h = H + 0.8 * rand();
        function ledge(v, f, ww, hh, dd, c) {
          return shape(
            X + sin * f,
            y(Z) + v,
            Z + cos * f,
            ww,
            hh,
            dd,
            c,
            cube,
            a,
          );
        }
        ledge(h, 0.16, unit, 0.25, 0.49, white);
        ledge(h - 0.36, 0.1, unit, 0.13, 0.28, 0xb6a897);
        ledge(h / 2, -0.48, unit, h, 0.88, 0x8a8179);
        if (
          (style === 0 || style === 3) &&
          !ladders.some((l) => Math.abs(X - l.x) < 2 && Math.abs(Z - l.z) < 2)
        ) {
          let c = style === 0 ? 0x702e38 : 0x1e5448;
          ledge(h * 0.246, 0.54, unit * 0.985, 0.12, 1.18, c).rotateX(0.32);
          ledge(h * 0.225, 1.09, unit * 0.985, 0.2, 0.08, c);
        }
        let xs = [0, 0.07, 0.17, 0.44, 0.56, 1],
          ys = [0, 0.285, 0.315, 0.89, 0.92, 1],
          pos = [],
          uv = [],
          idx = [];
        for (let [k, v] of ys.entries())
          for (let [l, t] of xs.entries()) {
            let f = (k === 2 || k === 3) && (l === 2 || l === 3) ? 0.61 : 0.015,
              dt = (t - 0.5) * unit;
            pos.push(
              X + cos * dt + sin * f,
              y(Z) + v * h - (1 - v) * sin * dt * slope,
              Z - sin * dt + cos * f,
            );
            uv.push((style + 0.003 + 0.994 * t) / 4, v);
            let n = k * 6 + l;
            if (k && l) idx.push(n - 7, n - 6, n, n - 7, n, n - 1);
          }
        let geo = new T.BufferGeometry();
        geo.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
        geo.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
        geo.setIndex(idx);
        geo.computeVertexNormals();
        planes.push(geo);
      }
    }
    for (let k = 0; k < 4; k++)
      shape(
        x + rand() * 8 - 4,
        y(z) + H,
        z + rand() * 8 - 4,
        2,
        2,
        2,
        0x696b68,
      );
  }
  for (const r of roofs) {
    const [x, z, w, d] = r,
      top = deck(r);
    shape(x, top - 1.5, z, w, 3, d, 0x757878);
    for (let s of [-1, 1]) {
      shape(x + s * 11.85, top + 0.025, z, 0.12, 0.05, d, 0xf6a63c);
      shape(x, top + 0.025, z + s * 11.85, w, 0.05, 0.12, 0xf6a63c);
    }
  }
  for (let l of ladders) {
    let h = deck(roofs[l.i]) - y(l.z);
    for (let side of [-1, 1])
      shape(
        l.x + side * 0.48,
        y(l.z) + h / 2 + 0.55,
        l.z,
        0.11,
        h + 1.1,
        0.13,
        0xffac19,
      );
    for (let j = 0.28; j < h; j += 0.38)
      shape(l.x, y(l.z) + j, l.z, 1, 0.067, 0.095, 0xf8ba4c);
  }
  let facades = new T.Mesh(
    mergeGeometries(planes),
    new T.MeshStandardMaterial({ map: atlas }),
  );
  facades.castShadow = facades.receiveShadow = true;
  scene.add(facades);
  for (let s of [-1, 1]) {
    street(s * 0.14, 0.013, 0, 0.095, 0.015, 119, 0xebbb4e);
    for (let j of [-0.68, 0.68]) {
      street(s * 2.1 + j, 0.012, 0, 0.115, 0.02, 119, 0x242324);
      street(s * 2.1 + j, 0.024, 0, 0.043, 0.01, 119, 0xabb0b1);
    }
    for (let i of [0, -38, 38]) {
      for (let j = -5; j <= 5; j++) {
        street(j, 0.018, i + s * 5.4, 0.5, 0.019, 2.2, white);
        street(s * 5.4, 0.018, i + j, 2.2, 0.019, 0.5, white);
      }
      for (let j of [-22, 22])
        street(j, 0.019, i + s * 0.14, 30, 0.018, 0.1, 0xe1ac50);
    }
    for (let t of [-1, 1]) {
      let x = s * 6.45,
        z = t * 8.3;
      shape(x, y(z) + 2.8, z, 0.13, 5.6, 0.13, steel, rod);
      shape(x - s * 1.75, y(z) + 5.5, z, 3.6, 0.1, 0.1, steel);
      shape(x - s * 3.2, y(z) + 5, z, 0.41, 1.1, 0.4, 0x202728);
      for (let i = 0; i < 3; i++)
        shape(
          x - s * 3.2,
          y(z) + 5.33 - i * 0.33,
          z,
          0.235,
          0.235,
          0.42,
          [0xcc3424, 0x563520, 0x153b32][i],
          ball,
        );
      shape(x, y(z) + 3.6, z, 1.7, 0.36, 0.12, 0x135f53);
    }
  }
  let leaf = new T.PlaneGeometry(1, 1);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  let ctx = canvas.getContext("2d");
  for (let j = 0; j < 1250; j++) {
    let a = rand() * 6.28,
      r = rand() ** 1.15 * 119,
      x = 128 + Math.sin(a) * r,
      v = 128 + Math.cos(a) * r;
    ctx.fillStyle = "hsl(75, 23%, " + (rand() * 42 + 30) + "%)";
    ctx.beginPath();
    ctx.ellipse(x, v, 2 + rand() * 5, 1 + rand() * 3, a + rand(), 0, 6.29);
    ctx.fill();
  }
  let foliage = new T.MeshStandardMaterial({
    map: new T.CanvasTexture(canvas),
    side: T.DoubleSide,
    alphaTest: 0.45,
  });
  for (let [x, z] of trees) {
    shape(x, y(z) + 1.9, z, 0.24, 3.8, 0.24, 0x513e32, rod);
    for (let i = 0; i < 46; i++)
      shape(
        x + rand() * 2 - 1,
        y(z) + 3.35 + rand() * 2,
        z + rand() * 2 - 1,
        1 + rand(),
        1 + rand(),
        1.2,
        [0x84ac54, 0xb2c459, 0x99af71, 0x638045][i % 4],
        leaf,
        rand() * 5,
        rand() * 2 - 1,
      );
  }
  for (let [x, z, w] of cars) {
    let a = w > 2 ? Math.PI / 2 : 0,
      paint = [0x34617c, 0xd4d6d0, 0x74281e, 0x292c30, 0xada697][
        Math.floor(rand() * 5)
      ];
    function car(u, v, f, W, H, D, c, geo = auto) {
      return shape(
        x + Math.cos(a) * u + Math.sin(a) * f,
        y(z) + v,
        z + Math.cos(a) * f - Math.sin(a) * u,
        W,
        H,
        D,
        c,
        geo,
        a,
        -Math.atan(slope),
      );
    }
    car(0, 0.54, 0, 1.92, 0.56, 4.6, paint);
    car(0, 0.81, 0, 1.87, 0.18, 4.45, paint);
    car(0, 1.07, -0.18, 1.71, 0.52, 2.74, 0x243641);
    car(0, 1.37, -0.2, 1.67, 0.12, 2.13, paint);
    for (let s of [-1, 1]) {
      car(0, 1.12, -0.18 + s * 1.32, 1.67, 0.13, 0.92, 0x30434b).rotateX(
        s * 0.73,
      );
      car(s * 0.87, 1.07, -0.2, 0.05, 0.55, 0.1, paint);
      car(s * 0.65, 0.67, 2.31, 0.5, 0.16, 0.05, white);
      car(s * 0.66, 0.67, -2.31, 0.5, 0.16, 0.05, red);
      car(0, 0.4, s * 2.32, 1.83, 0.14, 0.1, steel);
      car(0, 0.63, s * 2.309, 0.8, 0.25, 0.02, steel);
      car(0, 0.58, s * 2.33, 0.45, 0.165, 0.04, white);
      for (let t of [-1, 1]) {
        car(s * 0.88, 0.37, t * 1.48, 0.72, 0.24, 0.72, 0x17171a, rod).rotateZ(
          Math.PI / 2,
        );
        car(
          s * 1.012,
          0.37,
          t * 1.48,
          0.44,
          0.035,
          0.44,
          0x919899,
          rod,
        ).rotateZ(Math.PI / 2);
      }
    }
  }
  // Bay, approach spans and two suspension towers
  shape(0, -6, -125, 440, 0.5, 130, 0x457d98);
  const bridge = 0xca4327;
  function cable(x1, h1, x2, h2, z, r) {
    let dx = x2 - x1,
      dh = h2 - h1;
    shape(
      (x1 + x2) / 2,
      (h1 + h2) / 2,
      z,
      r,
      Math.hypot(dx, dh),
      r,
      bridge,
    ).rotation.z = -Math.atan2(dx, dh);
  }
  for (let x of [-4, 74]) {
    for (let s of [-1, 1]) shape(x + s * 3, 13, -104, 1.04, 40, 2, bridge);
    for (let i = 0; i < 7; i++) shape(x, 6 + i * 4, -104, 6, 1, 1.9, bridge);
  }
  shape(0, 4, -104, 280, 1.35, 5, bridge);
  for (let k = -1; k < 2; k++)
    for (let i = 0; i < 39; i++) {
      let x = -4 + k * 78 + i * 2,
        high = (t) => 8 + 23 * (t / 19.5 - 1) ** 2;
      cable(x, high(i), x + 2, high(i + 1), -104, 0.34);
      cable(x, 4, x, high(i), -104, 0.089);
    }
  for (let i = 0; i < 100; i++) {
    let x = (rand() - 0.5) * 220,
      z = (rand() - 0.5) * 195;
    if (Math.abs(x) < 64 && z < 64) continue;
    let h = 12 + rand() ** 2 * 55;
    shape(x, h / 2 - 6, z, 12, h, 12, 0x78919f);
    for (let j = 1; j < h / 3; j++)
      shape(x, j * 3 - 6, z, 12.2, 0.46, 12.2, 0xc1ced5);
  }
  for (let [geom, items] of sets) {
    let mesh = new T.InstancedMesh(
      geom,
      geom === leaf ? foliage : new T.MeshStandardMaterial(),
      items.length,
    );
    items.forEach(([o, c], i) => {
      o.updateMatrix();
      mesh.setMatrixAt(i, o.matrix);
      mesh.setColorAt(i, new T.Color(c));
    });
    mesh.castShadow = mesh.receiveShadow = true;
    scene.add(mesh);
  }
}
