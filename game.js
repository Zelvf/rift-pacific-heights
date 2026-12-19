import * as T from "three";
import nacl from "tweetnacl";
import bs58 from "bs58";
import { city } from "./city.js";
import { unlock, impact, sample, soundToggle } from "./audio.js";
import { reset, identify, status as updateHUD } from "./hud.js";
import { operator, uniforms } from "./operator.js";
import { elevation } from "./map.mjs";
const $ = (id) => document.getElementById(id),
  txt = (id, t) => ($(id).textContent = t);
function missions(open) {
  $("campaigns").classList.toggle("open", open);
  $("showMissions").setAttribute("aria-expanded", String(open));
  if (open) $("hideMissions").focus({ preventScroll: true });
  else $("showMissions").focus({ preventScroll: true });
}
$("showMissions").onclick = () => missions(true);
$("hideMissions").onclick = () => missions(false);
addEventListener("keydown", (e) => {
  if (e.key === "Escape" && $("campaigns").classList.contains("open"))
    missions(false);
});
const scene = new T.Scene(),
  cam = new T.PerspectiveCamera(70, 1, 0.035, 330),
  gl = new T.WebGLRenderer({ antialias: true });
document.body.append(gl.domElement);
scene.add(cam);
cam.rotation.order = "YXZ";
onresize = () => {
  gl.setPixelRatio(Math.min(devicePixelRatio, 1.6));
  gl.setSize(innerWidth, innerHeight);
  cam.aspect = innerWidth / innerHeight;
  cam.updateProjectionMatrix();
};
onresize();
scene.background = new T.Color(0x93c7db);
scene.fog = new T.FogExp2(0xffdfb7, 0.015);
const sun = new T.DirectionalLight(0xffe2ba, 2.65);
sun.position.set(-30, 46, -24);
scene.add(sun, new T.HemisphereLight(0xfff6ec, 0xb19682, 1.8));
gl.shadowMap.enabled = true;
gl.shadowMap.type = T.PCFShadowMap;
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, {
  left: -55,
  right: 55,
  top: 55,
  bottom: -55,
});
sun.shadow.normalBias = 0.035;
function group(g = scene) {
  let a = new T.Group();
  g.add(a);
  return a;
}
let cube = new T.BoxGeometry(),
  mats = new Map();
function box(g, x, y, z, w, h, d, color, geo = cube) {
  if (!mats.has(color))
    mats.set(color, new T.MeshStandardMaterial({ color, roughness: 0.8 }));
  let o = new T.Mesh(geo, mats.get(color));
  o.position.set(x, y, z);
  o.scale.set(w, h, d);
  g.add(o);
  o.castShadow = o.receiveShadow = true;
  return o;
}
const dark = 0x222c30,
  iron = 0x465157,
  yellow = 0xf89825;
city(scene, sun);
let hero = operator(scene, 0);
const gun = group(cam);
function part(x, y, z, w, h, d, c) {
  return box(gun, x, y, z, w, h, d, c);
}
part(0, 0, 0, 0.14, 0.16, 0.52, dark);
part(0, 0.02, -0.42, 0.115, 0.118, 0.38, iron);
part(0, 0.03, -0.69, 0.058, 0.058, 0.22, dark);
part(0, 0.03, -0.82, 0.078, 0.078, 0.09, iron);
part(0, -0.145, -0.14, 0.095, 0.23, 0.14, iron).rotation.x = -0.23;
part(0, 0.09, -0.16, 0.085, 0.035, 0.83, 0x121a1e);
for (let i = 0; i < 21; i++)
  part(0, 0.115, -0.56 + i * 0.038, 0.1, 0.014, 0.017, iron);
for (let i = 0; i < 8; i++)
  part(-0.06, 0.025, -0.57 + i * 0.043, 0.01, 0.032, 0.026, dark);
for (let s of [-1, 1]) part(s * 0.054, 0.178, -0.1, 0.018, 0.13, 0.056, dark);
part(0, 0.241, -0.1, 0.125, 0.02, 0.06, dark);
part(0, 0.135, -0.56, 0.012, 0.045, 0.018, yellow);
part(-0.074, 0, -0.02, 0.012, 0.05, 0.19, yellow);
const sleeve = box(
  gun,
  -0.16,
  -0.16,
  -0.25,
  0.176,
  0.18,
  0.64,
  0x545647,
  new T.SphereGeometry(0.5, 20, 18),
);
sleeve.rotation.y = -0.42;
for (let i = 0; i < 4; i++)
  box(
    gun,
    -0.121 + i * 0.006,
    -0.115 + i * 0.006,
    -0.332 - i * 0.017,
    0.153,
    0.149,
    0.077,
    0x333633,
    new T.SphereGeometry(0.5, 16, 12),
  ).rotation.y = -0.42;
part(-0.09, -0.065, -0.43, 0.138, 0.145, 0.17, dark);
const flash = part(0, 0.03, -0.92, 0.13, 0.13, 0.2, yellow);
flash.material = new T.MeshBasicMaterial({ color: 0xffe590 });
// End of geometry
import { climate } from "./weather.js";
const weather = climate(scene, sun, cam);
let timeOffset = 0;
const ws = new WebSocket(
  (location.protocol === "https:" ? "wss://" : "ws://") + location.host,
);
const send = (type, data = {}) => {
  if (ws.readyState === 1) ws.send(JSON.stringify({ type, ...data }));
};
let id,
  key,
  pub,
  balance = 0,
  queued = false,
  paying = false,
  playing = false,
  me,
  a = 0,
  b = 0,
  keys = {},
  fire = false,
  aim = false,
  kick = 0,
  models = new Map(),
  audio,
  local,
  feedTimer;
import { watch } from "./stream-client.js";
let streamHost,
  disconnect,
  requesting = false;
$("view").onkeydown = (e) => {
  if (e.key === "Enter" || e.key === " ") {
    e.preventDefault();
    $("view").click();
  }
};
function fallback() {
  const close = disconnect;
  disconnect = null;
  requesting = false;
  streamHost = null;
  close?.();
  send("view", { on: false });
  txt("view", "Browser 3D");
  gl.domElement.style.display = "";
}
$("view").onclick = () => {
  if (streamHost || requesting) {
    fallback();
    return;
  }
  requesting = true;
  txt("view", "Connecting…");
  send("view", { on: true });
};
const notice = (t) => txt("notice", t),
  refresh = () => send("balance");
function buttons() {
  $("enter").disabled = paying || !id || playing;
  $("practice").disabled = paying || queued || !id;
  txt(
    "enter",
    queued
      ? "Leave queue & refund"
      : paying
        ? "Confirming entry…"
        : "Enter lobby  /  0.1 SOL  ›",
  );
}
$("name").value =
  localStorage.callsign || "Scout" + Math.floor(Math.random() * 999);
function prepare() {
  localStorage.callsign = $("name").value;
  unlock();
  return { name: $("name").value };
}
$("practice").onclick = () => send("practice", prepare());
$("wallet").onclick = () => {
  refresh();
  $("panel").showModal();
};
$("copy").onclick = async () => {
  await navigator.clipboard.writeText(pub);
  txt("copy", "Copied");
};
$("close").onclick = () => $("panel").close();
$("enter").onclick = () => {
  if (queued) return send("leave");
  if (balance < 101000000) {
    notice("Fund the game wallet with test SOL, then refresh its balance.");
    return $("wallet").click();
  }
  paying = true;
  buttons();
  send("offer", prepare());
};
function avatar(p) {
  if (hero.userData.appearance === p.face + "-" + p.color) return;
  scene.remove(hero);
  hero = operator(scene, 0, p.face, p.color);
  hero.userData.appearance = p.face + "-" + p.color;
  sleeve.material.color.setHex(uniforms[p.color]);
  identify(p);
}
function end() {
  playing = fire = aim = false;
  keys = {};
  me = null;
  reset();
  clearInput();
  document.exitPointerLock?.();
  $("hud").hidden = true;
  $("lobby").hidden = false;
  for (let g of models.values()) scene.remove(g);
  models.clear();
  buttons();
}
ws.onclose = () => {
  fallback();
  id = null;
  end();
  notice("Connection closed. Reload to reconnect.");
  txt("online", "Offline");
};
ws.onmessage = (e) => {
  let m = JSON.parse(e.data);
  if (m.clock) timeOffset = m.clock - Date.now() / 1000;
  if (m.streamLost) {
    fallback();
    notice("Unreal renderer unavailable. Browser 3D active.");
    return;
  }
  if (m.signal && requesting) {
    disconnect = watch(
      m.signal,
      (host) => {
        streamHost = host;
        requesting = false;
        txt("view", "Unreal connected");
      },
      fallback,
    );
  }
  if (m.id) {
    id = m.id;
    avatar(m);
    local = m.local;
    let k = local ? "riftLocal" : "riftDev";
    key = localStorage[k]
      ? nacl.sign.keyPair.fromSeed(bs58.decode(localStorage[k]))
      : nacl.sign.keyPair();
    localStorage[k] = bs58.encode(key.secretKey.slice(0, 32));
    pub = bs58.encode(key.publicKey);
    txt("address", pub);
    txt("network", local ? "Local validator" : "Solana devnet");
    send("wallet", { pub });
    notice("0.00001 SOL total fees • Test funds only");
    buttons();
  }
  if (m.balance !== undefined) {
    balance = m.balance;
    txt("wallet", (balance / 1e9).toFixed(5) + " SOL  /  Wallet ↗");
  }
  if (m.history) {
    let h = $("history");
    h.replaceChildren();
    for (let r of m.history) {
      let l = document.createElement("a"),
        mine = r.to === pub;
      l.textContent =
        (mine ? r.reason + " +0.1" : r.owner === pub ? "Entry −0.1" : "") +
        " · " +
        r.state;
      if (!local) {
        l.target = "_blank";
        l.rel = "noopener";
        l.href =
          "https://explorer.solana.com/tx/" +
          ((mine && r.payout) || r.entry) +
          "?cluster=devnet";
      }
      h.append(l, document.createElement("br"));
    }
  }
  if (m.error) {
    notice(m.error);
    paying = false;
    buttons();
  }
  if (m.queue) {
    txt(
      "online",
      m.active + " live / " + m.limit + "  ·  " + m.queue.length + " waiting",
    );
    txt("roster", m.queue.join("   •   "));
    if (queued)
      notice(
        m.active
          ? "Waiting for a free slot…"
          : "Waiting room · First opponent starts the fight",
      );
  }
  if (m.message && paying) {
    let bytes = Uint8Array.from(atob(m.message), (c) => c.charCodeAt(0));
    if (
      bytes.length !== 150 ||
      bs58.encode(bytes.slice(4, 36)) !== pub ||
      bytes.slice(68, 100).some(Boolean) ||
      String(bytes.slice(0, 4)) !== "1,0,1,3" ||
      String(bytes.slice(132, 142)) !== "1,2,2,0,1,12,2,0,0,0" ||
      new DataView(bytes.buffer).getBigUint64(142, true) !== 100005000n
    ) {
      paying = false;
      buttons();
      return notice("Unexpected payment request blocked");
    }
    send("pay", {
      signature: btoa(
        String.fromCharCode(...nacl.sign.detached(bytes, key.secretKey)),
      ),
    });
  }
  if (m.status) {
    queued = m.status === "Queued";
    txt("title", queued ? "WAITING ROOM" : "OPEN SEASON");
    $("name").disabled = queued;
    $("campaigns").hidden = queued;
    $("showMissions").hidden = queued;
    paying = false;
    buttons();
    notice(
      m.error ||
        (queued
          ? "Waiting for an opponent…"
          : "Refund requested · Check wallet history"),
    );
    setTimeout(refresh, 3500);
  }
  if (m.start) {
    playing = true;
    avatar(m);
    reset();
    clearInput();
    sniper = false;
    queued = false;
    $("name").disabled = false;
    $("campaigns").hidden = false;
    $("showMissions").hidden = false;
    a = m.a;
    b = m.b;
    me = null;
    $("hud").hidden = false;
    $("lobby").hidden = true;
    txt("feed", "");
    if ($("panel").open) $("panel").close();
    if (!touch && !$("options").open)
      gl.domElement.requestPointerLock?.()?.catch(() => {});
  }
  if (m.state && playing) {
    me = m.state.find((p) => p.id === id);
    for (let p of m.state)
      if (p !== me) {
        if (!models.has(p.id))
          models.set(p.id, operator(scene, p.face + 1, p.face, p.color));
        let g = models.get(p.id);
        g.visible = true;
        g.update(p);
      }
    for (let [k, g] of models)
      if (!m.state.some((p) => p.id === k)) {
        scene.remove(g);
        models.delete(k);
      }
    updateHUD(m, me, a, touch || padMode);
  }
  if (m.damage) {
    impact(false);
    $("hud").style.boxShadow = "inset 0 0 100px #e32b11";
    setTimeout(() => ($("hud").style.boxShadow = ""), 170);
  }
  if (m.hit) {
    impact(true);
    txt("cross", "×");
    setTimeout(() => txt("cross", "+"), 130);
  }
  if (m.feed) {
    txt("feed", m.feed);
    clearTimeout(feedTimer);
    feedTimer = setTimeout(() => txt("feed", ""), 2800);
  }
  if (m.result) {
    end();
    txt("title", m.result.toUpperCase());
    notice(
      m.kills +
        (m.kills === 1 ? " kill • " : " kills • ") +
        (m.practice
          ? "Practice complete"
          : (m.kills * 0.1).toFixed(1) +
            " SOL earned • Check wallet for settlement"),
    );
    setTimeout(refresh, 6000);
  }
};
let touch = matchMedia("(pointer:coarse)").matches,
  stick = [0, 0],
  held = {},
  padMode = false,
  lastPad = {},
  pendingUse = false,
  sniper = false,
  quickFire = false;
const focused = () => playing && !$("options").open;
const clearInput = () => {
  keys = {};
  stick = [0, 0];
  held = {};
  fire = aim = quickFire = pendingUse = false;
  $("pad").firstElementChild.style.transform = "";
};
const scope = () => sniper && !aim && !me?.loading && !me?.climbing;
function rotate(x, y, factor = 1) {
  const speed = (scope() ? 0.00042 : aim ? 0.0012 : 0.0022) * factor;
  a -= x * speed;
  b = T.MathUtils.clamp(b - y * speed, -1.45, 1.45);
}
$("opt").onclick = $("settings").onclick = (e) => {
  e.preventDefault();
  clearInput();
  document.exitPointerLock?.();
  $("options").showModal();
};
$("done").onclick = () => $("options").close();
$("quit").onclick = () => send("leave");
$("testSound").onclick = sample;
document.addEventListener("pointerdown", unlock, { capture: true });
onkeydown = (e) => {
  if (!focused()) return;
  unlock();
  if (e.code.startsWith("Arrow") || e.code === "Space") e.preventDefault();
  if (!e.repeat) {
    if (e.code === "KeyE") pendingUse = true;
    if (e.code === "Digit1") sniper = false;
    if (e.code === "Digit2") sniper = true;
    if (e.code === "KeyM") soundToggle();
    if (e.code === "KeyQ" && !document.pointerLockElement) send("leave");
  }
  keys[e.code] = true;
};
onkeyup = (e) => (keys[e.code] = false);
onblur = clearInput;
oncontextmenu = (e) => {
  if (playing) e.preventDefault();
};
onmousedown = (e) => {
  if (
    !focused() ||
    e.target.closest("button,#touch,dialog") ||
    e.sourceCapabilities?.firesTouchEvents
  )
    return;
  if (!document.pointerLockElement) {
    gl.domElement.requestPointerLock?.()?.catch(() => {});
    return;
  }
  if (e.button === 0) fire = quickFire = true;
  if (e.button === 2) aim = true;
};
onmouseup = (e) => {
  if (e.button === 0) fire = false;
  if (e.button === 2) aim = false;
};
onmousemove = (e) => {
  if (focused() && document.pointerLockElement)
    rotate(e.movementX, e.movementY);
};
document.onpointerlockchange = clearInput;
const bind = (el, down, move, up) => {
  let pid;
  el.onpointerdown = (e) => {
    if (!focused() || pid != null) return;
    e.preventDefault();
    touch = true;
    pid = e.pointerId;
    el.setPointerCapture(pid);
    down(e);
  };
  el.onpointermove = (e) => {
    if (e.pointerId === pid) move(e);
  };
  el.onlostpointercapture =
    el.onpointerup =
    el.onpointercancel =
      (e) => {
        if (e.pointerId === pid) {
          pid = null;
          up();
        }
      };
};
let lastX, lastY;
bind(
  $("look"),
  (e) => {
    lastX = e.clientX;
    lastY = e.clientY;
  },
  (e) => {
    rotate(e.clientX - lastX, e.clientY - lastY, 2.5);
    lastX = e.clientX;
    lastY = e.clientY;
  },
  () => {},
);
function drag(e) {
  const r = $("pad").getBoundingClientRect();
  let x = ((e.clientX - r.left) / r.width) * 2 - 1,
    y = ((e.clientY - r.top) / r.height) * 2 - 1;
  let d = Math.max(0.65, Math.hypot(x, y));
  stick = [x / d, -y / d];
  $("pad").firstElementChild.style.transform =
    "translate(" + stick[0] * 30 + "px," + -stick[1] * 30 + "px)";
}
bind($("pad"), drag, drag, () => {
  stick = [0, 0];
  $("pad").firstElementChild.style.transform = "";
});
for (let el of document.querySelectorAll("[data-btn]")) {
  let key = el.dataset.btn;
  bind(
    el,
    () => {
      held[key] = true;
      if (key === "fire") quickFire = true;
      if (key === "switch") sniper = !sniper;
      if (key === "use") pendingUse = true;
    },
    () => {},
    () => (held[key] = false),
  );
}
setInterval(() => {
  if (!playing) return;
  const pad = Array.from(navigator.getGamepads?.() || []).find(Boolean);
  const down = (i) => !!pad?.buttons[i]?.pressed;
  const axis = (i) => (Math.abs(pad?.axes[i] || 0) > 0.15 ? pad.axes[i] : 0);
  padMode = !!pad;
  if (!focused()) {
    send("input", { a, b, sniper });
    return;
  }
  if (down(3) && !lastPad.y) sniper = !sniper;
  if (down(0) && !lastPad.a) pendingUse = true;
  lastPad = { y: down(3), a: down(0) };
  if (pad) rotate(axis(2) * 35, axis(3) * 35);
  if (!document.pointerLockElement) aim = !!(held.aim || down(6));
  let usingFire = fire || quickFire || down(7) || held.fire || keys.Space;
  send("input", {
    a,
    b,
    fire: !!usingFire,
    aim,
    dx:
      stick[0] +
      axis(0) +
      Number(!!(keys.KeyD || keys.ArrowRight || down(15))) -
      Number(!!(keys.KeyA || keys.ArrowLeft || down(14))),
    dz:
      stick[1] -
      axis(1) +
      Number(!!(keys.KeyW || keys.ArrowUp || down(12))) -
      Number(!!(keys.KeyS || keys.ArrowDown || down(13))),
    run: !!(keys.ShiftLeft || keys.ShiftRight || held.run || down(4)),
    reload: !!(keys.KeyR || held.reload || down(2)),
    sniper,
    use: pendingUse,
  });
  pendingUse = quickFire = false;
}, 33);
setInterval(() => {
  if (!playing && id) refresh();
}, 20000);
function render(t) {
  requestAnimationFrame(render);
  if (!playing && t - (render.last || 0) < 50) return;
  render.last = t;
  $("scope").hidden = !me || !scope();
  if (streamHost) {
    streamHost.style.display = me ? "block" : "none";
    if (me) return;
  }
  hero.visible = !me;
  hero.animate(t);
  for (let g of models.values()) g.animate(t);
  gun.visible = !!me && !scope() && !me.climbing;
  flash.visible = !!me?.shot;
  if (me) {
    cam.position.set(me.x, 1.6 + me.y, me.z);
    cam.rotation.set(b, a, 0, "YXZ");
    gun.position.set(
      aim ? 0 : 0.27,
      (aim ? -0.19 : -0.29) +
        (me.loading ? -0.32 : 0) +
        0.006 * Math.sin(t / 210),
      -0.48 + (me.shot ? 0.045 : 0),
    );
    gun.rotation.set(
      me.loading ? -0.52 : me.shot ? 0.025 : 0,
      aim ? 0 : 0.09,
      0,
    );
  } else {
    cam.position.set(1.8, 1.24 + elevation(29), 29);
    cam.lookAt(-1.5 + Math.sin(t * 0.00016) * 0.6, 2.6, -15);
    hero.position.set(
      1.63 + cam.aspect * (innerWidth <= 760 ? 0.44 : 0.005),
      elevation(27.05),
      27.05,
    );
    hero.rotation.y = 2.42;
  }
  cam.fov = me ? (scope() ? 12 : aim ? 42 : 72) : 52;
  cam.updateProjectionMatrix();
  weather(Date.now() / 1000 + timeOffset);
  gl.render(scene, cam);
}
requestAnimationFrame(render);
