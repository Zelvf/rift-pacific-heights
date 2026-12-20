import {
  Connection,
  PublicKey,
  Transaction,
  SystemProgram,
  Keypair,
} from "@solana/web3.js";
import fs from "node:fs";
import bs58 from "bs58";
import { randomUUID } from "node:crypto";
export const local = process.env.LOCAL_TEST === "1";
export const rpc = new Connection(
  local ? "http://127.0.0.1:18899" : "https://api.devnet.solana.com",
  "confirmed",
);
if (
  !local &&
  (await rpc.getGenesisHash()) !==
    "EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG"
)
  throw Error("Expected devnet");
const dir = local ? ".test" : ".vault";
fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
const records = [],
  save = (r) => {
    let f = dir + "/" + r.id + ".json";
    fs.writeFileSync(f + ".tmp", JSON.stringify(r), { mode: 0o600 });
    fs.renameSync(f + ".tmp", f);
  };
for (let f of fs.readdirSync(dir).filter((f) => f.endsWith(".json"))) {
  let r = JSON.parse(fs.readFileSync(dir + "/" + f));
  records.push(r);
  if (r.state === "held") award(r, r.owner, "Restart refund");
}
const key = (r) => Keypair.fromSecretKey(Uint8Array.from(r.secret));
async function transfer(fromPubkey, toPubkey, lamports) {
  let { blockhash } = await rpc.getLatestBlockhash();
  return new Transaction({
    recentBlockhash: blockhash,
    feePayer: fromPubkey,
  }).add(SystemProgram.transfer({ fromPubkey, toPubkey, lamports }));
}
export async function offer(owner) {
  let k = await Keypair.generate(),
    tx = await transfer(new PublicKey(owner), k.publicKey, 100005000);
  return { id: randomUUID(), owner, secret: [...k.secretKey], tx };
}
const sleep = (n) => new Promise((resolve) => setTimeout(resolve, n));
async function broadcast(tx, bytes, signature) {
  let raw = bytes || (await tx.serialize()),
    sig = signature || bs58.encode(tx.signature);
  for (let n = 0; n < 50; n++) {
    try {
      if (n % 5 === 0)
        await rpc.sendRawTransaction(raw, {
          skipPreflight: true,
          maxRetries: 2,
        });
      let s = (
        await rpc.getSignatureStatuses([sig], {
          searchTransactionHistory: true,
        })
      ).value[0];
      if (s?.err) return false;
      if (["confirmed", "finalized"].includes(s?.confirmationStatus))
        return true;
    } catch (e) {
      console.error(e.message);
    }
    await sleep(1200);
  }
  return null;
}
export async function accept(o, sig) {
  const { tx, ...r } = o;
  tx.addSignature(new PublicKey(r.owner), Buffer.from(sig, "base64"));
  if (!(await tx.verifySignatures())) throw Error("Invalid signature");
  r.entry = bs58.encode(tx.signature);
  r.state = "checking";
  save(r);
  let ok = await broadcast(tx);
  r.state = ok ? "held" : ok === false ? "failed" : "unknown";
  save(r);
  records.push(r);
  if (!ok)
    throw Error(
      ok === false
        ? "Entry failed. Check your balance."
        : "Entry uncertain. Check history before retrying.",
    );
  return r;
}
export function award(r, to, reason) {
  if (r.state !== "held") return;
  Object.assign(r, { to, reason, state: "queued" });
  save(r);
  return reason === "Elimination";
}
export function history(pub) {
  return records
    .filter((r) => r.owner === pub || r.to === pub)
    .slice(-6)
    .map(({ entry, state, reason, payout, to, owner }) => ({
      entry,
      state,
      reason,
      payout,
      to,
      owner,
    }));
}
let busy = false;
setInterval(async () => {
  if (busy) return;
  let r = records.find(
    (r) =>
      ["queued", "sending", "unknown", "checking"].includes(r.state) &&
      !(r.after > Date.now()),
  );
  if (!r) return;
  busy = true;
  try {
    let k = await key(r);
    if (["unknown", "checking"].includes(r.state)) {
      if ((await rpc.getBalance(k.publicKey)) >= 100005000) {
        r.state = "held";
        award(r, r.owner, "Recovered refund");
      } else r.after = Date.now() + 60000;
    } else {
      if (!r.raw) {
        let tx = await transfer(k.publicKey, new PublicKey(r.to), 100000000);
        await tx.sign(k);
        r.raw = Buffer.from(await tx.serialize()).toString("base64");
        r.payout = bs58.encode(tx.signature);
        r.state = "sending";
        save(r);
      }
      let bytes = Buffer.from(r.raw, "base64");
      let ok = await broadcast(null, bytes, r.payout);
      if (ok) r.state = "paid";
      else if ((await rpc.getBalance(k.publicKey, "finalized")) >= 100005000) {
        delete r.raw;
        r.after = Date.now() + 5000;
      } else if (
        (
          await rpc.getSignatureStatuses([r.payout], {
            searchTransactionHistory: true,
          })
        ).value[0]?.confirmationStatus === "finalized"
      )
        r.state = "paid";
      else r.after = Date.now() + 30000;
      save(r);
    }
  } catch (e) {
    console.error(e.message);
    r.after = Date.now() + 5000;
  } finally {
    busy = false;
  }
}, 500);
