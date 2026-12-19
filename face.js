import * as T from "three";
const face = new T.BufferGeometry(),
  pos = [],
  uv = [],
  index = [];
const gauss = (x, a, r) => Math.exp(-(((x - a) / r) ** 2));
for (let j = 0; j <= 56; j++)
  for (let i = 0; i <= 64; i++) {
    let t = j / 56,
      u = i / 32 - 1,
      theta = u * 1.68;
    let X =
      Math.sin(theta) *
      (0.105 - 0.035 * gauss(t, 1.04, 0.19) - 0.019 * gauss(t, -0.04, 0.16));
    let v = Math.abs(X);
    let Y = 0.109 - 0.252 * t + 0.037 * u * u * t ** 4;
    let nose =
      0.034 * gauss(X, 0, 0.018) * gauss(t, 0.58, 0.082) +
      0.016 * gauss(X, 0, 0.012) * gauss(t, 0.465, 0.14);
    let detail =
      nose +
      0.009 * gauss(t, 0.78, 0.054) * gauss(X, 0, 0.038) +
      0.008 * gauss(t, 0.92, 0.08) * gauss(X, 0, 0.044) +
      0.009 * gauss(t, 0.32, 0.065) -
      0.01 * gauss(t, 0.39, 0.05) * gauss(v, 0.043, 0.023);
    let Z =
      -0.018 -
      0.114 * Math.cos(theta) * (0.99 - 0.135 * gauss(t, 1.01, 0.09)) -
      detail;
    pos.push(X, Y, Z);
    uv.push(0.5 - X * 3.94, 1 - t);
    let n = j * 65 + i;
    if (i && j) index.push(n - 66, n - 65, n, n - 66, n, n - 1);
  }
face.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
face.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
face.setIndex(index);
face.computeVertexNormals();
const skins = new Map(),
  files = new Map();
export function portrait(id) {
  const n = id < 2 ? id : 2 + Math.floor((id - 2) / 4);
  return {
    url: "/face" + (n || "") + ".png",
    tile: id < 2 ? -1 : (id - 2) % 4,
  };
}
export function addFace(head, id = 0) {
  if (!skins.has(id)) {
    const { url, tile } = portrait(id);
    if (!files.has(url)) files.set(url, new T.TextureLoader().load(url));
    const texture = files.get(url);
    texture.colorSpace = T.SRGBColorSpace;
    const geometry = face.clone();
    if (tile >= 0) {
      const u = geometry.attributes.uv;
      for (let j = 0; j < u.count; j++)
        u.setXY(
          j,
          (u.getX(j) + (tile % 2)) / 2,
          (u.getY(j) * 0.996 + 0.002 + 1 - Math.floor(tile / 2)) / 2,
        );
    }
    skins.set(id, [
      geometry,
      new T.MeshStandardMaterial({
        map: texture,
        roughness: 0.72,
        emissiveMap: texture,
        emissive: 0x898989,
      }),
    ]);
  }
  head.add(new T.Mesh(...skins.get(id)));
}
export function weave() {
  let canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  const c = canvas.getContext("2d");
  c.fillStyle = "#b6b8ad";
  c.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 100; i++) {
    let x = Math.random() * 256,
      y = Math.random() * 256;
    c.fillStyle = ["#d6d3b8", "#85857b", "#73766a", "#989a91"][i % 4];
    for (let j = 0; j < 23; j++)
      c.fillRect(x + Math.random() * 24, y + Math.random() * 18, 6, 5);
  }
  let a = c.getImageData(0, 0, 256, 256);
  for (let i = 0; i < a.data.length; i += 4) {
    let n = Math.random() * 50 - 25;
    for (let k = 0; k < 3; k++) a.data[i + k] += n;
  }
  c.putImageData(a, 0, 0);
  let tex = new T.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = T.RepeatWrapping;
  tex.repeat.set(2, 1);
  return tex;
}
