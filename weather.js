import * as T from "three";
export function climate(scene, sun, cam) {
  const sky = scene.background,
    ctx = sky.image.getContext("2d");
  const hemi = scene.children.find((o) => o.isHemisphereLight);
  const road = scene.children.find((o) => o.geometry?.type === "PlaneGeometry");
  const shops = scene.children.find((o) =>
    o.material?.map?.image?.src?.endsWith("block.png"),
  );
  const lamps = [];
  scene.userData.lamps = [];
  const lens = new T.MeshBasicMaterial({ color: 0xffd799 });
  const pole = new T.MeshStandardMaterial({ color: 0x293039 });
  for (const z of [-35, 0, 35])
    for (const x of [-6.35, 6.35]) {
      const y = z * 0.079;
      const light = new T.PointLight(0xffb36b, 0, 17, 2);
      light.position.set(x * 0.8, y + 4.38, z);
      const bulb = new T.Mesh(new T.SphereGeometry(0.2, 10, 7), lens);
      bulb.position.copy(light.position);
      const stand = new T.Mesh(
        new T.CylinderGeometry(0.052, 0.084, 4.65, 8),
        pole,
      );
      stand.position.set(x, y + 2.31, z);
      const arm = new T.Mesh(new T.BoxGeometry(1.41, 0.09, 0.085), pole);
      arm.position.set(0.9 * x, y + 4.57, z);
      scene.add(stand, arm, bulb, light);
      lamps.push(light);
      scene.userData.lamps.push([stand, arm, bulb, light]);
    }
  const n = 1700,
    arr = new Float32Array(n * 6),
    geo = new T.BufferGeometry();
  const position = new T.BufferAttribute(arr, 3);
  geo.setAttribute("position", position);
  const drops = new T.LineSegments(
    geo,
    new T.LineBasicMaterial({
      color: 0xb3d5ef,
      transparent: true,
      depthWrite: false,
    }),
  );
  drops.frustumCulled = false;
  scene.add(drops);
  let prev = -1;
  const blend = (a, b, t) => new T.Color(a).lerp(new T.Color(b), t);
  return function update(seconds) {
    const time = seconds % 360,
      angle = (time * Math.PI) / 180;
    const day = T.MathUtils.smoothstep(Math.cos(angle), -0.27, 0.49);
    const dusk = 4 * day * (1 - day);
    const wet = T.MathUtils.clamp((Math.sin(angle * 3) - 0.25) * 3, 0, 1);
    const step = Math.floor(time * 4);
    if (prev !== step) {
      prev = step;
      const horizon = blend(0x28354f, 0xd1e6f3, day)
        .lerp(new T.Color(0xfca478), dusk * 0.75)
        .lerp(new T.Color(0x707983), wet * 0.44);
      const top = blend(0x080e21, 0x579bcd, day).lerp(
        new T.Color(0x484f5b),
        wet * 0.74,
      );
      let grad = ctx.createLinearGradient(0, 0, 0, 340);
      grad.addColorStop(0, top.getStyle());
      grad.addColorStop(0.9, horizon.getStyle());
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 4, 512);
      sky.needsUpdate = true;
      scene.fog.color.copy(horizon);
      scene.fog.density = 0.0063 + wet * 0.004;
      sun.intensity = (0.47 + day * 2.13) * (1 - 0.64 * wet);
      sun.position.set(
        -36 * Math.cos(angle),
        20 + day * 32,
        25 + 16 * Math.sin(angle),
      );
      sun.color.copy(
        blend(0x93baff, 0xffe7c4, day).lerp(new T.Color(0xff995c), dusk),
      );
      hemi.intensity = 0.57 + day * 1.2;
      hemi.color.copy(blend(0x91b5fc, 0xfff7ef, day));
      hemi.groundColor.copy(blend(0x536384, 0xaf917b, day));
      for (let light of lamps) light.intensity = (1 - day) * 84 + wet * 15;
      lens.color.copy(blend(0xffde95, 0xd6d5c8, day));
      if (shops) {
        shops.material.emissiveMap = shops.material.map;
        shops.material.emissive
          .setRGB(0.19, 0.11, 0.04)
          .multiplyScalar(1 - day);
      }
      road.material.roughness = 0.91 - 0.76 * wet;
      road.material.color.copy(blend(0x686762, 0x393f49, wet));
    }
    drops.visible = wet > 0;
    if (!drops.visible) return;
    drops.material.opacity = 0.32 * wet;
    drops.position.copy(cam.position);
    for (let i = 0; i < n; i++) {
      let j = i * 6,
        h = 10 - ((i * 0.879 + time * 13) % 15);
      arr[j] = ((i * 7.432) % 22) - 11 + h * 0.074;
      arr[j + 1] = h;
      arr[j + 2] = ((i * 2.9289) % 23) - 11;
      arr[j + 3] = arr[j] + 0.024;
      arr[j + 4] = h + 0.31;
      arr[j + 5] = arr[j + 2];
    }
    position.needsUpdate = true;
  };
}
