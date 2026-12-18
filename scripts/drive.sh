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
#   doctor      `doctor` passes its six steps, which try the other spellings of a path, and ends with 0
#   read-only   where nothing can be written into the cache folder, `doctor` names it and ends with 1
#
# <folder> must not exist yet, since an earlier run's files would change the result. `scripts/candidate.sh <folder>
# loaded` goes first: where somebody is signed in, a model could answer in place of a mod that did not load.
set -euo pipefail

[ $# -eq 2 ] || { echo "usage: drive.sh <folder> beside|workspace|doctor|read-only" >&2; exit 64; }
here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
mkdir "$1"
folder=$(cd "$1" && pwd -P)
# Orchestra answers with a path as Windows writes it.
if command -v cygpath >/dev/null; then folder=$(cygpath -m "$folder"); fi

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

# open <folder> <work>
open() {
  bash "$here/candidate.sh" "$1" "/orchestra:do open work=$2 kind=research request='[\"Look at it.\"]'" </dev/null
}

doctor() {
  bash "$here/candidate.sh" "$folder" '/orchestra:do doctor' </dev/null | tee "$folder/said.txt"
}

# A run starts in the folder `work` of the one it is given, so here it starts further down in the checkout.
works_in() {
  expect 0 open "$1" first
  local line
  line=$(grep '"workspace":' "$1/data/orchestra/first/work.json")
  [ "$line" = "  \"workspace\": \"$1\"," ] || fail "a run below $1 has the line $line"
}

# The attribute "read-only" does not hold for a folder on Windows, and an entry that denies counts for an administrator
# too. Everyone is S-1-1-0 in each language of Windows.
lock() {
  if command -v cygpath >/dev/null; then
    MSYS_NO_PATHCONV=1 icacls "$(cygpath -w "$1")" /deny '*S-1-1-0:(OI)(CI)(WD,AD)'
  else
    chmod a-w "$1"
  fi
}

unlock() {
  if command -v cygpath >/dev/null; then
    MSYS_NO_PATHCONV=1 icacls "$(cygpath -w "$1")" /remove:d '*S-1-1-0'
  else
    chmod u+w "$1"
  fi
}

case $2 in
  beside)
    expect 0 open "$folder" first
    expect 1 open "$folder" second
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
    [ "$passed" -eq 6 ] || fail "doctor printed $passed passed steps and not 6"
    ;;
  read-only)
    mkdir "$folder/cache"
    trap 'unlock "$folder/cache"' EXIT
    lock "$folder/cache"
    expect 1 doctor
    grep '^- failed: ' "$folder/said.txt" | grep -qF "$folder/cache/orchestra/doctor/" ||
      fail "no failed step of doctor names $folder/cache"
    ;;
  *)
    fail "there is no proof '$2'"
    ;;
esac
