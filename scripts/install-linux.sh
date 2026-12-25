#!/usr/bin/env bash
# Build Opensky from this folder and install it for the current user.
#   scripts/install-linux.sh            install what is checked out
#   scripts/install-linux.sh --update   get the fork’s main first
#   scripts/install-linux.sh --prepare  the same, but only build it
#   scripts/install-linux.sh --swap PID
#     install what was built once that Opensky has closed, and open it
#   scripts/install-linux.sh --better-voice
#     only add a bigger speech model (190 MB), slower but better at Turkish
set -euo pipefail
cd "$(dirname "$(readlink -f "$0")")/.."

target="${XDG_DATA_HOME:-$HOME/.local/share}"
place="$HOME/.local/opt/opensky"

if [ "${1:-}" = --better-voice ]; then
  folder="${XDG_CONFIG_HOME:-$HOME/.config}/Opensky/whisper"
  read -r file digest < <(node -p \
    'const { betterModel: m } = require("./app/whisper"); m.file + " " + m.digest')
  mkdir -p "$folder"
  curl --fail --location --output "$folder/$file.part" \
    "https://huggingface.co/ggerganov/whisper.cpp/resolve/5359861c739e955e79d9a303bcbc70fb988958b1/$file"
  echo "$digest  $folder/$file.part" | sha256sum --check --quiet
  mv "$folder/$file.part" "$folder/$file"
  echo "Opensky uses it from the next start. Delete $folder/$file to go back."
  exit 0
fi

# A failed copy or build leaves the installed one working.
swap() {
  rm -rf "$place.old"
  if [ -e "$place" ]; then mv "$place" "$place.old"; fi
  mv "$place.new" "$place"
  rm -rf "$place.old"
}

if [ "${1:-}" = --swap ]; then
  for _ in {1..150}; do
    [ -d "/proc/$2" ] || break
    sleep 0.2
  done
  [ ! -d "/proc/$2" ] || exit 1
  if [ -x "$place.new/opensky" ]; then swap; fi
  exec "$place/opensky"
fi

if [ "${1:-}" = --update ] || [ "${1:-}" = --prepare ]; then
  if [ -n "$(git status --porcelain)" ]; then
    echo "There are changes here that aren't committed. Nothing was updated." >&2
    exit 1
  fi
  git switch --quiet main
  git pull --ff-only origin main
  if grep -qsF "\"$(git rev-parse HEAD)\"" "$place/resources/source.json"; then
    echo "Opensky is up to date."
    exit 0
  fi
fi

node scripts/check-lockfile.js
npm ci --ignore-scripts
node scripts/whisper.js
npx --no-install electron-builder --linux dir --x64 --publish never

mkdir -p "$(dirname "$place")" "$HOME/.local/bin" "$target/applications"
rm -rf "$place.new"
cp -r dist/linux-unpacked "$place.new"
# Where the app looks for updates, and what it was built from.
node -e '
  const [file, commit, origin] = process.argv.slice(1);
  const repository = origin.replace(/\.git$/, "").match(/[^/:]+\/[^/]+$/)?.[0];
  require("node:fs").writeFileSync(
    file,
    JSON.stringify({ commit, repository, folder: process.cwd() }) + "\n",
  );
' "$place.new/resources/source.json" "$(git rev-parse HEAD)" "$(git remote get-url origin)"
if [ "${1:-}" = --prepare ]; then
  echo "Built. Restart Opensky to use it."
  exit 0
fi
swap

link="$HOME/.local/bin/opensky"
if [ -e "$link" ] && [ ! -L "$link" ]; then
  echo "$link is a file of yours, so it was left alone." >&2
else
  ln -sfn "$place/opensky" "$link"
fi
cat > "$target/applications/opensky.desktop" << EOF
[Desktop Entry]
Type=Application
Name=Opensky
Comment=Your computer, by voice
Comment[tr]=Bilgisayarın, sesinle
Exec="$place/opensky" %U
Icon=$place/resources/assets/icon.png
Terminal=false
Categories=Utility;
StartupWMClass=opensky
Actions=stop;

[Desktop Action stop]
Name=Stop
Name[tr]=Durdur
Exec="$place/opensky" --stop
EOF
echo "Installed Opensky $(node -p 'require("./package.json").version') in $place"
