import {
  Config,
  PixelStreaming,
} from "@epicgames-ps/lib-pixelstreamingfrontend-ue5.7";
export function watch(url, ready, stop) {
  const host = document.createElement("div");
  host.style.cssText =
    "position:fixed;inset:0;display:none;pointer-events:none;z-index:0;background:#000";
  document.body.prepend(host);
  const config = new Config({
    useUrlParams: false,
    initialSettings: {
      ss: url,
      AutoConnect: false,
      AutoPlayVideo: true,
      StartVideoMuted: true,
      MouseInput: false,
      KeyboardInput: false,
      TouchInput: false,
      GamepadInput: false,
      WaitForStreamer: true,
    },
  });
  const ps = new PixelStreaming(config, { videoElementParent: host });
  let alive = true;
  const timer = setTimeout(() => {
    if (alive) stop();
  }, 20000);
  host.addEventListener(
    "playing",
    (e) => {
      if (!alive || e.target.tagName !== "VIDEO") return;
      clearTimeout(timer);
      e.target.style.cssText =
        "width:100%;height:100%;object-fit:contain;position:absolute;inset:0";
      ready(host);
    },
    true,
  );
  host.addEventListener(
    "ended",
    () => {
      if (alive) stop();
    },
    true,
  );
  ps.addEventListener("webRtcDisconnected", () => {
    if (alive) stop();
  });
  ps.connect();
  return () => {
    alive = false;
    clearTimeout(timer);
    ps.disconnect();
    host.remove();
  };
}
