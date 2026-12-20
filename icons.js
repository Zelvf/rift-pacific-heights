// All paths use the same 24-unit grid and inherit the control's colour.
const paths = {
  play: "M6 3l15 9-15 9z",
  target: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 1v6m0 10v6M1 12h6m10 0h6",
  volume: "M3 9h4l5-5v16l-5-5H3zM16 8q4 4 0 8m3-11q7 7 0 14",
  link: "M9 15l6-6m-4-2 3-3a4.3 4.3 0 0 1 6 6l-3 3m-4 4-3 3a4.3 4.3 0 0 1-6-6l3-3",
  copy: "M9 9h12v12H9zM15 5V3H3v12h2",
  back: "M21 12H3m7-7-7 7 7 7",
  close: "M5 5l14 14M5 19 19 5",
  check: "M3 12l6 6L21 5",
  exit: "M10 3H3v18h7m-1-9h13l-5-5m5 5-5 5",
  wallet: "M21 8H5a2 2 0 0 1 0-4l13-2v6M3 6v14h18V8m0 4h-6v4h6",
  add: "M15 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0M3 21q0-7 8-7h1m6 0v8m-4-4h8",
  send: "M2 10l20-8-8 20-3-9zM11 13 22 2",
  reload: "M21 10A9 9 0 1 0 20 16M21 4v6h-6",
  swap: "M3 7h18l-4-4M21 17H3l4 4",
  rank: "M3 21V11h6v10zm6 0V3h6v18zm6 0v-7h6v7z",
  flag: "M5 22V3q4-3 8 0t8 0v10q-4 3-8 0t-8 0",
  screen: "M2 4h20v13H2zM12 17v4m-5 0h10",
  ladder: "M6 2v20M18 2v20M6 5h12M6 12h12M6 19h12",
  sprint: "M3 6l6 6-6 6M13 6l6 6-6 6",
  fire: "M12 2c0 7-9 9-8 14 2 9 17 8 16-3l-3-5-2 4q1-6-3-10z",
  review: "M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0m-2 5 6 6",
  phantom: "M3 20C3 0 21 0 21 12q0 6-6 6l-2-1-4 3-2-2zM13 10v2m4-2v2",
  sun: "M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0M12 1v2m0 18v2M1 12h2m18 0h2M4 4l2 2m12 12 2 2M4 20l2-2M18 6l2-2",
};
const map = {
  view: "screen",
  settings: "volume",
  invite: "link",
  enter: "play",
  practice: "target",
  seeRankings: "rank",
  showMissions: "flag",
  hideMissions: "back",
  closeRankings: "back",
  testSound: "volume",
  done: "check",
  cancelEntry: "close",
  approveEntry: "wallet",
  phantom: "phantom",
  solflare: "sun",
  resumeWallet: "wallet",
  createAccount: "add",
  dismissAccount: "close",
  copyKey: "copy",
  acceptKey: "check",
  cancelKey: "close",
  copyAddress: "copy",
  refreshFunds: "reload",
  review: "review",
  confirmTransfer: "send",
  cancelTransfer: "close",
  switchAccount: "swap",
  closeWallet: "check",
  opt: "volume",
  quit: "exit",
  switch: "swap",
  reload: "reload",
  use: "ladder",
  run: "sprint",
  aim: "target",
  fire: "fire",
};
for (const el of document.querySelectorAll(
  "button, #settings,#invite,#view,#refreshFunds",
)) {
  const id = el.id || el.dataset.btn;
  if (!map[id]) continue;
  const label = document.createElement("span");
  label.className = "btnLabel";
  label.append(...el.childNodes);
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg"),
    path = document.createElementNS(ns, "path");
  for (const [key, value] of Object.entries({
    viewBox: "0 0 24 24",
    class: "buttonIcon",
    "aria-hidden": "true",
    fill: id === "enter" ? "currentColor" : "none",
    stroke: "currentColor",
    "stroke-width": 2,
    "stroke-linecap": "round",
    "stroke-linejoin": "round",
  }))
    svg.setAttribute(key, value);
  path.setAttribute("d", paths[map[id]]);
  svg.append(path);
  el.append(svg, label);
  if (
    el.dataset.btn ||
    ["opt", "quit", "settings", "invite", "refreshFunds"].includes(id)
  ) {
    el.classList.add("iconOnly");
    el.title =
      {
        switch: "Switch weapon",
        reload: "Reload",
        opt: "Audio controls",
        quit: "Leave match",
      }[id] || label.textContent.trim();
    el.setAttribute("aria-label", el.title);
  }
}
