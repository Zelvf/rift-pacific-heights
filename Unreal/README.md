# RIFT for Unreal Engine 5.7

This source project adds a native rendering client for the same Pacific Heights match server as the browser game. Unreal runs on the host. The browser handles controls, the HUD, wallet, lobby and sound effects. Node runs the combat simulation and payouts. The Unreal process receives player positions, camera angles, ammunition state and the match clock. Wallet keys stay outside the renderer.

## Build and launch on Mac

1. Install Unreal Engine 5.7 through Epic Games Launcher. Xcode, Apple Metal tools, Node 24 and Chrome are also needed.
2. Double-click **Build Unreal.command** in the parent folder. The default engine directory is `/Users/Shared/Epic Games/UE_5.7`. If the engine is on another volume, launch from Terminal with `UE_ROOT="/path/to/UE_5.7" "./Build Unreal.command"`.
3. The launcher bakes City.bin and the leaf texture, then builds the C++ editor target, runs the Python material importer and starts Unreal in standalone game mode at 1280 × 720. The level is generated from the locally generated City.bin at runtime. The empty Entry map in the editor is intentional.
4. Open http://127.0.0.1:4173 in Chrome. After the Unreal window loads, click **Browser 3D** in the lobby. Wait for **Unreal connected** and choose **Practice**. The video replaces the game view during the match. The lobby uses WebGL. If the stream drops the game falls back to browser rendering.
5. Quit the Unreal window to stop rendering. If the launcher started its own server it will stop that process on exit.

## Local connections

The launcher configures one GPU view. The local broker listens on port 8790 and streams world data to /view/0. Epic signalling uses ports 8888 for Unreal and 8810 for the browser. Each additional view requires another rendering process. For example, start Node with `RIFT_VIEWS=2 node server.mjs` and launch two game clients using arguments `-RiftView=0 -PixelStreamingURL=ws://127.0.0.1:8888` and `-RiftView=1 -PixelStreamingURL=ws://127.0.0.1:8889`. Keep the endpoints on loopback. This configuration has no Internet-facing GPU fleet, TLS gateway or TURN deployment.

## Checks

Run from the parent directory. Use `npm ci` in a fresh checkout and `npm run stream` if the streaming server is stopped. Run `npm run bake` before checking a fresh clone. Keep the Unreal process closed during the synthetic test.

- `npm run test:stream` uses two headless Chrome pages and a synthetic video source. It tests player assignment, WebRTC video decode, match state delivery and fallback on disconnect.
- `python3 Unreal/Tools/check.py` validates the binary index ranges, project descriptor and Python importer syntax.
- `npm run bake` regenerates the geometry from the web scene using Chrome. Rebuild Unreal after changing the material sources or geometry.
- The main README describes the separate two-wallet integration test.

## Build status

The browser tests and mesh checks passed. Epic sign-in and installation of the Unreal SDK are still required on this Mac. The C++ code and material import have not been built or run against the engine yet. The assets are the project's original meshes, including an articulated operator with ten selectable face textures assigned by the server. No MetaHuman content is included. The night lighting and rain in the browser have been previewed. Visual parity, performance, and native video encoding need verification in Unreal. Public devnet settlement and mainnet deployment remain outside the verified tests.
