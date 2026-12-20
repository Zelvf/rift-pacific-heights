# PvP • Player vs Player • Pacific Heights

Desktop WebGL first-person multiplayer shooter. The default Node server uses devnet. Free play and real-money matches use separate Cloudflare deployments. It runs a single 96 m by 96 m arena with a shared matchmaking queue and separate practice matches.

The original neighborhood takes inspiration from San Francisco. It uses generated facade and face textures on custom 3D geometry. The streets slope toward the bay. Buildings are exterior-only, vehicles are stationary cover, and the bridge and skyline are scenery. The server assigns a random face and uniform from ten of each. Active appearances stay unique for the first ten players.

![PvP • Player vs Player lobby and campaign previews](docs/lobby.jpg)

## Cloudflare multiplayer

Install Node.js 24, run `npm ci`, then use `npm run cloud:dev` for local play. To publish your own instance, change the Worker name in wrangler.jsonc, run `npx wrangler login`, then `npm run cloud:deploy`. The Worker serves static assets and uses a SQLite Durable Object per room. Check your account quotas before sharing.

Share the full URL including its room fragment with friends. Anyone with the link can join. Choose **Join match · Free**. The first entrant waits for a second player. Up to 16 can play at once. This deployment has no paid entry or SOL rewards. The live leaderboard resets when the city empties. Shoot crates, lamps or wandering chickens for environmental effects. Only player eliminations count toward kills. Adjust camera shake in Audio & controls.

The wallet icon stays at the top left outside matches. Use a dedicated devnet account. Approve a signed message in Phantom or Solflare, or create a browser wallet. Joining without an account can create one. Save the private key privately on the one-time backup screen. Clearing site data or replacing the browser wallet removes local access. To use that address elsewhere, first import your backup in a trusted wallet app and select the same account when signing in. Never enter a private key on the game site. Review transfers and fees before confirming. Leave the waiting room before sending or switching accounts.

## Separate mainnet deployment

The mainnet Worker is an unaudited, operator-controlled hot wallet implementation. Anyone who controls its secret or can change Worker code can spend the escrow. There is no on-chain enforcement of game outcomes. Do not use the example address or someone else's deployment to hold funds. Treat security review, anti-cheat testing, legal review for the intended jurisdictions and a reliable production RPC as launch work.

Use a separate Worker name and a fresh ESCROW_ADDRESS in wrangler.mainnet.jsonc. Use a dedicated Cloudflare account or restrict deployment access. Build with `npm run mainnet:build` and deploy with `npm run mainnet:deploy`. Configure SOLANA_RPC (HTTPS mainnet URL) and ESCROW_KEY (base58 Solana keypair) as Worker secrets using Wrangler with `-c wrangler.mainnet.jsonc`. Never commit keys, put them in browser assets, pass them as command-line arguments, or use a devnet backup. Keep the same namespace, signer and database for unsettled tickets.

Mainnet uses a single public city. Players can sign in with Phantom, Solflare or a browser wallet. Each life needs separate approval. Visible opponents have name tags. The match earnings panel counts rewards queued by the server. A gold popup and coin sound signal each new reward. Check the wallet for settlement and the current on-chain balance. The lobby shows the top three wallets by all-time paid eliminations. Open Top 50 to see the full first 50 and your own rank. Practice and refunds do not count.

On first visit, PvP generates a wallet locally. **Copy private key & continue** copies the one-time backup and signs you in. **Skip setup** discards the unsaved wallet and stops the automatic prompt. Choose **Wallet → Create new account** to generate another key. Back it up privately before continuing. Clipboard history may keep a copy. A non-exportable signing key remains in IndexedDB even after sign-out, so anyone using that browser profile or code running on this origin can use it. Use a private device and keep the balance small. PvP automatically signs in to the last active browser wallet on reload. Sign out to stop automatic sign-in. Select a saved address to switch accounts. Payments still require confirmation. Clearing site data removes local access. On another device, import the backup into a trusted Solana wallet app and sign in with that app. PvP never asks you to paste the key.

Entry transfers 100,005,000 lamports to the operator. A two-signature fee of 10,000 lamports brings the expected cost to 0.100015 SOL. The extra 5,000 lamports cover the outgoing fee. A kill, survivor exit or queue cancellation settles exactly 0.1 SOL. Network fees are non-refundable. Send funds only through the in-game approval flow. Direct transfers never create tickets.

The /health endpoint checks signer, chain and reserve. Entry requires the Worker binding ENTRIES_OPEN to equal 1 and at least 0.002 SOL above existing obligations including payout fees. Set ENTRIES_OPEN to 0 to disable new quotes and acceptance while continuing settlement. Changes to Worker secrets can restart active rooms. Never infer readiness for public launch from the health check alone. A fee change, unavailable RPC, underfunding or a settlement needing review can pause entry. Use a dedicated RPC with transaction history. A Durable Object stores signed transactions before broadcast and rebroadcasts the same bytes. Finalized deposits enter the queue. Interrupted entries and surviving players are refunded after recovery. Inspect the stakes table for review records and reconcile the original signatures against finalized chain history before any manual action. Never retry an ambiguous settlement with a new signature.

Run `npm run test:security` for the offline accounting and login tests. The integration suite `npm run test:stake` expects only an isolated local validator on port 18899 and local Wrangler on 8791. Use throwaway keys and local-only .dev.vars overrides for ESCROW_ADDRESS, ESCROW_KEY, SOLANA_RPC (http://127.0.0.1:18899) VALIDATOR_GENESIS and ENTRIES_OPEN=1. Fund only the disposable local signer with test tokens before testing.

## Node server quick start

Install Node.js 24 and use a WebGL 2 browser. The server checks the Solana devnet genesis hash on startup, so an internet connection is needed even for practice.

```sh
git clone https://github.com/Zelvf/rift-pacific-heights.git
cd rift-pacific-heights
npm ci
npm start
```

Choose **Practice against bots** to play without funding a wallet. The optional Unreal client is experimental. No engine installation is required for the browser version.

## Play on Mac

You can also double-click `Start.command` on macOS. Open http://127.0.0.1:4173 in Chrome. After changing the client or map, run `npm run build` and refresh.

Practice starts against five bots with no entry cost or prizes. In the lobby, use Audio & controls to set independent volumes and test gunfire and footsteps. Audio begins after user interaction.

- Move with WASD, arrows, a standard gamepad D-pad or left stick, or the on-screen touch pad. Turn with the mouse, right stick or by dragging on the touch screen.
- Click the arena to capture the cursor. Fire with left click, Space or RT. Right click or LT aims the rifle and temporarily lowers the sniper scope. Use Shift or LB to sprint.
- Press 1 for automatic rifle, 2 for the 6× sniper scope or Y to switch. The rifle holds 30 rounds and deals 25 body or 50 head damage. The sniper holds five rounds and deals 85 body or 100 head damage with 1.2 seconds between shots. R or X reloads.
- The minimap shows gold ladder markers and brief red gunfire contacts. Approach a gold ladder and press E, gamepad A or Climb. Wait for the climb to finish. Use the ladder again to descend. The four central roofs are accessible.
- Escape releases the cursor. Select Leave or press Q after releasing the cursor. M toggles effects. Opening settings during combat does not pause the match.

For paid play, use two separate browser profiles or devices on the same server. Each profile has a browser-local game wallet. Open Wallet, copy the address and request devnet SOL at https://faucet.solana.com. Allow at least 0.101 SOL per profile. Reopen Wallet to refresh. Never use real assets. Back up your game wallet before clearing site data.

## Node server devnet match rules

The first paid entrant waits until a second connects. The live city then accepts new arrivals continuously, with a 16-player simultaneous limit. Each new player has three seconds of spawn protection and cannot fire during that time. There is no round timer. The last survivor can remain for the next challenger or leave. The city resets when empty. A full city rejects new entry requests. Payments already in flight wait for a vacancy if the last slot fills during confirmation.

One life costs 0.1 devnet SOL plus 0.00001 SOL in expected network fees. Each kill sends 0.1 to the killer independently of later deaths. Entering again requires a new payment. A player who exits alive, disconnects alive or cancels while waiting gets the 0.1 stake back. Fees are spent. There is no automatic re-entry. Gold Rush and High Ground are disabled previews with no active prize or payment functionality.

## Audio credits

The background track is a looped electronic keyboard rendering of J. S. Bach’s Prelude in C minor, BWV 847, from the 1866 Breitkopf & Härtel edition. Note data was converted from Davide Castellone’s public-domain [Mutopia transcription](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=550) at a steady 96 BPM. Sound effects use real-time Web Audio synthesis.

## Operator notes

The server defaults to loopback. To serve multiple machines use a single Node instance behind HTTPS with WebSocket upgrades and original Host preserved. Set HOST=0.0.0.0 only on a protected host. The included Dockerfile targets port 4173 and needs a persistent writable volume at /app/.vault. Check /health for HTTP liveness. Docker packaging has not been run here.

Keep .vault private. It contains plaintext devnet signing keys and transaction records. Never run multiple instances against the same directory. On restart the process queues refunds for held tickets and retries pending transfers. Review any unknown, checking or sending records against the chain before intervening. Wallet history links to the explorer. The game server controls outcomes and custody. Browser storage, disconnect refunds, automated aiming, collusion, RPC throttling and single-host failure remain launch risks. No mainnet deployment, independent security review, load certification or regulatory approval is included.

## Verify locally

Use three shells from the project directory. Use a fresh validator ledger and keep .test paired with that validator.

1. `solana-test-validator --bind-address 127.0.0.1 --rpc-port 18899 --ledger /tmp/rift-validator`
2. `LOCAL_TEST=1 PORT=4174 node server.mjs`
3. `npm test`

The integration test signs entries with fresh wallets, fires through the server, checks three wallets, late joins, payouts, continued play, reentry, survivor refunds and waiting room cancellation. Local validator keys stay in .test. The default server separately checks the devnet genesis hash at startup.

## Unreal Engine and changing weather

See [the Unreal project guide](Unreal/README.md) for the optional local Unreal 5.7 client. Both renderers use a six-minute day cycle and recurring rain. The browser renderer works independently. The Unreal client is awaiting an engine build. The streaming-enabled local server starts with `npm run stream`. Standard `npm start` runs browser mode alone.

## License

The game code and project artwork are available under the [ISC license](LICENSE). The game uses AI-generated textures and campaign illustrations. The musical score and transcription are public domain as described above. Dependencies retain their respective licenses. Unreal Engine is installed separately and is subject to [Epic’s terms](https://www.unrealengine.com/eula/unreal).

## Contributing

Open an issue or a pull request with reproduction steps and the checks you ran. Use a local validator for payment tests. Keep wallet data, credentials, logs and private keys out of commits, screenshots and issue reports.
