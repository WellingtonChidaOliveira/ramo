#!/bin/sh
# Builds Ramo.app (Swift window + the Node server from this repo) and, with --install,
# copies it to ~/Applications and links the `ramo` command into ~/.local/bin.
set -eu

ROOT=$(cd "$(dirname "$0")/.." && pwd)
APP="$ROOT/build/Ramo.app"
CONTENTS="$APP/Contents"
RESOURCES="$CONTENTS/Resources"
INSTALL=false
[ "${1:-}" = "--install" ] && INSTALL=true

cd "$ROOT"
[ -d node_modules ] || npm install
npm run build

rm -rf "$APP"
mkdir -p "$CONTENTS/MacOS" "$RESOURCES/app"

echo "› compilando o app nativo"
swiftc -O -target "$(uname -m)-apple-macos13.0" \
  -framework AppKit -framework WebKit \
  -o "$CONTENTS/MacOS/Ramo" macos/RamoApp.swift

VERSION=$(node -p 'require("./package.json").version')
cp macos/Info.plist "$CONTENTS/Info.plist"
plutil -replace CFBundleShortVersionString -string "$VERSION" "$CONTENTS/Info.plist"
plutil -replace CFBundleVersion -string "$VERSION" "$CONTENTS/Info.plist"

echo "› gerando o ícone"
ICONSET="$ROOT/build/AppIcon.iconset"
rm -rf "$ICONSET"
swift macos/make-icon.swift public/ramo.svg "$ICONSET"
iconutil -c icns "$ICONSET" -o "$RESOURCES/AppIcon.icns"
rm -rf "$ICONSET"

echo "› copiando servidor e interface"
rsync -a --exclude '*.test.ts' --exclude 'test-support/' server shared "$RESOURCES/app/"
cp -R dist "$RESOURCES/app/dist"
cp package.json macos/host.mjs "$RESOURCES/app/"

codesign --force --sign - "$APP" >/dev/null
echo "✓ $APP"

if [ "$INSTALL" = true ]; then
  mkdir -p "$HOME/Applications" "$HOME/.local/bin"
  if pgrep -xq Ramo; then
    echo "! o Ramo está aberto: feche e abra de novo para usar a versão nova"
  fi
  rm -rf "$HOME/Applications/Ramo.app"
  ditto "$APP" "$HOME/Applications/Ramo.app"
  ln -sf "$ROOT/macos/ramo" "$HOME/.local/bin/ramo"
  echo "✓ instalado em ~/Applications/Ramo.app"
  echo "✓ comando: ramo [pasta]  (link em ~/.local/bin/ramo)"
fi
