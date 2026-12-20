import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { Bank } from "./cloud/bank.mjs";
import { verifyLogin } from "./cloud/auth.mjs";
import { MAINNET, STAKE, RESERVE, payment, encode, decode } from "./stake.mjs";
import bs58 from "bs58";
import nacl from "tweetnacl";
const wallet = () => nacl.sign.keyPair();
const address = (k) => bs58.encode(k.publicKey);
function fixture() {
  const db = new DatabaseSync(":memory:");
  const alarms = [];
  const ctx = {
    storage: {
      sql: { exec: (q, ...args) => db.prepare(q).all(...args) },
      setAlarm: (t) => alarms.push(t),
    },
  };
  const alice = wallet(),
    bob = wallet(),
    vault = wallet();
  const env = {
    ESCROW_ADDRESS: address(vault),
    ESCROW_KEY: bs58.encode(vault.secretKey),
    SOLANA_RPC: "https://example.invalid",
    ENTRIES_OPEN: "1",
  };
  const bank = new Bank(ctx, env);
  const calls = [];
  const hash = address(wallet());
  bank.rpc = async (method, params) => {
    calls.push([method, params]);
    switch (method) {
      case "getGenesisHash":
        return MAINNET;
      case "getBalance":
        return { value: 1e9 };
      case "getLatestBlockhash":
        return { value: { blockhash: hash, lastValidBlockHeight: 320 } };
      case "getFeeForMessage":
        return { value: decode(params[0])[0] * RESERVE };
      case "simulateTransaction":
        return { value: { err: null } };
      case "getBlockHeight":
        return 100;
      case "getSignatureStatuses":
        return { value: params[0].map(() => null) };
      case "sendTransaction":
        return "";
      default:
        throw Error(method);
    }
  };
  const hold = (owner, id = crypto.randomUUID()) => {
    bank.sql.exec(
      "INSERT INTO stakes(id,vault,owner,state,created) VALUES(?,?,?,'held',1)",
      id,
      bank.address,
      address(owner),
    );
    return { id };
  };
  return { bank, env, ctx, alice, bob, calls, alarms, hold };
}
test("login verifies the signer, origin and single challenge", async () => {
  const k = wallet(),
    a = address(k),
    site = "https://example.invalid",
    nonce = crypto.randomUUID();
  const data = new TextEncoder().encode(
    site +
      " requests a PvP sign-in.\nWallet: " +
      a +
      "\nThis does not authorize a transaction.\nNonce: " +
      nonce,
  );
  const sig = bs58.encode(nacl.sign.detached(data, k.secretKey));
  assert(await verifyLogin(site, nonce, a, sig));
  for (const args of [
    [site, nonce + "0", a, sig],
    [site + "/", nonce, a, sig],
    [site, nonce, address(wallet()), sig],
    [site, nonce, "", sig],
    [site, nonce, a, null],
  ])
    assert.equal(await verifyLogin(...args), false);
});
test("missing or paused gate stops new quotes and previously issued offers", async () => {
  const { bank, env, alice } = fixture();
  const q = await bank.quote(address(alice));
  delete env.ENTRIES_OPEN;
  await assert.rejects(bank.quote(address(alice)), /paused/);
  await assert.rejects(bank.accept(q, ""), /paused/);
});
test("wrong chain, missing reserve or fee mismatch fails closed", async () => {
  const { bank, alice } = fixture(),
    rpc = bank.rpc;
  for (const [method, result, pattern] of [
    ["getGenesisHash", "other", /Chain/],
    ["getBalance", { value: 0 }, /reserve/],
    ["getFeeForMessage", { value: 123 }, /Fee/],
  ]) {
    bank.rpc = async (m, p) => (m === method ? result : rpc(m, p));
    await assert.rejects(bank.quote(address(alice)), pattern);
  }
});
test("invalid, expired, changed and disconnected entries create no journal row", async () => {
  const { bank, alice, bob, calls } = fixture();
  const q = await bank.quote(address(alice));
  const sig = encode(nacl.sign.detached(q.msg, alice.secretKey));
  await assert.rejects(bank.accept({ ...q, until: 0 }, sig));
  await assert.rejects(
    bank.accept(
      { ...q, msg: payment(q.owner, address(bob), q.blockhash, q.id, true) },
      sig,
    ),
  );
  await assert.rejects(
    bank.accept(q, encode(nacl.sign.detached(q.msg, bob.secretKey))),
  );
  await assert.rejects(bank.accept(q, sig, () => false));
  assert.equal(bank.history(q.owner).length, 0);
  assert.equal(bank.locks.size, 0);
  const preview = calls.find(([method]) => method === "simulateTransaction")[1];
  assert(
    decode(preview[0])
      .slice(1, 129)
      .every((n) => n === 0),
  );
  assert(!calls.some(([method]) => method === "sendTransaction"));
});
test("only held players receive kills and duplicate decisions cannot redirect funds", () => {
  const { bank, hold, alice, bob } = fixture();
  const ticket = hold(alice);
  hold(bob);
  bank.award(ticket, address(bob), "Elimination");
  bank.award(ticket, address(alice), "Queue refund");
  assert.equal(bank.history(address(alice))[0].to, address(bob));
});
test("unqualified recipient and malformed refund both resolve to owner", () => {
  for (const reason of ["Elimination", "Queue refund"]) {
    const { bank, hold, alice, bob } = fixture();
    bank.award(hold(alice), address(bob), reason);
    assert.equal(bank.history(address(alice))[0].to, address(alice));
  }
});
test("restart recovers a held ticket and pause allows refunds to proceed", async () => {
  const { bank, hold, alice, ctx, env } = fixture();
  hold(alice);
  delete env.ENTRIES_OPEN;
  const next = new Bank(ctx, env);
  next.rpc = bank.rpc;
  await next.settle();
  const r = next.history(address(alice))[0];
  assert.equal(r.reason, "Restart refund");
  assert.equal(r.state, "sending");
  assert.equal(r.to, address(alice));
});
test("outage retries keep the exact signed transaction, expiry leads to review", async () => {
  const { bank, alice, hold, calls } = fixture();
  bank.award(hold(alice), address(alice), "Queue refund");
  await bank.settle();
  await bank.settle();
  await bank.settle();
  const sends = calls.filter(([m]) => m === "sendTransaction");
  assert.equal(sends.length, 2);
  assert.equal(sends[0][1][0], sends[1][1][0]);
  const rpc = bank.rpc;
  bank.rpc = async (m, p) => (m === "getBlockHeight" ? 400 : rpc(m, p));
  await bank.settle();
  await bank.settle();
  assert.equal(bank.history(address(alice))[0].state, "review");
  assert.equal(calls.filter(([m]) => m === "sendTransaction").length, 2);
  await assert.rejects(bank.ready(), /review/);
});
test("finalized receipt must match the exact wire bytes, fee and credit", async () => {
  const { bank } = fixture();
  const record = { entry: "signature", raw: "recorded" };
  const tx = {
    transaction: ["recorded", "base64"],
    meta: {
      err: null,
      fee: 2 * RESERVE,
      preBalances: [0, 100],
      postBalances: [0, STAKE + RESERVE + 100],
    },
  };
  bank.rpc = async () => tx;
  assert.equal(await bank.confirmRecord(record), true);
  tx.meta.postBalances[1]--;
  assert.equal(await bank.confirmRecord(record), false);
  tx.meta.postBalances[1]++;
  tx.transaction[0] = "different";
  assert.equal(await bank.confirmRecord(record), false);
});
test("alarm backoff persists after RPC errors", async () => {
  const { bank, alarms } = fixture();
  bank.settle = async () => {
    throw Error("offline");
  };
  await bank.alarm();
  await bank.alarm();
  assert.equal(alarms.length, 2);
  assert(alarms[1] > alarms[0]);
});

test("balance reader preserves zero and the exact quote balance, never substitutes failed reads", async () => {
  const { bank, alice } = fixture();
  const owner = address(alice),
    rpc = bank.rpc;
  let amount = 0;
  bank.rpc = async (method, params) => {
    if (method === "getBalance" && params[0] === owner)
      return { value: amount };
    return rpc(method, params);
  };
  assert.equal(await bank.playerBalance(owner), 0);
  amount = 200000000;
  assert.equal((await bank.quote(owner)).balance, amount);
  for (amount of [null, undefined, -1, 1.5, "0"])
    await assert.rejects(bank.playerBalance(owner), /unavailable/);
});

import { signExact } from "./wallet-signature.mjs";
test("transaction approval finds the payer by verification across wallet formats", async () => {
  const payer = wallet(),
    a = address(payer),
    b = address(wallet());
  for (const version of [0, "legacy"]) {
    const bytes = payment(
      a,
      b,
      address(wallet()),
      crypto.randomUUID(),
      true,
      version,
    );
    const sig = nacl.sign.detached(bytes, payer.secretKey);
    const provider = { publicKey: a };
    for (const response of [
      { signature: bs58.encode(sig) },
      { signatures: [new Uint8Array(64), { signature: sig }] },
      { signature: { type: "Buffer", data: [...sig] } },
    ]) {
      provider.signTransaction = async (tx) => {
        assert.equal(tx.version, version);
        return response;
      };
      assert.deepEqual(await signExact(provider, a, bytes), sig);
    }
    provider.signTransaction = async (tx) => {
      tx.signatures[0] = sig;
      return { signedTransaction: tx.serialize() };
    };
    assert.deepEqual(await signExact(provider, a, bytes), sig);
    provider.signTransaction = async (tx) => {
      tx.signatures[0] = sig;
      tx.message.recentBlockhash = address(wallet());
      return tx;
    };
    await assert.rejects(signExact(provider, a, bytes), /changed the payment/);
    provider.signTransaction = async () => ({
      signature: nacl.sign.detached(bytes, wallet().secretKey),
    });
    await assert.rejects(
      signExact(provider, a, bytes),
      /No valid player signature/,
    );
  }
});

import { Rankings } from "./cloud/rankings.mjs";
import { wire } from "./stake.mjs";
import { VersionedTransaction } from "@solana/web3.js";
test("career rankings count eliminations once and exclude refunds", () => {
  const { bank, alice, bob, hold, ctx } = fixture();
  const ranking = new Rankings(ctx.storage.sql);
  hold(bob);
  const life = hold(alice);
  bank.award(life, address(bob), "Elimination");
  bank.award(life, address(bob), "Elimination");
  bank.award(hold(alice), address(alice), "Queue refund");
  ranking.recordName(address(bob), "Ranger");
  const result = ranking.snapshot(address(bob));
  assert.deepEqual(result.top, [{ rank: 1, name: "Ranger", kills: 1 }]);
  assert.equal(result.me.rank, 1);
  assert.equal(ranking.snapshot(address(alice)).me.kills, 0);
  assert.equal(JSON.stringify(result).includes(address(bob)), false);
  assert.deepEqual(
    new Rankings(ctx.storage.sql).snapshot(null).top,
    result.top,
  );
});
test("v0 entry fixes compute limit and priority price before signing", () => {
  const bytes = payment(
    address(wallet()),
    address(wallet()),
    address(wallet()),
    crypto.randomUUID(),
    true,
    0,
    true,
  );
  const tx = VersionedTransaction.deserialize(
    wire(bytes, new Uint8Array(64), new Uint8Array(64)),
  );
  const ins = tx.message.compiledInstructions;
  assert.equal(ins.length, 4);
  assert.deepEqual([...ins[0].data], [2, 160, 134, 1, 0]);
  assert.deepEqual([...ins[1].data], [3, 0, 0, 0, 0, 0, 0, 0, 0]);
  assert.equal(
    new DataView(ins[2].data.buffer, ins[2].data.byteOffset).getBigUint64(
      4,
      true,
    ),
    100005000n,
  );
});

import { createArena, applyInput } from "./arena.mjs";
test("match earnings only count eliminations accepted by the ledger", () => {
  for (const eligible of [true, false]) {
    const { bank, hold, alice, bob } = fixture();
    const alicePlayer = {
      id: 1,
      name: "Ace",
      pub: address(alice),
      ticket: eligible ? hold(alice) : null,
    };
    const other = {
      id: 2,
      name: "Raven",
      pub: address(bob),
      ticket: hold(bob),
    };
    const received = [];
    const arena = createArena((p, m) => {
      if (p === alicePlayer) received.push(m);
    }, bank.award);
    arena.start([alicePlayer, other]);
    arena.live.begin = 0;
    alicePlayer.shield = other.shield = 0;
    other.hp = 25;
    applyInput(alicePlayer, { a: 0, b: -Math.atan(0.079), fire: true });
    arena.advance();
    const frag = received.find((m) => m.frag);
    assert.equal(frag.streak, 1);
    assert.equal(frag.credits, Number(eligible));
    assert.equal(
      bank.history(address(bob))[0].to,
      address(eligible ? alice : bob),
    );
    arena.leave(alicePlayer);
    arena.advance();
    assert.equal(received.find((m) => m.result).credits, Number(eligible));
  }
});
