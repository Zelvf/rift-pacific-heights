import { SignallingServer } from "@epicgames-ps/lib-pixelstreamingsignalling-ue5.7";
import { WebSocketServer } from "ws";
import { randomUUID } from "node:crypto";

// Each local Unreal process owns exactly one player connection and one camera.
export function pool(size, gamePort) {
  if (!Number.isInteger(size) || size < 1 || size > 8)
    throw Error("Expected 1-8 renderers");
  const host = "127.0.0.1",
    slots = [];
  for (let i = 0; i < size; i++) {
    const playerPort = 8810 + i,
      streamerPort = 8888 + i;
    const slot = { playerPort };
    slots.push(slot);
    const signals = new SignallingServer({
      playerPort,
      streamerPort,
      peerOptions: { iceServers: [] },
      maxSubscribers: 1,
      streamerWsOptions: {
        host,
        verifyClient: ({ origin }) =>
          !origin ||
          origin === "http://127.0.0.1" ||
          origin === "http://localhost",
      },
      playerWsOptions: {
        host,
        verifyClient: ({ req, origin }) =>
          !!slot.lease &&
          origin === "http://127.0.0.1:" + gamePort &&
          req.url.split("?")[0] === "/" + slot.lease,
      },
    });
    slot.signals = signals;
  }
  const views = new WebSocketServer({
    host,
    port: 8790,
    maxPayload: 256,
    verifyClient: ({ origin }) =>
      !origin || origin === "http://127.0.0.1" || origin === "http://localhost",
  });
  views.on("connection", (socket, req) => {
    const slot = slots.find((s, i) => req.url === "/view/" + i);
    if (!slot || slot.view) return socket.close();
    slot.view = socket;
    socket.on("close", () => {
      slot.view = null;
      slot.player?.ws.send(JSON.stringify({ streamLost: true }));
      release(slot.player);
    });
  });
  function release(p) {
    if (!p?.slot) return;
    const s = p.slot;
    if (s.view?.readyState === 1) s.view.send(JSON.stringify({ idle: true }));
    delete s.lease;
    delete s.player;
    delete p.slot;
  }
  function attach(p) {
    if (p.slot) return;
    let slot = slots.find((s) => !s.player && s.view?.readyState === 1);
    if (!slot) return p.ws.send(JSON.stringify({ streamLost: true }));
    slot.lease = randomUUID();
    slot.player = p;
    p.slot = slot;
    p.ws.send(
      JSON.stringify({
        signal: "ws://127.0.0.1:" + slot.playerPort + "/" + slot.lease,
      }),
    );
  }
  return { attach, release };
}
