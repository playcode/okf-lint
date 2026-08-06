#!/usr/bin/env bash
# Prepare the okf-d Zed extension for "Install Dev Extension".
#
# Zed loads a tree-sitter grammar from a git repository at a pinned revision,
# so this script publishes the committed grammar/ directory into a small
# standalone repo under ~/.local/share and pins extension.toml to that commit.
# Re-run it after changing grammar.js.
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
GRAMMAR_REPO="${OKF_D_GRAMMAR_REPO:-$HOME/.local/share/tree-sitter-okf-d}"

command -v git >/dev/null || { echo "git is required"; exit 1; }

echo "==> regenerating parser"
( cd "$HERE/grammar" && npx --yes tree-sitter-cli generate >/dev/null 2>&1 )

echo "==> publishing grammar to $GRAMMAR_REPO"
mkdir -p "$GRAMMAR_REPO"
rsync -a --delete --exclude .git "$HERE/grammar/" "$GRAMMAR_REPO/"
cd "$GRAMMAR_REPO"
[ -d .git ] || git init -q
git add -A
git -c user.email=okf@playcode.io -c user.name=okf commit -q -m "okf-d grammar $(date -u +%Y-%m-%dT%H:%M:%SZ)" || true
REV="$(git rev-parse HEAD)"

echo "==> pinning extension.toml to $REV"
cd "$HERE"
python3 - "$GRAMMAR_REPO" "$REV" <<'PY'
import re, sys
repo, rev = sys.argv[1], sys.argv[2]
p = "extension.toml"
s = open(p).read()
s = re.sub(r'repository = "file://[^"]*"', f'repository = "file://{repo}"', s)
s = re.sub(r'rev = "[^"]*"', f'rev = "{rev}"', s)
open(p, "w").write(s)
PY

cat <<MSG

Ready. In Zed:
  1. open the command palette -> "zed: install dev extension"
  2. choose this directory:
       $HERE
  3. reopen a *.diagram.md - okf-d fences are now highlighted.

MSG
