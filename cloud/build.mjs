import { build } from "esbuild";
import fs from "node:fs/promises";
import sharp from "sharp";
const dir = "dist";
await fs.mkdir(dir, { recursive: true });
const names = ["campaigns", "face", "face1", "face2", "face3", "block"];
const html = (await fs.readFile("public/index.html", "utf8"))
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
  .replace(/5 SOL\s*<small>DEVNET<\/small>/, "SOON")
  .replaceAll("campaigns.png", "campaigns.webp");
await fs.writeFile(dir + "/index.html", html);
await fs.writeFile(
  dir + "/_headers",
  `/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: no-referrer
  Content-Security-Policy: default-src 'self'; connect-src 'self' wss: https://api.devnet.solana.com; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; object-src 'none'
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
