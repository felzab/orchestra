#!/usr/bin/env bash
# run.sh <throwaway folder> <claude arguments...>: one run of Claude Code with this probe loaded for that run only.
# The state file is <throwaway folder>/data/claude-probe/state.jsonl; the exit code is Claude Code's own.
# run.sh <throwaway folder> loaded: exits 0 with the mod loaded and 1 without it, in any sign-in state.
# PROBE_DIR names another copy of the probe, and PROBE_CLAUDE another program. PROBE_STANDIN=1 puts a local stand-in
# in the model's place, and PROBE_SDK=1 runs the prompt after -p through the Agent SDK (both in ../hosts).
set -euo pipefail

here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
probe=${PROBE_DIR:-$here}
hosts=$here/../hosts
mkdir -p "$1/work" "$1/data" "$1/cache"
base=$(cd "$1" && pwd)
shift

# In the desktop app `claude` is on no PATH; its Bash tool's shell holds the path of the app's own program.
claude=${PROBE_CLAUDE:-$(command -v claude || printf '%s' "${CLAUDE_CODE_EXECPATH:-}")}
[ -n "$claude" ] || { echo "run.sh: no claude on PATH, and CLAUDE_CODE_EXECPATH is unset" >&2; exit 127; }

# A Windows program reads no /c/ path.
if command -v cygpath >/dev/null; then
  probe=$(cygpath -m "$probe")
  base=$(cygpath -m "$base")
  hosts=$(cygpath -m "$hosts")
fi

cd "$base/work"
# What the calling session hands its children would make this run a child of it.
unset CLAUDECODE CLAUDE_CODE_SESSION_ID CLAUDE_CODE_CHILD_SESSION CLAUDE_CODE_ENTRYPOINT CLAUDE_AGENT_SDK_VERSION
unset CLAUDE_CODE_ENABLE_ASK_USER_QUESTION_TOOL CLAUDE_CODE_SIMPLE
# MSYS_NO_PATHCONV keeps Git Bash from rewriting "/probe" into a Windows path.
export MSYS_NO_PATHCONV=1 XDG_DATA_HOME="$base/data" XDG_CACHE_HOME="$base/cache"
export PROBE_HOSTS=$hosts
# Without the mod "/probe" is a plain prompt, which exits 0 once a model answers it. Only the mod can exit 42.
if [ "${1:-}" = loaded ]; then
  code=0
  set -- "$claude" --plugin-dir "$probe" -p '/probe exit 42' --model haiku
  [ -z "${PROBE_STANDIN:-}" ] || set -- node "$hosts/stand-in.mjs" "$@"
  "$@" </dev/null || code=$?
  [ "$code" -eq 42 ] && exit 0
  echo "run.sh: the probe's mod did not load (exit $code)" >&2
  exit 1
fi
set -- "$claude" --plugin-dir "$probe" "$@"
[ -z "${PROBE_SDK:-}" ] || set -- node "$hosts/sdk-host.mjs" "$@"
[ -z "${PROBE_STANDIN:-}" ] || set -- node "$hosts/stand-in.mjs" "$@"
exec "$@"
