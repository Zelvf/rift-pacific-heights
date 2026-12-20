import { build } from "esbuild";
import fs from "node:fs/promises";
import sharp from "sharp";
const paid = process.argv.includes("--paid");
const dir = paid ? "dist-paid" : "dist";
await fs.mkdir(dir, { recursive: true });
const names = ["campaigns", "face", "face1", "face2", "face3", "block"];
const allowed = new Set([
  "index.html",
  "game.js",
  "_headers",
  "icon.svg",
  ...names.map((name) => name + ".webp"),
]);
if (
  (await fs.lstat(dir)).isSymbolicLink() ||
  (await fs.readdir(dir, { withFileTypes: true })).some(
    (f) => !f.isFile() || !allowed.has(f.name),
  )
)
  throw Error("Unexpected file in public build directory");
let html = (await fs.readFile("public/index.html", "utf8"))
  .replace('<html lang="en">', '<html lang="en" data-free="1">')
  .replace(
    /<p id="rules">[\s\S]*?<\/p>/,
    '<p id="rules">Send your friends this room link. The fight starts when two players join. Drop back in after every elimination.</p>',
  )
  .replace(
    /<button id="enter" disabled>[\s\S]*?<\/button>/,
    '<button id="enter" disabled>Join match · Free</button>',
  )
  .replace(/<a\s+id="view"[\s\S]*?<\/a\s*>/, '<a id="view" hidden></a>')
  .replace("<title>", '<link rel="icon" href="/icon.svg"><title>')
  .replace("SOLANA DEVNET", "FREE PLAY")
  .replace(/5 SOL\s*<small>DEVNET<\/small>/, paid ? "5 SOL" : "SOON")
  .replaceAll("campaigns.png", "campaigns.webp");
if (paid) {
  const vault = JSON.parse(await fs.readFile("wrangler.mainnet.jsonc", "utf8"))
    .vars.ESCROW_ADDRESS;
  html = html
    .replace('data-free="1"', 'data-escrow="' + vault + '"')
    .replace(
      /<p id="rules">[\s\S]*?<\/p>/,
      '<p id="rules"><b>0.1 SOL per life</b> + 0.000015 SOL in fees. Earn 0.1 SOL per kill. Leave alive for a stake refund. Die and lose your stake. The operator holds funds.</p>',
    )
    .replace("Join match · Free", "Play")
    .replace("FREE PLAY", "SOLANA")
    .replace(
      "Use a dedicated devnet wallet.",
      "Or create a wallet on this device. Sign-in is free.",
    )
    .replace(/<button id="resumeWallet">.*?<\/button>/, "")
    .replace("Devnet only · Never send real funds", "Solana wallet")
    .replace(/<a href="https:\/\/faucet.solana.com\/"[^>]*>.*?<\/a>/, "")
    .replace(
      "Never send it to anyone or use this wallet for real funds.",
      "Anyone with the key can spend your SOL. Never share it. This site and anyone using this browser profile can authorize payments. Keep only small amounts here.",
    )
    .replace(
      "After you save it, this browser remembers the wallet.",
      "Paste the copied key into a private password manager immediately, then clear your clipboard history. This browser remembers the wallet.",
    )
    .replace(" or replacing this account", "")
    .replace(" and understand this replaces the browser wallet", " privately")
    .replaceAll("Devnet only", "Solana")
    .replaceAll("devnet SOL", "SOL");
}
await fs.writeFile(dir + "/index.html", html);
await fs.writeFile(
  dir + "/_headers",
  `/*
  X-Content-Type-Options: nosniff
  X-Frame-Options: DENY
  Referrer-Policy: no-referrer
  Content-Security-Policy: default-src 'self'; connect-src 'self' ${paid && process.env.PVP_WSS_ORIGIN ? new URL(process.env.PVP_WSS_ORIGIN).origin : "wss:"} ${paid ? "https://api.mainnet-beta.solana.com" : "https://api.devnet.solana.com"}; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'none'
  Permissions-Policy: microphone=(), camera=(), geolocation=()
`,
);
await Promise.all(
  names.map((name) =>
    sharp("public/" + name + ".png")
      .webp({ quality: 86 })
      .toFile(dir + "/" + name + ".webp"),
  ),
);
await build({
  entryPoints: ["game.js"],
  bundle: true,
  minify: true,
  outfile: dir + "/game.js",
  plugins: [
    {
      name: "webp",
      setup(b) {
        b.onLoad(
          { filter: /\/(face|city|weather)\.js$/ },
          async ({ path }) => ({
            contents: (await fs.readFile(path, "utf8")).replaceAll(
              ".png",
              ".webp",
            ),
            loader: "js",
          }),
        );
      },
    },
  ],
});
await fs.writeFile(
  dir + "/icon.svg",
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="#0b171c"/><path stroke="#ffad40" stroke-width="7" d="M9 53L25 11M24 53L40 11M39 53L55 11"/></svg>',
);
