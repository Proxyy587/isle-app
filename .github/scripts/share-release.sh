#!/usr/bin/env bash
# Copies a finished release, file for file, to the public downloads repository, where the website and every installed Isle look.
#   FROM_TOKEN=… TO_TOKEN=… share-release.sh v2.0.7
# Safe to run again: it fills in what is missing. Nothing is visible there until every file has arrived.
set -euo pipefail
TAG="$1"; FROM="${FROM:-Proxyy587/isle-source}"; TO="${TO:-wannabeOSS/isle}"
: "${TO_TOKEN:?The secret RELEASES_TOKEN is missing: a token that may write the contents of $TO}"
DIR="$(mktemp -d)"; trap 'rm -rf "$DIR"' EXIT
from() { GH_TOKEN="$FROM_TOKEN" gh "$@"; }
to() { GH_TOKEN="$TO_TOKEN" gh "$@"; }

from release download "$TAG" -R "$FROM" -D "$DIR"
from release view "$TAG" -R "$FROM" --json body --jq .body > "$DIR.md"; trap 'rm -rf "$DIR" "$DIR.md"' EXIT
# The list that installed copies read must name the public files. The signatures are of the files themselves, so they stay true.
jq --arg base "https://github.com/$TO/releases/download/$TAG/" '.platforms |= map_values(.url |= $base + (split("/") | last))' "$DIR/latest.json" > "$DIR/l" && mv "$DIR/l" "$DIR/latest.json"
jq -e '.platforms | has("darwin-aarch64") and has("darwin-x86_64") and has("windows-x86_64") and has("linux-x86_64")' "$DIR/latest.json" > /dev/null
jq -r '.platforms[].url | split("/") | last' "$DIR/latest.json" | sort -u | while read -r f; do [ -s "$DIR/$f" ] || { echo "latest.json names $f, which is not in the release"; exit 1; }; done

NOW="$(to release view -R "$TO" --json tagName --jq .tagName 2>/dev/null || echo v0.0.0)"
to release view "$TAG" -R "$TO" > /dev/null 2>&1 || to release create "$TAG" -R "$TO" --draft --title "Isle $TAG" --notes-file "$DIR.md"
to release upload "$TAG" -R "$TO" --clobber "$DIR"/*
# An older release that is copied again never takes "Latest" from a newer one.
LATEST=false; [ "$(printf '%s\n%s\n' "${NOW#v}" "${TAG#v}" | sort -V | tail -1)" = "${TAG#v}" ] && LATEST=true
to release edit "$TAG" -R "$TO" --draft=false --latest="$LATEST"
