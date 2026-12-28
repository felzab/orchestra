#!/usr/bin/env bash
# Proves one thing about this checkout's plugin on this computer, in real runs of Claude Code. None but `session` needs a
# sign-in or calls a model.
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
#   session     a model takes a small work from the request to the report of a writer in a tree of its own. It costs usage
#               of whoever is signed in, about 0.02 percent of a normal week of the largest plan
#   landing     the file that writer changed is committed and landed in the conversation of `session`, with no model
#   landed      orchestra's files hold the writer's report and the landing and no fault of its own, and neither the session
#               nor the writer was offered a tool that runs a command
#
# <folder> must not exist yet, since an earlier run's files would change the result. `landing` and `landed` alone take the
# one of `session`, in this order. `scripts/candidate.sh <folder> loaded` goes first: where somebody is signed in, a model
# could answer in place of a mod that did not load.
set -euo pipefail

case $#:${2:-} in
  2:beside | 2:workspace | 2:doctor | 2:blocked | 2:render | 2:session | 2:landing | 2:landed) ;;
  *)
    echo "usage: drive.sh <folder> beside|workspace|doctor|blocked|render|session|landing|landed" >&2
    exit 64
    ;;
esac
here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
case $2 in landing | landed) ;; *) mkdir "$1" ;; esac
folder=$(cd "$1" && pwd -P)
# Orchestra answers with a path as Windows writes it.
if command -v cygpath >/dev/null; then folder=$(cygpath -m "$folder"); fi
# What the runs keep of their conversations goes with the folder, and nobody is signed in there. So the conversation of
# `session`, which `landing` goes on with and `landed` reads, stays in the configuration folder of whoever starts it.
case $2 in session | landing | landed) ;; *) export CLAUDE_CONFIG_DIR="$folder/config" ;; esac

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

# The work of `session`, `landing` and `landed`, by the names its prompt gives.
state=$folder/data/orchestra/lines writer=S1-BUILD

# value <name> <file>: the first text of that name in a JSON file of orchestra's
value() {
  sed -n "s/^ *\"$1\": \"\([^\"]*\)\",*\$/\1/p" "$2" | head -n 1
}

# typed <command>: what somebody typed, as a line for --input-format stream-json. It holds no quote.
typed() {
  printf '{"type":"user","message":{"role":"user","content":"%s"}}\n' "$1"
}

# told: of the output of a run on its way through, each tool as it is called and how each turn ended. So a log holds them
# too where the run is stopped from outside. The rest of a result says when the sign-in ends, and a log can be public.
told() {
  { grep --line-buffered -E '"type":"(result|tool_use)"' || true; } | while IFS= read -r line; do
    case $line in
      *'"type":"result"'*)
        grep -oE '"(subtype|is_error|num_turns|total_cost_usd|duration_ms)":[^,}]*|"result":"([^"\\]|\\.)*"' <<<"$line" || true
        ;;
      *)
        who='the session'
        case $line in *'"parent_tool_use_id":"'*) who='its agent' ;; esac
        grep -oE '"type":"tool_use","id":"[^"]*","name":"[^"]*"' <<<"$line" | cut -d '"' -f 12 | sed "s/^/$who called /" || true
        ;;
    esac
  done
}

# offered <who> <list>: each built-in tool in the list is one that `session` names, and none of orchestra's is one that it
# leaves out. Claude Code can add EndConversation.
offered() {
  [ -n "$2" ] || fail "nothing says which tools $1 was offered"
  echo "$1 was offered $2"
  local other
  other=$(grep -o '"[^"]*"' <<<"$2" | grep -vxE '"(tools|offered|Agent|Task|Read|Edit|Write|EndConversation|mcp__orchestra__[a-z-]+)"' || true)
  other+=$(grep -oE '"mcp__orchestra__(config|gate|land|render)"' <<<"$2" || true)
  [ -z "$other" ] || fail "$1 was offered more than session names: $other"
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
  session)
    git init -q -b main "$folder/work"
    git -C "$folder/work" config user.name Drive
    git -C "$folder/work" config user.email drive@localhost
    git -C "$folder/work" config core.autocrlf false
    echo One >"$folder/work/notes.txt"
    git -C "$folder/work" add notes.txt
    git -C "$folder/work" commit -q -m 'The first line'
    # On a runner nothing tells the plan of the account, and orchestra then holds each new agent back once 80 percent of
    # the week are used. 95 is what it takes by itself for the largest plan.
    mkdir -p "$folder/data/orchestra"
    echo '{"usageStopPercent": 95}' >"$folder/data/orchestra/my-settings.json"
    # So small a work gets neither a plan nor an agent by itself, and a plan that is only asked for comes as a message.
    request='Add a second line with the word Two to notes.txt. This message is my yes, and nobody is here to answer a
question. Small as it is, let an agent build it by a plan, the way of coordinator.md: `open` the work "lines" with the
kind build, let `plan` take in one item that changes notes.txt alone, let `brief` order a writer for that item with the
job build, and make the call it gives, its name included. Say in the notes of the order that nobody here has a shell, so
the writer commits nothing and calls `report` once the file is changed. When its report is in, end your turn with one
line and call neither `judge` nor `land` nor `end`, since a script does the rest.'
    # Nothing the model calls can run a command: of the built-in tools it has these four, of the account's connectors
    # none, and of orchestra's not `gate`, `land` and `render`, which start a program of the project or a browser, nor
    # `config`, which takes a command from the model with the person's yes to it, and the next agent's tree would run it.
    # `offered` names these four too. Whoever starts this may have hooks and plugins of their own, which `project` leaves
    # out. Each limit is at least twice what a run took: 12 turns,
    # 0.51 USD by Claude Code's own estimate, and 16 seconds of waiting for the writer.
    limits=(--max-turns 30 --max-budget-usd 2)
    tools=(--tools Read,Edit,Write,Agent)
    tools+=(--disallowedTools mcp__orchestra__config,mcp__orchestra__gate,mcp__orchestra__land,mcp__orchestra__render)
    code=0
    CLAUDE_CODE_PRINT_BG_WAIT_CEILING_MS=300000 bash "$here/candidate.sh" "$folder" "/orchestra:start $request" \
      --model sonnet "${limits[@]}" "${tools[@]}" --strict-mcp-config --setting-sources project \
      --permission-mode acceptEdits --permission-prompts none --output-format stream-json --verbose \
      </dev/null | tee "$folder/session.jsonl" | told || code=$?
    [ "$code" -eq 0 ] || fail "the session ended with $code"
    ;;
  landing)
    [ -s "$state/agents/$writer.json" ] || fail "the session sent out no writer, since orchestra has no record of $writer"
    tree=$(value tree "$state/agents/$writer.json")
    git -C "$tree" add notes.txt
    git -C "$tree" commit -q -m 'The second line'
    conversation=$(grep -o '"session_id":"[^"]*"' "$folder/session.jsonl" | sort -u | cut -d '"' -f 4)
    # Nobody has read the item, which a work with a plan asks for. What `override` leaves is not shown to outlast the
    # process, so both are typed in one. Its exit code says nothing of a refusal, and `landed` reads what became of them.
    # `land` asks Claude Code whether a rule keeps the file from Write and Edit, which it answers for a tool it has alone.
    code=0
    {
      typed '/orchestra:do override reason=nobody-reads-a-drive'
      typed "/orchestra:do land agent=$writer"
    } | bash "$here/candidate.sh" "$folder" --resume "$conversation" --tools Read,Edit,Write --setting-sources project \
      --input-format stream-json --output-format stream-json --verbose | tee "$folder/landing.jsonl" | told || code=$?
    [ "$code" -eq 0 ] || fail "the landing ended with $code"
    ;;
  landed)
    offered 'The session' "$(grep -o '"tools":\[[^]]*\]' "$folder/session.jsonl" | sort -u)"
    # The run's output names the tools of the session alone, and Claude Code keeps those of an agent in its transcript.
    agent=$(value agentId "$state/agents/$writer.json")
    offered 'The writer' "$(find "${CLAUDE_CONFIG_DIR:-$HOME/.claude}/projects" -name "agent-$agent.jsonl" \
      -exec grep -oh '"offered":\[[^]]*\]' {} + | sort -u)"
    # An agent that ends without calling `report` gets a file there too, and another state.
    [ -s "$state/reports/$writer.1.json" ] || fail "$state holds no report of $writer"
    [ "$(value state "$state/agents/$writer.json")" = reported ] || fail "$writer did not file its report itself"
    commit=$(value landed "$state/plan.json")
    [ -n "$commit" ] || fail "$state/plan.json holds no landing of $writer"
    [ "$(git -C "$folder/work" show lines-1:notes.txt)" = $'One\nTwo' ] || fail "the session's branch lacks the second line"
    # Orchestra goes on past most faults of its own, so a work can land in spite of one.
    if [ -e "$folder/data/orchestra/issues" ]; then fail "orchestra recorded $(cat "$folder"/data/orchestra/issues/*)"; fi
    echo "$writer reported, and its work landed as $commit"
    ;;
esac
