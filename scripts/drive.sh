#!/usr/bin/env bash
# Proves one thing about this checkout's plugin on this computer, or with `all` every one of them, in real runs of Claude
# Code. None needs a sign-in or calls a model.
#
#   scripts/drive.sh <folder> <proof>
#     ends with 0 where the proof holds
#
# The proofs:
#   all         every other one, with `status` and the page of questions in a browser. A change has to pass it before its
#               merge, on each system: a further proof is one more line there
#   install     the plugin loads once it is installed from the marketplace's file, as a person does it. It takes the last
#               commit, and Node to find Claude Code
#   work        a work goes from the request to its end, with an agent that checks it in a copy of its own and is asked
#               again from a new process; what the session and the agent may not do does not happen, and orchestra's files
#               hold the rest. A local server stands in for the model and asks for the same calls each time
#
# <folder> must not exist yet, since an earlier run's files would change the result.
set -euo pipefail

case $#:${2:-} in
  2:all | 2:install | 2:work) ;;
  *)
    echo "usage: drive.sh <folder> all|install|work" >&2
    exit 64
    ;;
esac
here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
mkdir "$1"
folder=$(cd "$1" && pwd -P)
# Orchestra answers with a path as Windows writes it.
if command -v cygpath >/dev/null; then folder=$(cygpath -m "$folder"); fi
# What the runs keep of their conversations and their temporary files go with the folder, and nobody is signed in there.
export CLAUDE_CONFIG_DIR="$folder/config" CLAUDE_CODE_TMPDIR="$folder"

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

case $2 in
  all)
    # First, since without the mod a command of orchestra's would reach a model as a prompt.
    expect 0 bash "$here/candidate.sh" "$folder/loaded" loaded
    expect 0 bash "$here/candidate.sh" "$folder/loaded" /orchestra:status </dev/null
    for proof in install work; do
      echo "== $proof"
      expect 0 bash "$here/drive.sh" "$folder/$proof" "$proof"
    done
    echo '== the page of questions'
    expect 0 node "$here/page-test.ts"
    ;;
  install)
    mkdir "$folder/source" "$folder/work"
    # What Git holds of it: a person gets no installed packages and no file that Git ignores.
    git -C "$here/.." archive HEAD | tar -x -C "$folder/source"
    # As in candidate.sh: the folders of whoever starts this stay as they are, the prompt stays no path, and the run counts
    # as nobody's child.
    export XDG_DATA_HOME="$folder/data" XDG_CACHE_HOME="$folder/cache" MSYS2_ARG_CONV_EXCL='/orchestra:'
    unset CLAUDECODE CLAUDE_CODE_SESSION_ID CLAUDE_CODE_CHILD_SESSION CLAUDE_CODE_ENTRYPOINT CLAUDE_CODE_SIMPLE
    claude=$here/claude.ts
    if command -v cygpath >/dev/null; then claude=$(cygpath -m "$claude"); fi
    cd "$folder/work"
    expect 0 node "$claude" plugin marketplace add "$folder/source" </dev/null
    expect 0 node "$claude" plugin install orchestra@orchestra </dev/null
    # Only the mod ends a run with 2.
    expect 2 node "$claude" -p '/orchestra:stop now' </dev/null
    ;;
  work) expect 0 node "$here/work-test.ts" "$folder" ;;
esac
