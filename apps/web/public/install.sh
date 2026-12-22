#!/bin/sh
# Installs or updates Isle on macOS and Linux:   curl -fsSL https://www.isleapp.site/install.sh | sh
# It takes the newest release from github.com/Proxyy587/isle-app. No sudo. Set ISLE_NO_COUNT=1 to stay out of the download count.
set -eu

say() { printf '  %s\n' "$*"; }
die() { printf 'Isle install failed: %s\n' "$*" >&2; exit 1; }
# the file in latest.json (the same list the app's updater reads) whose name ends with $1
asset() { grep -o '"url": *"[^"]*"' "$tmp/latest.json" | cut -d'"' -f4 | grep -- "$1\$" | head -n 1; }
fetch() { curl -fL --retry 3 --progress-bar -o "$2" "$1" || die "could not download $1"; }
count() { [ -n "${ISLE_NO_COUNT:-}" ] || curl -s -m 5 -o /dev/null -A "isle-installer/1 ($2)" "https://stats.isleapp.site/dl/$1" || true; }

# everything is inside main, so a half-downloaded script runs nothing
main() {
  command -v curl >/dev/null || die "curl is needed"
  tmp=$(mktemp -d)
  trap 'rm -rf "$tmp"' EXIT
  fetch "${ISLE_FEED:-https://github.com/Proxyy587/isle-app/releases/latest/download/latest.json}" "$tmp/latest.json"
  case "$(uname -s)" in
    Darwin) mac ;;
    Linux) linux ;;
    *) die "this script is for macOS and Linux. On Windows, run in PowerShell: irm https://www.isleapp.site/install.ps1 | iex" ;;
  esac
}

mac() {
  # asks the hardware, because a terminal running under Rosetta reports Intel
  if [ "$(sysctl -n hw.optional.arm64 2>/dev/null || true)" = 1 ]; then arch=aarch64 count_as=mac; else arch=x64 count_as=mac-intel; fi
  url=$(asset "_$arch.app.tar.gz") || true
  [ -n "$url" ] || die "the newest release has no Mac build yet. Try again in a few minutes."
  dir="${ISLE_DIR:-/Applications}"
  [ -w "$dir" ] || dir="$HOME/Applications"
  mkdir -p "$dir"
  say "Downloading Isle for your Mac..."
  fetch "$url" "$tmp/isle.tar.gz"
  tar -xzf "$tmp/isle.tar.gz" -C "$tmp"
  [ -d "$tmp/Isle.app" ] || die "the download did not contain Isle.app"
  # quit the copy being replaced, then swap; the old one comes back if the move fails
  pkill -f "$dir/Isle.app/Contents/MacOS/" 2>/dev/null || true
  if [ -d "$dir/Isle.app" ]; then mv "$dir/Isle.app" "$tmp/old.app"; fi
  mv "$tmp/Isle.app" "$dir/Isle.app" || { mv "$tmp/old.app" "$dir/Isle.app"; die "could not write to $dir"; }
  count "$count_as" Macintosh
  say "Installed in $dir. Hover the notch, or press Control Option Space."
  [ -n "${ISLE_NO_OPEN:-}" ] || open "$dir/Isle.app"
}

linux() {
  [ "$(uname -m)" = x86_64 ] || die "only 64-bit Intel and AMD computers are supported on Linux"
  url=$(asset "_amd64.AppImage") || true
  [ -n "$url" ] || die "the newest release has no Linux build yet. Try again in a few minutes."
  app="$HOME/.local/bin/Isle.AppImage"
  mkdir -p "$HOME/.local/bin" "$HOME/.local/share/applications"
  say "Downloading Isle..."
  fetch "$url" "$tmp/Isle.AppImage"
  chmod +x "$tmp/Isle.AppImage"
  mv "$tmp/Isle.AppImage" "$app"
  printf '[Desktop Entry]\nType=Application\nName=Isle\nExec="%s"\nTerminal=false\nCategories=Utility;\n' "$app" > "$HOME/.local/share/applications/isle.desktop"
  count linux Linux
  say "Installed. Find Isle in your app menu."
  if ! { ldconfig -p 2>/dev/null || /sbin/ldconfig -p 2>/dev/null; } | grep -q 'libfuse\.so\.2'; then
    say "Note: AppImages need FUSE 2. If Isle does not start: sudo apt install libfuse2   (Fedora: sudo dnf install fuse-libs)"
  fi
  if [ -z "${ISLE_NO_OPEN:-}" ] && [ -n "${DISPLAY:-}${WAYLAND_DISPLAY:-}" ]; then nohup "$app" >/dev/null 2>&1 & fi
}

main
