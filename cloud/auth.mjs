import bs58 from "bs58";
import { ed25519 } from "@noble/curves/ed25519";
export async function verifyLogin(site, nonce, address, signature) {
  try {
    if (
      typeof address !== "string" ||
      typeof signature !== "string" ||
      address.length > 44 ||
      signature.length > 88
    )
      return false;
    const bytes = bs58.decode(address),
      sig = bs58.decode(signature);
    if (
      bytes.length !== 32 ||
      sig.length !== 64 ||
      bs58.encode(bytes) !== address
    )
      return false;
    const point = ed25519.Point.fromHex(bytes, false);
    if (point.isSmallOrder() || !point.isTorsionFree()) return false;
    const pub = await crypto.subtle.importKey("raw", bytes, "Ed25519", false, [
      "verify",
    ]);
    const message =
      site +
      " requests a PvP sign-in.\nWallet: " +
      address +
      "\nThis does not authorize a transaction.\nNonce: " +
      nonce;
    return await crypto.subtle.verify(
      "Ed25519",
      pub,
      sig,
      new TextEncoder().encode(message),
    );
  } catch {
    return false;
  }
}
