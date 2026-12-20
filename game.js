import "./icons.js";
import {
  resetMatchHud,
  showAward,
  syncTags,
  drawMatchHud,
} from "./match-hud.js";
import * as T from "three";
import nacl from "tweetnacl";
import bs58 from "bs58";
import { city } from "./city.js";
import { unlock, impact, sample, soundToggle, foley } from "./audio.js";
import { reset, identify, status as updateHUD } from "./hud.js";
import { operator, uniforms } from "./operator.js";
import { elevation } from "./map.mjs";
const $ = (id) => document.getElementById(id),
  txt = (id, t) =>
    (($(id).querySelector(".btnLabel") || $(id)).textContent = t);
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
import { damageScene } from "./damage.js";
const damage = damageScene(scene);
let timeOffset = 0,
  broken = 0,
  fallen = 0,
  streakTimer,
  previousShot = 0,
  shakeAt = -200,
  lastRound = -1000,
  combo = 0,
  board = "";
const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
$("shake").value = localStorage.cameraShake ?? (reduced ? 0 : 55);
$("shake").onchange = () => (localStorage.cameraShake = $("shake").value);
function leaders(state) {
  const ranked = [...state]
    .sort((x, y) => y.kills - x.kills || x.name.localeCompare(y.name))
    .slice(0, 5);
  const signature = JSON.stringify(ranked.map((p) => [p.id, p.kills]));
  if (board === signature) return;
  board = signature;
  $("ranks").replaceChildren(
    ...ranked.map((p) => {
      const row = document.createElement("li"),
        num = document.createElement("span");
      num.textContent = p.kills;
      row.textContent = p.id === id ? "YOU" : p.name;
      if (p.id === id) row.style.color = "#71f4d3";
      row.append(num);
      return row;
    }),
  );
}

import {
  current,
  ensure,
  listSaved,
  openPlayerWallet,
  restore,
  signIn,
  signOut,
  walletPanel,
  refreshBalance,
  setBalanceReader,
  approveEntry,
} from "./wallet.js";
const vault = document.documentElement.dataset.escrow;
const free = document.documentElement.dataset.free === "1";
if (vault) $("career").hidden = false;
$("seeRankings").onclick = () => {
  $("careerDialog").showModal();
  $("rankingRows").scrollTop = 0;
};
$("closeRankings").onclick = () => $("careerDialog").close();
function showRankings({ top, me, myIndex }) {
  const span = (t) => {
    const node = document.createElement("span");
    node.textContent = t;
    return node;
  };
  for (const [list, count] of [
    ["topThree", 3],
    ["rankingRows", 50],
  ]) {
    const rows = top.slice(0, count).map(({ rank, name, kills }, index) => {
      const row = document.createElement("div");
      row.className = "rankGrid" + (index === myIndex ? " mine" : "");
      row.append(
        span(String(rank).padStart(2, "0")),
        span(name + (index === myIndex ? " · YOU" : "")),
        span(kills.toLocaleString()),
      );
      return row;
    });
    if (!rows.length) {
      const empty = document.createElement("p");
      empty.textContent = "No kills yet. Take the first spot.";
      rows.push(empty);
    }
    $(list).replaceChildren(...rows);
  }
  for (const key of ["quickRank", "personalRank"]) {
    $(key).hidden = !me;
    if (me)
      $(key).replaceChildren(
        span(me.rank ? "Your rank  #" + me.rank : "Unranked"),
        span(me.kills + " " + (me.kills === 1 ? "kill" : "kills")),
      );
  }
}
const roomCode = /^#[a-zA-Z0-9-]{5,40}$/.test(location.hash)
  ? location.hash.slice(1).toLowerCase()
  : "public";
if (free) {
  $("invite").hidden = false;
  txt("network", "Free play / " + roomCode);
  window.addEventListener("hashchange", () => location.reload());
}
const ws = new WebSocket(
  (location.protocol === "https:" ? "wss://" : "ws://") +
    location.host +
    (vault ? "/play/mainnet" : free ? "/play/" + roomCode : ""),
);
const send = (type, data = {}) => {
  if (ws.readyState === 1) ws.send(JSON.stringify({ type, ...data }));
};
let balanceRequest = 0,
  balanceReply;
function readBalance(address) {
  return new Promise((resolve, reject) => {
    const request = ++balanceRequest;
    const timeout = setTimeout(() => finish(null), 10500);
    const finish = (m) => {
      if (m && (m.balanceId !== request || m.owner !== address)) return;
      clearTimeout(timeout);
      if (balanceReply === finish) balanceReply = null;
      if (Number.isSafeInteger(m?.lamports) && m.lamports >= 0)
        resolve(m.lamports);
      else reject(Error("Balance unavailable"));
    };
    balanceReply?.(null);
    balanceReply = finish;
    send("playerBalance", { request });
  });
}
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
  refresh = () => (free || vault ? refreshBalance() : send("balance"));
function buttons() {
  $("enter").disabled = paying || !id || playing || (unavailable && !queued);
  $("practice").disabled = paying || queued || !id;
  txt(
    "enter",
    queued
      ? free
        ? "Leave waiting room"
        : "Leave queue & refund"
      : paying
        ? "Confirming entry…"
        : free
          ? "Join match · Free"
          : unavailable
            ? "Paid entry paused"
            : vault
              ? "Play"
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
let unavailable = !!vault;
async function checkPaid() {
  if (!vault) return;
  try {
    const response = await fetch("/health", {
      cache: "no-store",
      signal: AbortSignal.timeout(12000),
    });
    const info = await response.json();
    unavailable = info.escrow !== vault || info.status !== "ready";
  } catch {
    unavailable = true;
  }
  buttons();
}
if (vault)
  setInterval(() => {
    if (!paying && !queued && !playing) checkPaid();
  }, 30000);
let nonce,
  nonceTime = 0,
  authVersion = 1,
  joining = false,
  choice;
function invite() {
  const link = location.href;
  navigator.clipboard.writeText(link).then(
    () => notice("Room link copied. Send it to your friends."),
    () => prompt("Copy your room link", link),
  );
}
$("invite").onclick = (e) => {
  e.preventDefault();
  invite();
};
function chooseAccount() {
  if (!choice)
    choice = new Promise((resolve) => {
      $("accounts").onclose = () => {
        choice = null;
        resolve(!!current());
      };
      $("accountStatus").textContent = "";
      $("accounts").showModal();
      listSaved().catch(() => {});
    });
  return choice;
}
$("dismissAccount").onclick = () => $("accounts").close();
let selecting = false;
async function select(fn) {
  if (selecting) return;
  selecting = true;
  const dialog = choice;
  const auth = async (type, data) => {
    if (choice !== dialog || !$("accounts").open)
      throw Error("Sign-in cancelled.");
    const response = await requestAuth(type, data);
    if (choice !== dialog || !$("accounts").open) {
      send("logout");
      throw Error("Sign-in cancelled.");
    }
    return response;
  };
  try {
    $("accountStatus").textContent = "Waiting for approval…";
    const result = await fn(auth);
    if (!result) {
      $("accountStatus").textContent = "No account opened.";
      return;
    }
    $("accounts").close();
  } catch (e) {
    $("accountStatus").textContent = e.message;
    if (vault) listSaved().catch(() => {});
  } finally {
    selecting = false;
  }
}
function resumeSaved() {
  select(async (auth) => {
    const record =
      (await restore(true, auth)) ||
      (!vault && !free && localStorage.riftDev ? await ensure() : null);
    if (!record)
      throw Error(
        "No PvP browser wallet here. Sign in with your wallet app or create an account.",
      );
    return record;
  });
}
if (vault) {
  $("savedList").onchange = () => {
    if ($("savedList").value) resumeSaved();
  };
} else $("resumeWallet").onclick = resumeSaved;
$("createAccount").onclick = () => select((auth) => ensure(true, auth));
let authRequest = 0,
  authReply,
  signing = false;
function requestAuth(type, data = {}, automatic = false) {
  if (!ws || ws.readyState !== 1)
    throw Error("Connection closed. Reload to sign in.");
  if (!automatic && !$("accounts").open) throw Error("Sign-in cancelled.");
  const request = ++authRequest;
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      authReply = null;
      reject(Error("Server did not respond. Reload and try again."));
    }, 12000);
    authReply = (m) => {
      if (
        m &&
        authVersion >= 2 &&
        (type === "challenge" ? m.challenge : m.request) !== request
      )
        return;
      clearTimeout(timeout);
      authReply = null;
      if (!m) return reject(Error("Connection closed. Reload to sign in."));
      if (type === "challenge") return resolve(m.nonce);
      if (m.login) return resolve(true);
      const errors = {
        retry: "Wait two seconds and sign in again.",
        expired: "The sign-in request expired. Try again.",
        escrow:
          "Switch to a separate player wallet. The escrow wallet cannot play.",
      };
      reject(
        Error(
          errors[m.reason] ||
            "Could not verify the signature. Check the selected wallet and try again.",
        ),
      );
    };
    send(type, authVersion >= 2 ? { ...data, request } : data);
  });
}
for (const name of ["phantom", "solflare"])
  $(name).onclick = () =>
    select(async () => {
      if (signing) throw Error("Finish the current approval first.");
      signing = true;
      const buttons = [
        "phantom",
        "solflare",
        "createAccount",
        vault ? "savedList" : "resumeWallet",
      ].map($);
      buttons.forEach((b) => (b.disabled = true));
      const dialog = choice;
      const check = () => {
        if (!dialog || choice !== dialog || !$("accounts").open)
          throw Error("Sign-in cancelled.");
      };
      try {
        const ok = await signIn(
          name,
          () => {
            check();
            if (!nonce)
              throw Error("Wait for the lobby to connect and try again.");
            if (authVersion < 2 && Date.now() - nonceTime < 210000)
              return nonce;
            return requestAuth("challenge");
          },
          (proof) => {
            check();
            return requestAuth("login", proof);
          },
        );
        if (!$("accounts").open || choice !== dialog) {
          signOut();
          send("logout");
          return null;
        }
        return ok;
      } finally {
        signing = false;
        buttons.forEach((b) => (b.disabled = false));
      }
    });
$("switchAccount").onclick = () => {
  try {
    signOut();
    send("logout");
    $("panel").close();
    chooseAccount().then((ok) => {
      if (ok) walletPanel();
    });
  } catch (e) {
    messageError(e);
  }
};
function messageError(e) {
  notice(e.message);
}
$("wallet").onkeydown = (e) => {
  if (e.key === "Enter" || e.key === " ") $("wallet").click();
};
let finishStartup;
const startup = vault
  ? new Promise((resolve) => {
      finishStartup = resolve;
    })
  : Promise.resolve();
$("wallet").onclick = async () => {
  await startup;
  if (vault && !id) return;
  try {
    $("panel").classList.toggle("waiting", queued && free);
    if (paying || (queued && !free)) {
      notice(
        "Wait until your entry completes or leave the waiting room first.",
      );
      return;
    }
    if (local) {
      refresh();
      $("panel").showModal();
      return;
    }
    if (!current() && !(await chooseAccount())) return;
    walletPanel();
  } catch (e) {
    messageError(e);
  }
};
async function play() {
  if (queued) return send("leave");
  if (joining || paying || playing || !id) return;
  joining = true;
  try {
    const player = prepare();
    if (free) {
      if (!current()) {
        if (localStorage.pvpLoggedOut) {
          if (!(await chooseAccount())) return;
        } else if (!(await ensure())) return;
      }
      return send("join", player);
    }
    if (vault) {
      if (unavailable) return;
      if (!current() && !(await chooseAccount())) return;
      pub = current().address;
      paying = true;
      buttons();
      notice("Checking entry…");
      send("offer", { ...player, version: 0, fixedBudget: true });
      return;
    }
    if (!local) {
      if (!current() && !(await chooseAccount())) return;
      if (current().provider) {
        notice("Use a browser game wallet for local test entries.");
        return;
      }
      if (pub !== current().address) {
        pub = current().address;
        send("wallet", { pub });
        notice("Checking balance. Press Enter lobby again.");
        return;
      }
    }
    if (balance < 101000000) {
      notice("Fund your game wallet with test SOL first.");
      return $("wallet").click();
    }
    paying = true;
    buttons();
    send("offer", player);
  } catch (e) {
    messageError(e);
  } finally {
    joining = false;
  }
}
$("enter").onclick = play;
function avatar(p) {
  if (hero.userData.appearance === p.face + "-" + p.color) return;
  scene.remove(hero);
  hero = operator(scene, 0, p.face, p.color);
  hero.userData.appearance = p.face + "-" + p.color;
  sleeve.material.color.setHex(uniforms[p.color]);
  identify(p);
}
function end() {
  fallen = 0;
  $("fallen").hidden = true;
  playing = fire = aim = false;
  keys = {};
  me = null;
  reset();
  resetMatchHud();
  clearInput();
  document.exitPointerLock?.();
  $("hud").hidden = true;
  $("lobby").hidden = false;
  for (let g of models.values()) scene.remove(g);
  models.clear();
  buttons();
}
ws.onclose = () => {
  finishStartup?.();
  authReply?.(null);
  balanceReply?.(null);
  if ($("entryReview").open) $("entryReview").close("cancel");
  fallback();
  id = null;
  end();
  notice("Connection closed. Reload to reconnect.");
  txt("online", "Offline");
};
ws.onmessage = async (e) => {
  let m = JSON.parse(e.data);
  if (m.id && vault && m.walletBalance) setBalanceReader(readBalance);
  if (m.balanceId !== undefined) {
    balanceReply?.(m);
    return;
  }
  if (m.id) authVersion = m.authVersion || 1;
  if (m.nonce) {
    nonce = m.nonce;
    nonceTime = Date.now();
  }
  if (authVersion < 2 && m.nonce && !m.id && m.login === undefined) {
    authReply?.(m);
    return;
  }
  if (m.login !== undefined || m.challenge !== undefined) {
    authReply?.(m);
    return;
  }
  if (m.compact)
    m.state = m.compact.map(
      ([
        id,
        x,
        y,
        z,
        a,
        hp,
        ammo,
        kills,
        face,
        color,
        roof,
        serial,
        shield,
        flags,
        name,
      ]) => ({
        id,
        x: x / 100,
        y: y / 100,
        z: z / 100,
        a: a / 1000,
        hp,
        ammo,
        kills,
        face,
        color,
        roof,
        serial,
        shield,
        climbing: !!(flags & 1),
        sniper: !!(flags & 2),
        loading: !!(flags & 4),
        shot: !!(flags & 8),
        name,
      }),
    );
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
    if (vault && m.escrow !== vault) {
      ws.close();
      return;
    }
    if (vault) {
      try {
        const account = await openPlayerWallet((type, data) =>
          requestAuth(type, data, true),
        );
        notice(
          account ? "Wallet connected" : "Sign in or create a wallet to play",
        );
      } catch {
        notice("Could not reopen your wallet. Select a wallet to sign in.");
      } finally {
        finishStartup();
      }
      if (ws.readyState !== 1) return;
      id = m.id;
      $("invite").hidden = false;
      checkPaid();
      buttons();
      return;
    }
    id = m.id;
    avatar(m);
    local = m.local;
    if (!local) {
      try {
        await restore();
      } catch {
        notice(
          "Wallet storage disabled. Enable browser storage for multiplayer.",
        );
      }
      if (current() && !free) {
        pub = current().address;
        send("wallet", { pub });
      }
      if (!free) {
        $("phantom").hidden = true;
        $("solflare").hidden = true;
      }
      notice(
        free
          ? "Free match · Invite friends with the link above"
          : "Devnet only · Open Wallet to sign in",
      );
      buttons();
      return;
    }
    let k = "riftLocal";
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
  if (!vault && m.balance !== undefined) {
    balance = m.balance;
    txt("walletLabel", (balance / 1e9).toFixed(5) + " SOL  /  Wallet ↗");
  }
  if (m.standings) showRankings(m.standings);
  if (m.history) {
    if (vault && !playing && current()) {
      const account = current();
      const settled = m.history
        .filter((r) => r.state === "paid" && r.to === account.address)
        .map((r) => r.payout)
        .join(",");
      if (settled && settled !== account.settled) refreshBalance();
      account.settled = settled;
    }
    let h = $("history");
    h.replaceChildren();
    for (let r of m.history) {
      let l = document.createElement("a"),
        mine = r.to === (vault ? current()?.address : pub);
      l.textContent =
        (mine
          ? r.reason + " +0.1"
          : r.owner === (vault ? current()?.address : pub)
            ? "Entry −0.1"
            : "") +
        " · " +
        r.state;
      if (!local) {
        l.target = "_blank";
        l.rel = "noopener";
        l.href =
          "https://explorer.solana.com/tx/" +
          ((mine && r.payout) || r.entry) +
          (vault ? "" : "?cluster=devnet");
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
  if (vault && m.quoteId && paying) {
    try {
      notice("Review your entry");
      const signature = await approveEntry(m);
      if (ws.readyState !== 1)
        throw Error("Connection closed. Reload to reconnect.");
      send("pay", { signature });
      notice("Waiting for Solana finalization…");
    } catch (e) {
      paying = false;
      buttons();
      messageError(e);
    }
  }
  if (!vault && m.message && paying) {
    if (!local && (!current() || current().address !== pub)) {
      paying = false;
      buttons();
      return notice("Wallet changed. Retry entry.");
    }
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
        String.fromCharCode(
          ...(local
            ? nacl.sign.detached(bytes, key.secretKey)
            : new Uint8Array(
                await crypto.subtle.sign("Ed25519", current().signer, bytes),
              )),
        ),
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
          : free
            ? "Back in the lobby"
            : "Refund requested · Check wallet history"),
    );
    setTimeout(refresh, 3500);
  }
  if (m.start) {
    if ($("careerDialog").open) $("careerDialog").close();
    playing = true;
    resetMatchHud(!free && m.practice === false, !vault);
    broken = previousShot = combo = fallen = 0;
    board = "";
    txt("streak", "");
    $("fallen").hidden = true;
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
    leaders(m.state);
    syncTags(m.state, me);
    broken = m.broken || 0;
    if (me.serial !== previousShot) {
      const now = performance.now();
      combo = now - lastRound < 220 ? combo + 1 : 1;
      previousShot = me.serial;
      shakeAt = lastRound = now;
      if (combo >= 4) foley("rage");
    }
    if (
      me.climbing &&
      Math.floor(performance.now() / 330) !== window.lastClank
    ) {
      window.lastClank = Math.floor(performance.now() / 330);
      foley("ladder");
    }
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
    m.free = free;
    updateHUD(m, me, a, touch || padMode);
  }
  if (m.prop !== undefined && me)
    damage.strike(m, Date.now() + timeOffset * 1000, me);
  if (m.frag && playing) {
    showAward(m.credits);
    foley("frag");
    txt(
      "streak",
      "+1  /  " + m.frag + (m.streak >= 2 ? " · " + m.streak + " streak" : ""),
    );
    clearTimeout(streakTimer);
    streakTimer = setTimeout(() => txt("streak", ""), 1450);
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
    if (m.result === "Eliminated" && me) {
      fallen = performance.now();
      playing = false;
      clearInput();
      foley("down");
      document.exitPointerLock?.();
      $("hud").hidden = true;
      $("fallen").hidden = false;
      txt(
        "deathInfo",
        (m.killer ? "Eliminated by " + m.killer + " · " : "") +
          m.kills +
          " kills",
      );
      if ($("options").open) $("options").close();
      await new Promise((resolve) => setTimeout(resolve, 2050));
    }
    end();
    txt("title", m.result.toUpperCase());
    notice(
      m.kills +
        (m.kills === 1 ? " kill • " : " kills • ") +
        (m.practice
          ? "Practice complete"
          : free
            ? "Join again for free"
            : ((m.credits ?? m.kills) / 10).toFixed(1) +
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
  if (!playing && id && (local || current())) refresh();
}, 20000);
function render(t) {
  requestAnimationFrame(render);
  if (!playing && !fallen && t - (render.last || 0) < 50) return;
  render.last = t;
  $("scope").hidden = !me || !scope();
  if (streamHost) {
    streamHost.style.display = me ? "block" : "none";
    if (me) return;
  }
  damage.frame(Date.now() + timeOffset * 1000, !!me, broken);
  hero.visible = !me;
  hero.animate(t);
  for (let g of models.values()) g.animate(t);
  gun.visible = !!me && !scope() && !me.climbing && !fallen;
  flash.visible = !!me?.shot;
  if (me) {
    cam.position.set(me.x, 1.6 + me.y, me.z);
    const recoil =
      ((Math.max(0, 1 - (t - shakeAt) / 145) * Number($("shake").value)) /
        100) *
      (me.sniper ? 0.023 : 0.015) *
      (combo >= 4 ? 1.45 : 1);
    const fall = fallen ? Math.min(1, (t - fallen) / 680) : 0;
    cam.position.y -= 1.32 * fall * fall;
    cam.rotation.set(
      b + recoil * 0.95 - (reduced ? 0 : 0.24 * fall),
      a + recoil * Math.sin(t * 0.19),
      recoil * Math.cos(t * 0.11) + (reduced ? 0 : fall * 0.94),
      "YXZ",
    );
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
  if (playing && me) drawMatchHud(cam, models, broken, scope());
}
requestAnimationFrame(render);
