#!/usr/bin/env bash
# Proves one thing about this checkout's plugin on this computer, in real runs of Claude Code that need no sign-in.
#
#   scripts/drive.sh <folder> <proof>
#     ends with 0 where the proof holds
#
# The proofs:
#   beside      `open` ends with 0 in a free folder, and with 1 beside the session another conversation has open there
#   workspace   a run further down in a checkout works in the checkout, and in a linked worktree in that worktree; two
#               checkouts whose names differ in case alone stay two, where the disk tells them apart
#   doctor      `doctor` passes its four steps and ends with 0. It names the spellings of a path that it tried: a link
#               among them on every system, and on macOS capitals and the accent as a sign of its own
#   blocked     where nothing can be written into orchestra's cache folder, or into its data folder alone, `doctor` names
#               that folder and ends with 1
#   render      a browser of this computer takes a picture of a page at the width of a phone and at that of a wide screen,
#               without which `render` does not end with 0. Of a page whose script never ends it takes none, and leaves
#               neither the browser's folder nor, where `pgrep` can tell, a process of it
#
# <folder> must not exist yet, since an earlier run's files would change the result. `scripts/candidate.sh <folder>
# loaded` goes first: where somebody is signed in, a model could answer in place of a mod that did not load.
set -euo pipefail

case $#:${2:-} in
  2:beside | 2:workspace | 2:doctor | 2:blocked | 2:render) ;;
  *)
    echo "usage: drive.sh <folder> beside|workspace|doctor|blocked|render" >&2
    exit 64
    ;;
esac
here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
mkdir "$1"
folder=$(cd "$1" && pwd -P)
# Orchestra answers with a path as Windows writes it.
if command -v cygpath >/dev/null; then folder=$(cygpath -m "$folder"); fi
# What the runs keep of their conversations goes with the folder, and nobody is signed in there.
export CLAUDE_CONFIG_DIR="$folder/config"

fail() {
  echo "drive.sh: $1" >&2
  exit 1
}

# expect <exit code> <command...>
expect() {
  local wanted=$1 code=0
  shift
  "$@" || code=$?
  [ "$code" -eq "$wanted" ] || fail "'$*' ended with $code and not with $wanted"
}

# run <folder> <prompt> [claude's arguments]: what it prints is kept in <folder>/said.txt too
run() {
  bash "$here/candidate.sh" "$@" </dev/null | tee "$1/said.txt"
}

# open <folder> <work>
open() {
  run "$1" "/orchestra:do open work=$2 kind=research request='[\"Look at it.\"]'"
}

doctor() {
  run "$folder" '/orchestra:do doctor'
}

# tried <spelling>, in the words of mod/text/status.ts
tried() {
  grep '^- passed: .*(tried: ' "$folder/said.txt" | grep -qF "$1" || fail "doctor did not try a path $1"
}

# A run starts in the folder `work` of the one it is given, so here it starts further down in the checkout.
works_in() {
  expect 0 open "$1" first
  local line
  line=$(grep '"workspace":' "$1/data/orchestra/first/work.json")
  [ "$line" = "  \"workspace\": \"$1\"," ] || fail "a run below $1 has the line $line"
}

case $2 in
  beside)
    expect 0 open "$folder" first
    expect 1 open "$folder" second
    # A fault and a question nobody answers end with 1 too.
    grep -qF 'The work in this folder was last worked on in' "$folder/said.txt" || fail "the second open was not refused for the other session"
    ;;
  workspace)
    git init -q -b main "$folder/main"
    git -C "$folder/main" worktree add -q --orphan -b linked "$folder/linked"
    works_in "$folder/main"
    works_in "$folder/linked"
    git init -q -b main "$folder/case"
    if [ -d "$folder/CASE" ]; then
      echo "This disk takes case and CASE for one folder."
    else
      git init -q -b main "$folder/CASE"
      works_in "$folder/case"
      works_in "$folder/CASE"
    fi
    ;;
  doctor)
    expect 0 doctor
    passed=$(grep -c '^- passed: ' "$folder/said.txt" || true)
    [ "$passed" -eq 4 ] || fail "doctor printed $passed passed steps and not 4"
    tried 'through a link'
    if [ "$(uname -s)" = Darwin ]; then
      tried 'in capitals'
      tried 'with the accent as a sign of its own'
    fi
    ;;
  blocked)
    # A file where orchestra's folder would stand stops an administrator too, whose Git Bash passes over access lists.
    for root in cache data; do
      rm -rf "$folder/cache" "$folder/data"
      mkdir "$folder/$root"
      : >"$folder/$root/orchestra"
      expect 1 doctor
      grep '^- failed: ' "$folder/said.txt" | grep -qF "$folder/$root/orchestra/doctor/" ||
        fail "no failed step of doctor names $folder/$root"
    done
    ;;
  render)
    echo '<!DOCTYPE html><title>Page</title><h1>A page</h1>' >"$folder/page.html"
    expect 0 open "$folder" first
    # Only the conversation whose session is open has a folder for pictures.
    expect 0 run "$folder" "/orchestra:do render view=\"$folder/page.html\" widths=[390,1280]" -c
    echo '<!DOCTYPE html><title>Page</title><script>for (;;);</script>' >"$folder/endless.html"
    expect 1 run "$folder" "/orchestra:do render view=\"$folder/endless.html\" widths=[390]" -c
    grep -qF 'had not finished after 20 seconds' "$folder/said.txt" || fail "render did not give up the page that never ends"
    left=$(find "$folder/cache" -name 'profile-*')
    [ -z "$left" ] || fail "render left $left"
    # Each process of the browser names its folder there. This script names the one above alone.
    if command -v pgrep >/dev/null && pgrep -f "$folder/cache"; then fail "render left these processes"; fi
    ;;
esac
