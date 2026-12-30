#!/usr/bin/env bash
# Runs Claude Code once with this checkout's plugin loaded for that run only.
#
#   scripts/candidate.sh <folder> <prompt> [claude's arguments] </dev/null
#     ends with Claude Code's own exit code
#   scripts/candidate.sh <folder> loaded
#     ends with 0 where the mod loaded and with 1 where it did not, signed in or not
#
# The run starts in <folder>/work, and orchestra keeps its files under <folder>/data. Keep <folder> out of every checkout.
# There is no --bare here: a bare run loads no mod (docs/platform.md, D79).
set -euo pipefail

[ $# -ge 2 ] || { echo "usage: candidate.sh <folder> <prompt> [claude's arguments] | <folder> loaded" >&2; exit 64; }
root=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
mkdir -p "$1/work" "$1/data"
folder=$(cd "$1" && pwd)
shift

# The desktop app puts no claude on the path, and hands the path of its own to the shells it starts.
claude=$(command -v claude || printf '%s' "${CLAUDE_CODE_EXECPATH:-}")
[ -n "$claude" ] || { echo "candidate.sh: no claude on the path, and CLAUDE_CODE_EXECPATH is not set" >&2; exit 127; }

# A Windows program reads no /c/ path, and Git Bash would turn the prompt "/orchestra:away" into one. The session's own
# shell inherits the variable, so it names that prefix alone: MSYS_NO_PATHCONV would switch off every path there. A
# prompt that opens with another slash command needs its prefix here too.
if command -v cygpath >/dev/null; then
  root=$(cygpath -m "$root")
  folder=$(cygpath -m "$folder")
  export MSYS2_ARG_CONV_EXCL='/orchestra:'
fi

# With these the run would count as a child of the session that calls this script, or as a bare one.
unset CLAUDECODE CLAUDE_CODE_SESSION_ID CLAUDE_CODE_CHILD_SESSION CLAUDE_CODE_ENTRYPOINT CLAUDE_AGENT_SDK_VERSION
unset CLAUDE_CODE_ENABLE_ASK_USER_QUESTION_TOOL CLAUDE_CODE_SIMPLE
export DISABLE_AUTOUPDATER=1 XDG_DATA_HOME="$folder/data"
# On Linux Claude Code would lay its own logs of the run into the home folder otherwise.
export XDG_CACHE_HOME="$folder/cache"
# Without this Claude Code stops every agent still at work ten minutes after the last turn, and ends with 0.
export CLAUDE_CODE_PRINT_BG_WAIT_CEILING_MS=0

# Without this the run reads the instructions of whoever starts it, in their home folder and in each folder above.
above=$folder/work excluded=
while [ "$above" != "${above%/*}" ]; do
  above=${above%/*}
  for file in CLAUDE.md CLAUDE.local.md AGENTS.md .claude/CLAUDE.md '.claude/rules/**'; do
    excluded+=",\"$above/$file\""
  done
done
printf '{"claudeMdExcludes":[%s]}\n' "${excluded#,}" >"$folder/settings.json"
claude=("$claude" --plugin-dir "$root" --settings "$folder/settings.json")
cd "$folder/work"

[ "$1" = loaded ] || exec "${claude[@]}" -p "$@"

# Only the mod ends a run with 2. Without it the text reaches a model as a prompt, which ends with 0 or 1. What the run
# prints is kept back, since the answer to a wrong word reads like a failure.
code=0
said=$("${claude[@]}" -p '/orchestra:away now' --model haiku </dev/null 2>&1) || code=$?
if [ "$code" -eq 2 ]; then
  echo "orchestra's mod loaded"
  exit 0
fi
printf '%s\n' "$said" >&2
echo "candidate.sh: orchestra's mod did not load (exit code $code)" >&2
exit 1
