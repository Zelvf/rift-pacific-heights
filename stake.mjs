import bs58 from "bs58";
export const MAINNET = "5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d";
const budgetProgram = bs58.decode(
  "ComputeBudget111111111111111111111111111111",
);
export const STAKE = 100000000;
export const RESERVE = 5000;
const memo = bs58.decode("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr");
export const encode = (b) => btoa(String.fromCharCode(...b));
export const decode = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
function key(s) {
  const k = bs58.decode(s);
  if (k.length !== 32) throw Error("Bad address");
  return k;
}
// Payment message with a single transfer and a unique public memo.
// Entry requires both payer and vault signatures so a discarded quote cannot land.
export function payment(
  from,
  to,
  blockhash,
  id,
  entry,
  version = "legacy",
  fixedBudget = false,
) {
  if (!/^[0-9a-f-]{36}$/.test(id) || from === to)
    throw Error("Invalid payment");
  const data = new Uint8Array(8);
  new DataView(data.buffer).setBigUint64(
    0,
    BigInt(STAKE + (entry ? RESERVE : 0)),
    true,
  );
  const note = new TextEncoder().encode(
    (entry ? "PvP entry " : "PvP settlement ") + id,
  );
  // Pin a 100,000 CU limit and zero priority fee before either party signs.
  const budget = fixedBudget
    ? [4, 0, 5, 2, 160, 134, 1, 0, 4, 0, 9, 3, 0, 0, 0, 0, 0, 0, 0, 0]
    : [];
  const legacy = Uint8Array.of(
    entry ? 2 : 1,
    0,
    fixedBudget ? 3 : 2,
    fixedBudget ? 5 : 4,
    ...key(from),
    ...key(to),
    ...new Uint8Array(32),
    ...memo,
    ...(fixedBudget ? budgetProgram : []),
    ...key(blockhash),
    fixedBudget ? 4 : 2,
    ...budget,
    2,
    2,
    0,
    1,
    12,
    2,
    0,
    0,
    0,
    ...data,
    3,
    0,
    note.length,
    ...note,
  );
  // Version 0 uses the same static accounts and an empty lookup table list.
  if (version === 0) return Uint8Array.of(128, ...legacy, 0);
  if (version !== "legacy") throw Error("Unsupported transaction version");
  return legacy;
}
export function wire(message, ...signatures) {
  if (
    signatures.length !== (message[0] === 128 ? message[1] : message[0]) ||
    signatures.some((s) => s.length !== 64)
  )
    throw Error("Incorrect signatures");
  return Uint8Array.of(
    signatures.length,
    ...signatures.flatMap((s) => [...s]),
    ...message,
  );
}
