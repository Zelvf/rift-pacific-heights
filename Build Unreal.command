#!/bin/zsh
set -eu
cd "${0:A:h}"
export PATH="/usr/local/bin:/opt/homebrew/bin:$PATH"
UE_ROOT="${UE_ROOT:-/Users/Shared/Epic Games/UE_5.7}"
engine="$UE_ROOT/Engine"
project="$PWD/Unreal/RiftUE.uproject"
editor="$engine/Binaries/Mac/UnrealEditor.app/Contents/MacOS/UnrealEditor"
if [[ ! -x "$editor" ]]; then
  echo "Unreal Engine 5.7 is missing at $UE_ROOT. Sign in to Epic Games Launcher and install UE 5.7, or set UE_ROOT to its directory."
  exit 2
fi
xcrun metal -v
[[ -d node_modules ]] || npm ci
npm run build
npm run bake
"$engine/Build/BatchFiles/Mac/Build.sh" RiftUEEditor Mac Development -Project="$project" -WaitMutex -MaxParallelActions=2
mkdir -p Unreal/Saved
rm -f Unreal/Saved/surfaces.ready
"$editor" "$project" -run=pythonscript -script="$PWD/Unreal/Tools/materials.py" -unattended -nosplash -nullrhi -stdout
[[ -e Unreal/Saved/surfaces.ready ]] || { echo "Material generation did not finish. Check Unreal/Saved/Logs."; exit 3; }
if ! curl -fsS http://127.0.0.1:4173/health >/dev/null 2>&1; then
  RIFT_VIEWS=1 PORT=4173 node server.mjs &
  backend=$!
  trap 'kill "$backend" 2>/dev/null || true' EXIT
  for i in {1..30}; do
    curl -fsS http://127.0.0.1:4173/health >/dev/null 2>&1 && break
    sleep 1
  done
fi
curl -fsS http://127.0.0.1:4173/health >/dev/null
echo "When the Unreal window loads, click Browser 3D in the lobby to connect, then select Practice."
open http://127.0.0.1:4173
"$editor" "$project" -game -windowed -ResX=1280 -ResY=720 -ForceRes -AudioMixer -PixelStreamingURL=ws://127.0.0.1:8888 -RiftView=0 -log
