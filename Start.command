#!/bin/zsh
cd "${0:A:h}"
export PATH="/usr/local/bin:/opt/homebrew/bin:$PATH"
if ! curl -fsS http://127.0.0.1:4173/health >/dev/null 2>&1; then
  [[ -d node_modules ]] || npm ci || exit 1
  npm run build || exit 1
  RIFT_VIEWS=1 node server.mjs &
  pid=$!
  for i in {1..30}; do
    curl -fsS http://127.0.0.1:4173/health >/dev/null 2>&1 && break
    sleep 1
  done
fi
open http://127.0.0.1:4173
[[ -z "$pid" ]] || wait "$pid"
