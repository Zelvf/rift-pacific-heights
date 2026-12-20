// Browser-only signer. No RPC or game server receives the private key.
import nacl from "tweetnacl";
import bs58 from "bs58";
import {
  ComputeBudgetProgram,
  PublicKey,
  SystemProgram,
  Transaction,
} from "@solana/web3.js";
const $ = (id) => document.getElementById(id);
import { signExact } from "./wallet-signature.mjs";
import { MAINNET, payment, encode } from "./stake.mjs";
const vault = document.documentElement.dataset.escrow;
const unit = vault ? " SOL" : " devnet SOL";
const genesis = vault
  ? MAINNET
  : "EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG";
const endpoint = vault
  ? "https://api.mainnet-beta.solana.com"
  : "https://api.devnet.solana.com";
const format = (n) =>
  (Number(n) / 1e9).toFixed(9).replace(/0+$/, "").replace(/\.$/, "");
let active,
  loading,
  db,
  pending,
  processing = false,
  checked = false;
async function rpc(method, params = []) {
  const r = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    signal: AbortSignal.timeout(12500),
  });
  if (!r.ok) throw Error("Solana unavailable. Retry later.");
  const body = await r.json();
  if (body.error)
    throw Error(
      body.error.message?.slice(0, 120) || "Solana rejected request.",
    );
  return body.result;
}
async function check() {
  if (!checked && (await rpc("getGenesisHash")) !== genesis)
    throw Error("Wrong network.");
  checked = true;
}
function store(op, record, address) {
  const key = vault ? "live:" + (record?.address || address || "") : "devnet";
  return new Promise((resolve, reject) => {
    const tx = db.transaction(
      "keys",
      ["get", "list"].includes(op) ? "readonly" : "readwrite",
    );
    const s = tx.objectStore("keys");
    const req =
      op === "list"
        ? s.getAllKeys()
        : op === "get"
          ? s.get(key)
          : op === "put"
            ? s.put(record, key)
            : s.add(record, key);
    tx.oncomplete = () => resolve(req.result);
    tx.onabort = () =>
      reject(Error("Wallet storage unavailable. Reload and try again."));
  });
}
async function connect() {
  if (db) return;
  db = await new Promise((resolve, reject) => {
    const open = indexedDB.open("pvp-signer", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("keys");
    open.onsuccess = () => resolve(open.result);
    open.onerror = () =>
      reject(Error("Allow browser storage to create a game wallet."));
  });
}
async function savedAddresses() {
  await connect();
  return (await store("list"))
    .filter((key) => typeof key === "string" && key.startsWith("live:"))
    .map((key) => key.slice(5));
}
export async function listSaved() {
  if (!vault) return;
  const list = $("savedList");
  list.hidden = true;
  const addresses = await savedAddresses();
  list.replaceChildren(new Option("Switch to a saved account…", ""));
  for (const addr of addresses) list.add(new Option(addr, addr));
  list.hidden = !addresses.length;
}
async function firstUse(replace = false, automatic = false) {
  await connect();
  let found = await store("get");
  if (found && !replace) return found;
  const old = vault || replace ? null : localStorage.getItem("riftDev");
  const pair = old
    ? nacl.sign.keyPair.fromSeed(bs58.decode(old))
    : nacl.sign.keyPair();
  const priv = pair.secretKey;
  const pkcs = Uint8Array.from([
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
    ...priv.slice(0, 32),
  ]);
  const signer = await crypto.subtle.importKey(
    "pkcs8",
    pkcs,
    "Ed25519",
    false,
    ["sign"],
  );
  pkcs.fill(0);
  const record = { signer, address: bs58.encode(pair.publicKey) };
  const modal = $("backup");
  const manual = (show) => {
    $("saved").parentElement.hidden = !show;
    $("acceptKey").hidden = !show;
  };
  manual(!automatic);
  $("copyKey").disabled = false;
  $("copyKey").querySelector(".btnLabel").textContent = automatic
    ? "Copy private key & continue"
    : "Copy private key";
  $("cancelKey").querySelector(".btnLabel").textContent = automatic
    ? "Skip setup"
    : "Cancel";
  try {
    const ok = await new Promise((resolve) => {
      $("oneTime").textContent = bs58.encode(priv);
      $("copyStatus").textContent = "Clipboard history may retain a copy.";
      $("copyKey").onclick = async () => {
        const handler = $("copyKey").onclick;
        $("copyKey").disabled = true;
        try {
          await navigator.clipboard.writeText($("oneTime").textContent);
          if (!modal.open || handler !== $("copyKey").onclick) return;
          if (automatic) {
            $("saved").checked = true;
            $("oneTime").textContent = "";
            modal.close("saved");
            return;
          }
          $("copyStatus").textContent =
            "Copied. Save it privately, then clear your clipboard history.";
        } catch {
          if (!modal.open || handler !== $("copyKey").onclick) return;
          manual(true);
          $("copyStatus").textContent =
            "Select the key, copy it manually and confirm you saved it.";
        } finally {
          if (handler === $("copyKey").onclick) $("copyKey").disabled = false;
        }
      };
      $("saved").checked = false;
      $("acceptKey").disabled = true;
      $("saved").onchange = () =>
        ($("acceptKey").disabled = !$("saved").checked);
      $("acceptKey").onclick = () => {
        $("oneTime").textContent = "";
        modal.close("saved");
      };
      $("cancelKey").onclick = () => {
        $("oneTime").textContent = "";
        modal.close("cancel");
      };
      modal.returnValue = "";
      modal.onclose = () =>
        resolve(modal.returnValue === "saved" && $("saved").checked);
      modal.showModal();
    });
    if (!ok) {
      if (automatic) localStorage.pvpSetupSkipped = "1";
      return null;
    }
    await store(!vault && replace ? "put" : "add", record);
    if (old) localStorage.removeItem("riftDev");
    return record;
  } finally {
    priv.fill(0);
    $("copyKey").onclick = null;
    $("oneTime").textContent = "";
  }
}
function loginMessage(address, challenge) {
  const text =
    location.origin +
    " requests a PvP sign-in.\nWallet: " +
    address +
    "\nThis does not authorize a transaction.\nNonce: " +
    challenge;
  return new TextEncoder().encode(text);
}
async function activate(record, auth) {
  if (!record) return null;
  if (vault) {
    const { address, signer } = record;
    const bytes = loginMessage(address, await auth("challenge"));
    const signature = bs58.encode(
      new Uint8Array(await crypto.subtle.sign("Ed25519", signer, bytes)),
    );
    await auth("login", { address, signature });
  }
  if (vault) localStorage.pvpLastAddress = record.address;
  active = record;
  localStorage.removeItem("pvpLoggedOut");
  $("address").textContent = active.address;
  refreshBalance();
  return active;
}
export async function ensure(replace = false, auth) {
  if (active && !replace) return active;
  if (!loading)
    loading = firstUse(replace).finally(() => {
      loading = null;
    });
  return activate(await loading, auth);
}
export async function openPlayerWallet(auth) {
  // Serialize first visits so two tabs cannot offer different new keys.
  const start = async () => {
    if (localStorage.pvpLoggedOut) return null;
    if (
      localStorage.pvpLastAddress ||
      localStorage.pvpSetupSkipped ||
      (await savedAddresses()).length
    )
      return restore(false, auth);
    const record = await firstUse(false, true);
    if (!record) return null;
    return activate(record, auth);
  };
  return navigator.locks
    ? navigator.locks.request("pvp-wallet-start", start)
    : start();
}
export async function restore(explicit = false, auth) {
  if (!explicit && localStorage.pvpLoggedOut) return null;
  if (vault) {
    let address = explicit ? $("savedList").value : localStorage.pvpLastAddress;
    if (!explicit && !address) {
      // Older profiles have no last-used address. Never guess between accounts.
      const addresses = await savedAddresses();
      if (addresses.length === 1) address = addresses[0];
    }
    if (!address) return null;
    await connect();
    const record = await store("get", null, address);
    if (record?.address !== address || (localStorage.pvpLoggedOut && !explicit))
      return null;
    return activate(record, auth);
  }
  await connect();
  return activate(await store("get"), auth);
}
let readBalance;
export function setBalanceReader(reader) {
  readBalance = reader;
}
function displayBalance(account, n) {
  if (active !== account || !Number.isSafeInteger(n) || n < 0) return;
  account.balance = n;
  $("funds").textContent = format(n) + unit;
  $("walletLabel").textContent = format(n) + (vault ? " SOL" : " SOL · DEV");
}
export async function refreshBalance() {
  const account = active;
  if (!account) return;
  if (account.refreshing) return account.refreshing;
  if (account.balance === undefined) {
    $("funds").textContent = "Checking balance…";
    $("walletLabel").textContent = "Wallet · …";
  }
  account.refreshing = (async () => {
    try {
      if (
        account.provider &&
        account.provider.publicKey?.toString() !== account.address
      )
        throw Error("switched");
      let n;
      if (vault && readBalance) {
        try {
          n = await readBalance(account.address);
        } catch {
          // A fast account switch can fall inside the server's 800 ms limit.
          await new Promise((resolve) => setTimeout(resolve, 1000));
          if (active !== account) return;
          n = await readBalance(account.address);
        }
      } else {
        await check();
        n = (
          await rpc("getBalance", [
            account.address,
            { commitment: "confirmed" },
          ])
        ).value;
      }
      displayBalance(account, n);
    } catch (e) {
      if (active !== account) return;
      const switched = e.message === "switched";
      $("funds").textContent = switched
        ? "Wallet changed. Sign in again."
        : account.balance !== undefined
          ? format(account.balance) + unit + " · Last known balance"
          : "Balance unavailable. Tap Refresh.";
      $("walletLabel").textContent = switched
        ? "Switch wallet"
        : account.balance !== undefined
          ? format(account.balance) + unit + " · Last known"
          : "Wallet · Retry";
    }
  })();
  try {
    await account.refreshing;
  } finally {
    account.refreshing = null;
  }
}
const message = (t) => ($("transferStatus").textContent = t);
export function walletPanel() {
  if (!active) return;
  $("panel").showModal();
  refreshBalance();
}
$("copyAddress").onclick = async () => {
  try {
    await navigator.clipboard.writeText(active.address);
    message("Receive address copied.");
  } catch {
    message("Select and copy the public address above.");
  }
};
$("refreshFunds").onclick = refreshBalance;
$("refreshFunds").onkeydown = (e) => {
  if (e.key === "Enter" || e.key === " ") {
    e.preventDefault();
    refreshBalance();
  }
};
$("closeWallet").onclick = () => $("panel").close();
$("cancelTransfer").onclick = () => {
  pending = null;
  $("reviewBox").hidden = true;
  $("transfer").hidden = false;
};
$("transfer").onsubmit = async (e) => {
  e.preventDefault();
  if (processing || !active) return;
  const raw = $("amount").value.trim(),
    recipient = $("recipient").value.trim();
  try {
    processing = true;
    $("review").disabled = true;
    message("Checking network and fee…");
    if (!/^(0|[1-9]\d{0,6})(\.\d{1,9})?$/.test(raw))
      throw Error("Enter a positive amount with up to nine decimals.");
    const [whole, frac = ""] = raw.split("."),
      lamports = BigInt(whole) * 1000000000n + BigInt(frac.padEnd(9, "0"));
    if (lamports <= 0n || lamports > BigInt(Number.MAX_SAFE_INTEGER))
      throw Error("Invalid transfer amount.");
    const to = new PublicKey(recipient),
      from = new PublicKey(active.address);
    if (
      !PublicKey.isOnCurve(to.toBytes()) ||
      recipient === active.address ||
      to.toString() !== recipient ||
      recipient === SystemProgram.programId.toString()
    )
      throw Error("Use another standard Solana wallet address.");
    await check();
    const [latest, bal] = await Promise.all([
      rpc("getLatestBlockhash", [{ commitment: "confirmed" }]),
      rpc("getBalance", [active.address, { commitment: "confirmed" }]),
    ]);
    const tx = new Transaction({
      feePayer: from,
      recentBlockhash: latest.value.blockhash,
    }).add(
      ComputeBudgetProgram.setComputeUnitLimit({ units: 100000 }),
      ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 0 }),
      SystemProgram.transfer({
        fromPubkey: from,
        toPubkey: to,
        lamports: Number(lamports),
      }),
    );
    const bytes = tx.serializeMessage();
    const fee = (
      await rpc("getFeeForMessage", [
        btoa(String.fromCharCode(...bytes)),
        { commitment: "confirmed" },
      ])
    ).value;
    if (!Number.isSafeInteger(fee) || fee < 0)
      throw Error("Fee unavailable, please retry.");
    if (BigInt(bal.value) < lamports + BigInt(fee))
      throw Error("Not enough SOL to cover amount and fee.");
    pending = { bytes, tx, from, until: Date.now() + 40000 };
    $("reviewText").textContent =
      "Recipient " +
      recipient +
      "\nAmount " +
      format(lamports) +
      " SOL\nNetwork fee " +
      format(fee) +
      " SOL\nTotal " +
      format(lamports + BigInt(fee)) +
      unit;
    $("transfer").hidden = true;
    $("reviewBox").hidden = false;
    message("Check the full address. Confirmed transfers cannot be undone.");
  } catch (err) {
    message(err.message);
  } finally {
    processing = false;
    $("review").disabled = false;
  }
};
$("confirmTransfer").onclick = async () => {
  if (!pending || processing) return;
  const { bytes, tx, from, until } = pending;
  pending = null;
  processing = true;
  $("confirmTransfer").disabled = true;
  $("cancelTransfer").disabled = true;
  let sig;
  try {
    if (Date.now() > until) throw Error("Quote expired. Review again.");
    const signature = await signTransfer(bytes);
    tx.addSignature(from, signature);
    const raw = await tx.serialize();
    sig = bs58.encode(signature);
    $("receipt").href =
      "https://explorer.solana.com/tx/" +
      sig +
      (vault ? "" : "?cluster=devnet");
    $("receipt").hidden = false;
    message(vault ? "Sending SOL…" : "Sending on devnet…");
    const sent = await rpc("sendTransaction", [
      btoa(String.fromCharCode(...raw)),
      { encoding: "base64", preflightCommitment: "confirmed", maxRetries: 3 },
    ]);
    if (sent !== sig) throw Error("Unexpected signature.");
    for (let i = 0; i < 18; i++) {
      await new Promise((r) => setTimeout(r, 1300));
      const status = (await rpc("getSignatureStatuses", [[sig]])).value[0];
      if (status?.err) {
        message("Transaction failed. Check the receipt.");
        return;
      }
      if (["confirmed", "finalized"].includes(status?.confirmationStatus)) {
        message(
          vault ? "Transfer confirmed." : "Transfer confirmed on devnet.",
        );
        $("transfer").reset();
        return;
      }
    }
    throw Error("Pending");
  } catch (e) {
    message(
      sig
        ? "Confirmation unavailable. Check the receipt before retrying."
        : e.message,
    );
  } finally {
    processing = false;
    $("confirmTransfer").disabled = false;
    $("cancelTransfer").disabled = false;
    $("reviewBox").hidden = true;
    $("transfer").hidden = false;
    refreshBalance();
  }
};

export function current() {
  return active;
}
export async function signTransfer(bytes) {
  if (!active) throw Error("Sign in first.");
  if (!active.provider)
    return new Uint8Array(
      await crypto.subtle.sign("Ed25519", active.signer, bytes),
    );
  const account = active;
  const sig = await signExact(account.provider, account.address, bytes);
  if (active !== account) throw Error("Wallet changed during approval.");
  return sig;
}
export async function signIn(type, getChallenge, verifyProof) {
  const provider =
    type === "phantom"
      ? window.phantom?.solana ||
        (window.solana?.isPhantom ? window.solana : null)
      : window.solflare;
  if (!provider)
    throw Error(
      "Open this page in the " +
        type +
        " wallet browser or install its browser extension.",
    );
  await provider.connect();
  const address = provider.publicKey?.toString();
  if (!address) throw Error("No wallet selected.");
  if (address === vault)
    throw Error(
      "This is the escrow wallet. Switch to a separate player wallet and try again.",
    );
  const challenge = await getChallenge();
  const bytes = loginMessage(address, challenge);
  const response = await provider.signMessage(bytes, "utf8");
  if (provider.publicKey?.toString() !== address)
    throw Error("Wallet changed during sign-in");
  const sig = Uint8Array.from(response.signature ?? response);
  if (!nacl.sign.detached.verify(bytes, sig, bs58.decode(address)))
    throw Error("Signature mismatch.");
  await verifyProof({ address, signature: bs58.encode(sig) });
  if (provider.publicKey?.toString() !== address)
    throw Error("Wallet changed during sign-in");
  active = { address, provider };
  localStorage.pvpLoggedOut = "1";
  $("address").textContent = address;
  refreshBalance();
  return true;
}
export function signOut() {
  if (processing) throw Error("Wait for the transfer to finish.");
  active?.provider?.disconnect?.();
  active = null;
  pending = null;
  localStorage.pvpLoggedOut = "1";
  $("transfer").reset();
  $("reviewBox").hidden = true;
  $("transfer").hidden = false;
  $("receipt").hidden = true;
  $("address").textContent = "";
  $("funds").textContent = "";
  message("");
  $("walletLabel").textContent = "Wallet · Sign in";
}

export async function approveEntry({
  quoteId,
  version,
  fixedBudget,
  blockhash,
  lamports,
  until,
  serverNow,
}) {
  if (!vault || !active) throw Error("Sign in first.");
  $("approveEntry").querySelector(".btnLabel").textContent = active.provider
    ? "Continue to wallet"
    : "Pay 0.100015 SOL";
  const bytes = payment(
    active.address,
    vault,
    blockhash,
    quoteId,
    true,
    version,
    fixedBudget,
  );
  const account = active;
  displayBalance(account, lamports);
  $("entryFunds").textContent =
    account.balance === undefined ? "—" : format(account.balance) + unit;
  const dialog = $("entryReview");
  const lifetime = Number.isFinite(until - serverNow)
    ? Math.min(40000, until - serverNow - 3000)
    : 38000;
  const deadline = performance.now() + lifetime;
  const accepted = await new Promise((resolve) => {
    dialog.returnValue = "cancel";
    const tick = () => {
      const seconds = Math.ceil((deadline - performance.now()) / 1000);
      $("entryTime").textContent = seconds + "s";
      if (seconds <= 0) dialog.close("expired");
    };
    const timer = setInterval(tick, 250);
    dialog.onclose = () => {
      clearInterval(timer);
      resolve(dialog.returnValue);
    };
    dialog.showModal();
    tick();
  });
  if (accepted === "expired" || performance.now() >= deadline)
    throw Error("Entry expired. Press Play to try again.");
  if (accepted !== "approve") throw Error("Entry cancelled.");
  if (account !== active) throw Error("Wallet changed. Sign in again.");
  return encode(await signTransfer(bytes));
}
