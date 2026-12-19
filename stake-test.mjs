import { Connection, Keypair } from "@solana/web3.js";
import { payment, encode } from "./stake.mjs";
import bs58 from "bs58";
import nacl from "tweetnacl";
import WebSocket from "ws";
import assert from "node:assert/strict";
const c = new Connection("http://127.0.0.1:18899", "confirmed");
const sleep = (n) => new Promise((r) => setTimeout(r, n));
async function until(test, why) {
  for (let i = 0; i < 550; i++) {
    if (await test()) return;
    await sleep(150);
  }
  throw Error("Timeout " + why);
}
const keys = await Promise.all([1, 2, 3].map(() => Keypair.generate()));
const balances = () => Promise.all(keys.map((k) => c.getBalance(k.publicKey)));
for (let k of keys) await c.requestAirdrop(k.publicKey, 1e9);
await until(
  async () => (await balances()).every((x) => x === 1000000000n),
  "airdrop",
);
let clients = [];
function enter(i) {
  let k = keys[i],
    ws = new WebSocket("ws://127.0.0.1:8791/play/mainnet", {
      origin: "http://127.0.0.1:8791",
    });
  const post = (type, m = {}) => ws.send(JSON.stringify({ type, ...m }));
  const p = { ws, post };
  clients.push(p);
  ws.on("message", (raw) => {
    const m = JSON.parse(raw);
    assert(!m.error, m.error);
    if (m.id) {
      p.id = m.id;
      p.vault = m.escrow;
      const address = k.publicKey.toString();
      const bytes = new TextEncoder().encode(
        "http://127.0.0.1:8791 requests a PvP sign-in.\nWallet: " +
          address +
          "\nThis does not authorize a transaction.\nNonce: " +
          m.nonce,
      );
      post("login", {
        address,
        signature: bs58.encode(nacl.sign.detached(bytes, k.secretKey)),
      });
    }
    if (m.login) post("offer", { name: "Unit" + i });
    if (m.quoteId) {
      const bytes = payment(
        k.publicKey.toString(),
        p.vault,
        m.blockhash,
        m.quoteId,
        true,
      );
      post("pay", {
        signature: encode(nacl.sign.detached(bytes, k.secretKey)),
      });
    }
    if (m.compact)
      p.state = m.compact.map((x) => ({
        kills: x[7],
        face: x[8],
        color: x[9],
      }));
    if (m.entry) p.queued = true;
    if (m.start) p.start = true;
    if (m.state) p.state = m.state;
    if (m.result) p.result = m.result;
  });
  return p;
}
try {
  let a = enter(0);
  await until(() => a.queued, "queue");
  assert(!a.start);
  const b = enter(1);
  await until(() => a.state?.length === 2, "first pair");
  const d = enter(2);
  await until(
    () => a.state?.length === 3 && d.state?.length === 3,
    "join in progress",
  );
  for (let k of ["face", "color"])
    assert.equal(new Set(a.state.map((p) => p[k])).size, 3);
  assert.deepEqual(
    a.state.map((p) => p.face),
    d.state.map((p) => p.face),
  );
  console.log("Waiting, immediate start, late join, appearance sync passed");
  d.post("leave");
  await until(() => a.state.length === 2, "third exits");
  const interval = setInterval(
    () =>
      a.post("input", { a: 0, b: -Math.atan(0.079), fire: true, sniper: true }),
    60,
  );
  try {
    await until(
      () => b.result === "Eliminated" && a.state.length === 1,
      "sniper kill",
    );
  } finally {
    clearInterval(interval);
  }
  assert(!a.result);
  assert.equal(a.state[0].kills, 1);
  await until(async () => (await balances())[0] === 999985000n, "reward");
  console.log("Solo survivor retained, +0.1 while still active");
  const e = enter(1);
  await until(() => a.state.length === 2 && e.start, "reentry");
  assert.equal(a.state[0].kills, 1);
  a.post("leave");
  e.post("leave");
  await until(
    async () => (await balances()).join() === "1099985000,899970000,999985000",
    "exit refunds",
  );
  let f = enter(2);
  await until(() => f.queued, "single waiting");
  f.post("leave");
  await until(
    async () => (await balances())[2] === 999970000n,
    "cancel refund",
  );
  console.log(
    "Reentry, extraction and queue cancellation passed",
    await balances(),
  );
} finally {
  clients.forEach((p) => p.ws.close());
}
