import { chromium } from "playwright-core";
import WebSocket from "ws";
import assert from "node:assert/strict";
import { once } from "node:events";
// Synthetic WebRTC camera for testing the complete link independently of the UE binary.
const b = await chromium.launch({
  channel: "chrome",
  headless: true,
  args: ["--enable-unsafe-swiftshader"],
});
const view = new WebSocket("ws://127.0.0.1:8790/view/0");
const source = new WebSocket("ws://127.0.0.1:8888");
try {
  const player = await b.newPage(),
    studio = await b.newPage();
  for (let page of [player, studio]) {
    page.on("pageerror", (e) => console.log("ERROR", e.message));
    page.on("console", (m) => {
      if (m.type() === "error" || m.type() === "warning")
        console.log(m.text().slice(0, 155));
    });
  }
  await studio.exposeFunction("sendSignal", (data) =>
    source.send(JSON.stringify(data)),
  );
  await studio.evaluate(() => {
    let pc, id, channel;
    window.processSignal = async (m) => {
      if (m.type === "playerConnected") {
        id = m.playerId;
        pc = new RTCPeerConnection({ iceServers: [] });
        channel = pc.createDataChannel("datachannel");
        const canvas = document.createElement("canvas");
        canvas.width = 640;
        canvas.height = 360;
        const ctx = canvas.getContext("2d");
        setInterval(() => {
          ctx.fillStyle = "teal";
          ctx.fillRect(0, 0, 640, 360);
          ctx.fillStyle = "white";
          ctx.fillText(Date.now(), 10, 10);
        }, 60);
        const stream = canvas.captureStream(15);
        pc.addTrack(stream.getVideoTracks()[0], stream);
        pc.onicecandidate = (e) => {
          if (e.candidate)
            window.sendSignal({
              type: "iceCandidate",
              playerId: id,
              candidate: e.candidate.toJSON(),
            });
        };
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        await window.sendSignal({
          type: "offer",
          playerId: id,
          sdp: offer.sdp,
        });
      }
      if (m.type === "answer")
        await pc.setRemoteDescription({ type: "answer", sdp: m.sdp });
      if (m.type === "iceCandidate") await pc.addIceCandidate(m.candidate);
    };
  });
  source.on("message", (raw) => {
    let m = JSON.parse(raw);
    console.log(m.type);
    studio
      .evaluate((x) => window.processSignal(x), m)
      .catch((e) => console.log(e.message));
  });
  source.send(JSON.stringify({ type: "endpointId", id: "Camera" }));
  await player.goto("http://127.0.0.1:4173");
  await player.waitForSelector("#enter:enabled");
  await player.click("#view");
  await player.waitForFunction(
    () => document.querySelector("#view").textContent === "Unreal connected",
    null,
    { timeout: 15000 },
  );
  const frame = once(view, "message");
  await player.click("#practice");
  const [raw] = await frame;
  const snapshot = JSON.parse(raw);
  assert.equal(snapshot.state.length, 6);
  assert(snapshot.state.some((p) => p.id === snapshot.id));
  await player.waitForFunction(
    () => document.querySelector("video")?.videoWidth === 640,
  );
  console.log("Video decoded and six authoritative transforms received.");
  view.close();
  await player.waitForFunction(
    () => document.querySelector("#view").textContent === "Browser 3D",
  );
  console.log("Renderer loss switched to browser rendering.");
} finally {
  view.close();
  source.close();
  await b.close();
}
