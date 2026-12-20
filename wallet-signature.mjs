import nacl from "tweetnacl";
import bs58 from "bs58";
import { VersionedTransaction } from "@solana/web3.js";
import { encode, wire } from "./stake.mjs";

function asBytes(value) {
  if (typeof value === "string") return bs58.decode(value);
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  if (value?.type === "Buffer") value = value.data;
  return Uint8Array.from(value);
}

export async function signExact(provider, address, bytes) {
  const message = bytes.slice();
  const count = message[0] === 128 ? message[1] : message[0];
  const key = bs58.decode(address);
  const offset = message[0] === 128 ? 5 : 4;
  if (
    (count !== 1 && count !== 2) ||
    !nacl.verify(key, message.slice(offset, offset + 32))
  )
    throw Error("Wallet does not match the transaction payer.");
  const tx = VersionedTransaction.deserialize(
    wire(message, ...Array.from({ length: count }, () => new Uint8Array(64))),
  );
  if (!nacl.verify(message, tx.message.serialize()))
    throw Error("Could not prepare the exact payment.");
  if (provider.publicKey?.toString() !== address)
    throw Error("Wallet changed. Sign in again.");
  let result = await provider.signTransaction(tx);
  if (provider.publicKey?.toString() !== address)
    throw Error("Wallet changed during approval.");
  if (result?.signedTransaction || result instanceof Uint8Array)
    result = VersionedTransaction.deserialize(
      asBytes(result.signedTransaction ?? result),
    );
  const returned =
    result?.message?.serialize?.() ?? result?.serializeMessage?.();
  if (returned && encode(returned) !== encode(message))
    throw Error(
      "Wallet changed the payment or fees. Nothing was submitted. Check wallet settings and retry.",
    );
  const candidates = [
    result?.signature,
    ...(result?.signatures ?? []),
    ...tx.signatures,
  ];
  for (const item of candidates) {
    if (!item) continue;
    let sig;
    try {
      sig = asBytes(item.signature ?? item);
    } catch {
      continue;
    }
    if (sig.length === 64 && nacl.sign.detached.verify(message, sig, key))
      return sig;
  }
  throw Error(
    "No valid player signature returned. Nothing was submitted. Reconnect the selected wallet.",
  );
}
