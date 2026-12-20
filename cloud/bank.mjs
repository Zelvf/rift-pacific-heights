import bs58 from "bs58";
import {
  MAINNET,
  STAKE,
  RESERVE,
  payment,
  wire,
  encode,
  decode,
} from "../stake.mjs";
const verify = async (address, sig, data) =>
  crypto.subtle.verify(
    "Ed25519",
    await crypto.subtle.importKey(
      "raw",
      bs58.decode(address),
      "Ed25519",
      false,
      ["verify"],
    ),
    sig,
    data,
  );
export class Bank {
  constructor(ctx, env) {
    this.storage = ctx.storage;
    this.sql = ctx.storage.sql;
    this.env = env;
    this.address = env.ESCROW_ADDRESS;
    this.rpcURL = env.SOLANA_RPC || "";
    this.chain = env.VALIDATOR_GENESIS || MAINNET;
    if (
      this.chain !== MAINNET
        ? this.rpcURL !== "http://127.0.0.1:18899"
        : !this.rpcURL.startsWith("https://")
    )
      throw Error("Invalid network configuration");
    this.sql.exec(
      "CREATE TABLE IF NOT EXISTS stakes (id TEXT PRIMARY KEY, vault TEXT, owner TEXT, recipient TEXT, state TEXT, reason TEXT, entry TEXT UNIQUE, payout TEXT UNIQUE, raw TEXT, expiry INTEGER, created INTEGER)",
    );
    if (
      this.rows("SELECT 1 FROM stakes WHERE vault<>? LIMIT 1", this.address)
        .length
    )
      throw Error("Vault mismatch");
    this.sql.exec(
      "UPDATE stakes SET state='queued',recipient=owner,reason='Restart refund' WHERE state='held'",
    );
    this.sql.exec(
      "CREATE INDEX IF NOT EXISTS stake_owner ON stakes(owner,created)",
    );
    this.sql.exec(
      "CREATE INDEX IF NOT EXISTS stake_recipient ON stakes(recipient,created)",
    );
    this.sql.exec(
      "CREATE INDEX IF NOT EXISTS stake_state ON stakes(state,created)",
    );
    this.waiters = new Map();
    this.locks = new Set();
    this.nextWake = 0;
    this.award = (ticket, to, reason) => {
      // Only another active paid participant can win. Refunds are owner-only.
      const row = this.rows(
        "SELECT owner FROM stakes WHERE id=? AND state='held'",
        ticket.id,
      )[0];
      if (!row) return;
      if (reason === "Elimination") {
        if (
          to === row.owner ||
          !this.rows(
            "SELECT 1 FROM stakes WHERE owner=? AND state='held' LIMIT 1",
            to,
          ).length
        ) {
          to = row.owner;
          reason = "Invalid award refund";
        }
      } else to = row.owner;
      this.sql.exec(
        "UPDATE stakes SET state='queued',recipient=?,reason=? WHERE id=? AND state='held'",
        to,
        reason,
        ticket.id,
      );
      this.wake();
      return reason === "Elimination";
    };
    this.wake();
  }
  rows(q, ...args) {
    return [...this.sql.exec(q, ...args)];
  }
  async schedule(ms) {
    const when = Date.now() + ms;
    if (this.nextWake > Date.now() && this.nextWake <= when) return;
    this.nextWake = when;
    try {
      await this.storage.setAlarm(when);
    } catch (e) {
      this.nextWake = 0;
      throw e;
    }
  }
  async wake() {
    if (
      this.rows(
        "SELECT 1 FROM stakes WHERE state IN ('checking','queued','sending') LIMIT 1",
      ).length
    )
      await this.schedule(1200);
    else if (
      this.rows("SELECT 1 FROM stakes WHERE state='held' LIMIT 1").length
    )
      await this.schedule(30000);
  }
  async rpc(method, params = []) {
    try {
      return await this.request(method, params);
    } catch (error) {
      // Transfers are retried by the durable journal with the original signature.
      if (
        method === "sendTransaction" ||
        !(
          ["TimeoutError", "TypeError"].includes(error.name) ||
          error.message === "Solana RPC temporarily unavailable"
        )
      )
        throw error;
      await new Promise((resolve) => setTimeout(resolve, 750));
      return this.request(method, params);
    }
  }
  async request(method, params) {
    const res = await fetch(this.rpcURL, {
      method: "POST",
      redirect: "manual",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      signal: AbortSignal.timeout(8000),
    });
    if (res.status >= 500) throw Error("Solana RPC temporarily unavailable");
    if (!res.ok) throw Error("Solana RPC unavailable");
    const data = await res.json();
    if (data.error || data.result === undefined)
      throw Error("Solana request failed");
    return data.result;
  }
  async check() {
    if ((await this.rpc("getGenesisHash")) !== this.chain)
      throw Error("Chain mismatch");
    if (!this.signer) {
      const raw = bs58.decode(this.env.ESCROW_KEY?.trim() || "");
      if (raw.length !== 64 || bs58.encode(raw.slice(32)) !== this.address)
        throw Error("Vault not configured");
      const key = await crypto.subtle.importKey(
        "pkcs8",
        Uint8Array.of(
          48,
          46,
          2,
          1,
          0,
          48,
          5,
          6,
          3,
          43,
          101,
          112,
          4,
          34,
          4,
          32,
          ...raw.slice(0, 32),
        ),
        "Ed25519",
        false,
        ["sign"],
      );
      raw.fill(0);
      const probe = new TextEncoder().encode("PvP signer verification");
      if (
        !(await verify(
          this.address,
          await crypto.subtle.sign("Ed25519", key, probe),
          probe,
        ))
      )
        throw Error("Signer mismatch");
      this.signer = key;
    }
  }
  assertOpen() {
    if (this.env.ENTRIES_OPEN !== "1") throw Error("Entry paused");
  }
  async ready() {
    this.assertOpen();
    await this.check();
    const balance = (
      await this.rpc("getBalance", [this.address, { commitment: "finalized" }])
    ).value;
    const obligations = this.rows(
      "SELECT count(*) AS n FROM stakes WHERE state IN ('held','queued','sending','review')",
    )[0].n;
    if (
      !Number.isSafeInteger(balance) ||
      balance < 2000000 + obligations * (STAKE + RESERVE)
    )
      throw Error("Escrow reserve below minimum");
    if (this.rows("SELECT 1 FROM stakes WHERE state='review' LIMIT 1").length)
      throw Error("Settlement review pending");
  }
  async playerBalance(owner) {
    const n = (
      await this.rpc("getBalance", [owner, { commitment: "confirmed" }])
    ).value;
    if (!Number.isSafeInteger(n) || n < 0) throw Error("Balance unavailable");
    return n;
  }
  async quote(
    owner,
    id = crypto.randomUUID(),
    entry = true,
    version = "legacy",
    fixedBudget = false,
  ) {
    let balance;
    if (entry) {
      await this.ready();
      balance = await this.playerBalance(owner);
      if (balance < STAKE + 3 * RESERVE)
        throw Error("Insufficient SOL for stake and fees.");
    } else await this.check();
    const { blockhash, lastValidBlockHeight: expiry } = (
      await this.rpc("getLatestBlockhash", [{ commitment: "confirmed" }])
    ).value;
    const msg = payment(
      entry ? owner : this.address,
      entry ? this.address : owner,
      blockhash,
      id,
      entry,
      version,
      fixedBudget,
    );
    const fee = (
      await this.rpc("getFeeForMessage", [
        encode(msg),
        { commitment: "confirmed" },
      ])
    ).value;
    if (fee !== (entry ? 2 : 1) * RESERVE || !Number.isSafeInteger(expiry))
      throw Error("Fee changed. Entry paused.");
    return {
      id,
      owner,
      version,
      fixedBudget,
      balance,
      blockhash,
      expiry,
      msg,
      until: Date.now() + 45000,
    };
  }
  async sign(msg) {
    return new Uint8Array(
      await crypto.subtle.sign("Ed25519", this.signer, msg),
    );
  }
  async accept(q, signature, connected = () => true) {
    this.assertOpen();
    if (
      !q ||
      Date.now() > q.until ||
      this.locks.has(q.owner) ||
      this.rows(
        "SELECT 1 FROM stakes WHERE owner=? AND state IN ('checking','held','review') LIMIT 1",
        q.owner,
      ).length
    )
      throw Error("Entry expired or already in progress");
    this.locks.add(q.owner);
    try {
      if (
        typeof signature !== "string" ||
        signature.length !== 88 ||
        q.owner === this.address
      )
        throw Error("Invalid entry signature");
      const expected = payment(
        q.owner,
        this.address,
        q.blockhash,
        q.id,
        true,
        q.version,
        q.fixedBudget,
      );
      if (encode(expected) !== encode(q.msg))
        throw Error("Entry quote mismatch");
      const sig = decode(signature);
      if (!(await verify(q.owner, sig, q.msg)))
        throw Error("Invalid entry signature");
      await this.ready();
      const preview = encode(
        wire(expected, new Uint8Array(64), new Uint8Array(64)),
      );
      const entry = bs58.encode(sig);
      const simulation = await this.rpc("simulateTransaction", [
        preview,
        { encoding: "base64", sigVerify: false, commitment: "confirmed" },
      ]);
      if (simulation.value.err !== null)
        throw Error("Entry simulation failed. Check your balance and retry.");
      const raw = encode(wire(expected, sig, await this.sign(expected)));
      this.assertOpen();
      if (!connected() || Date.now() > q.until) throw Error("Entry expired");
      this.sql.exec(
        "INSERT INTO stakes(id,vault,owner,state,entry,raw,expiry,created) VALUES(?,?,?,'checking',?,?,?,?)",
        q.id,
        this.address,
        q.owner,
        entry,
        raw,
        q.expiry,
        Date.now(),
      );
      await this.wake();
      return await new Promise((resolve, reject) => {
        const timeout = setTimeout(() => {
          this.waiters.delete(q.id);
          reject(
            Error(
              "Entry pending. Late confirmations are refunded. Check history.",
            ),
          );
        }, 110000);
        this.waiters.set(q.id, (ok) => {
          clearTimeout(timeout);
          this.waiters.delete(q.id);
          if (ok) resolve({ id: q.id, entry });
          else reject(Error("Entry unconfirmed. Check wallet history."));
        });
      });
    } catch (e) {
      this.locks.delete(q.owner);
      throw e;
    }
  }
  history(owner) {
    if (!owner) return [];
    return this.rows(
      'SELECT owner,recipient AS "to",entry,payout,state,reason FROM stakes WHERE owner=? OR recipient=? ORDER BY created DESC LIMIT 8',
      owner,
      owner,
    );
  }
  async alarm() {
    this.nextWake = 0;
    try {
      await this.settle();
      this.backoff = 0;
    } catch {
      // Persist the retry even when the provider outage outlasts platform retries.
      this.backoff = Math.min(60000, (this.backoff || 2500) * 2);
      await this.schedule(this.backoff);
    }
  }
  async confirmRecord(r) {
    const tx = await this.rpc("getTransaction", [
      r.payout || r.entry,
      {
        commitment: "finalized",
        encoding: "base64",
        maxSupportedTransactionVersion: 0,
      },
    ]);
    if (!tx) return null;
    const meta = tx.meta,
      credit = r.payout ? STAKE : STAKE + RESERVE;
    return (
      tx.transaction?.[0] === r.raw &&
      tx.transaction?.[1] === "base64" &&
      meta?.err === null &&
      meta.fee === (r.payout ? 1 : 2) * RESERVE &&
      [meta.preBalances?.[1], meta.postBalances?.[1]].every(
        Number.isSafeInteger,
      ) &&
      meta.postBalances[1] - meta.preBalances[1] === credit
    );
  }
  async settle() {
    const rows = this.rows(
      "SELECT * FROM stakes WHERE state IN ('checking','sending','queued') ORDER BY created LIMIT 12",
    );
    if (!rows.length) return this.wake();
    await this.schedule(60000);
    await this.check();
    const pending = rows.filter((r) => r.raw);
    const height = await this.rpc("getBlockHeight", [
      { commitment: "finalized" },
    ]);
    const statuses = pending.length
      ? (
          await this.rpc("getSignatureStatuses", [
            pending.map((r) => r.payout || r.entry),
            { searchTransactionHistory: true },
          ])
        ).value
      : [];
    if (
      !Number.isSafeInteger(height) ||
      !Array.isArray(statuses) ||
      statuses.length !== pending.length
    )
      throw Error("Incomplete RPC result");
    for (const [i, r] of pending.entries()) {
      const s = statuses[i];
      if (s?.confirmationStatus === "finalized" || (!s && height > r.expiry)) {
        const reported =
          s?.confirmationStatus === "finalized" && s.err === null;
        const ok = reported ? await this.confirmRecord(r) : false;
        if (reported && ok === null && height <= r.expiry + 32) continue;
        const waiter = this.waiters.get(r.id);
        // Missing or ambiguous results must never trigger a second transfer.
        const state = ok
          ? r.payout
            ? "paid"
            : "held"
          : reported || !s || r.payout
            ? "review"
            : "failed";
        this.sql.exec(
          "UPDATE stakes SET state=?,raw=CASE WHEN ?='review' THEN raw ELSE NULL END WHERE id=? AND state IN ('checking','sending')",
          state,
          state,
          r.id,
        );
        if (!r.payout) {
          if (waiter) waiter(ok);
          else if (ok) this.award(r, r.owner, "Late entry refund");
        }
      } else if (!s && height <= r.expiry) {
        try {
          await this.rpc("sendTransaction", [
            r.raw,
            { encoding: "base64", skipPreflight: true, maxRetries: 3 },
          ]);
        } catch {}
      }
    }
    for (const r of rows.filter((r) => r.state === "queued").slice(0, 4)) {
      if (
        !r.recipient ||
        r.recipient === this.address ||
        (r.reason !== "Elimination" && r.recipient !== r.owner)
      ) {
        this.sql.exec(
          "UPDATE stakes SET state='review' WHERE id=? AND state='queued'",
          r.id,
        );
        continue;
      }
      const q = await this.quote(r.recipient, r.id, false);
      const sig = await this.sign(q.msg);
      this.sql.exec(
        "UPDATE stakes SET state='sending',raw=?,payout=?,expiry=? WHERE id=? AND state='queued'",
        encode(wire(q.msg, sig)),
        bs58.encode(sig),
        q.expiry,
        r.id,
      );
    }
    await this.wake();
  }
}
