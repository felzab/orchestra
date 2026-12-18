# probe

A throwaway plugin whose mod writes what each event hands it to a state file. Never install it: `run.sh` loads it for
one run. Read a verdict from the exit code or the state file, never from what the model says.

## Run it

From Git Bash on Windows. `run.sh` starts Claude Code in `<folder>/work`, so keep `<folder>` out of every checkout:

    bash probe/run.sh <folder> loaded            # 0: the mod loaded; 1: it did not
    bash probe/run.sh <folder> -p '/probe exit 2' </dev/null
    bash probe/run.sh <folder> -p 'one word' --model haiku </dev/null

The state file is `<folder>/data/claude-probe/state.jsonl`: one `{ t, kind, saw }` a line, later runs added below.
In WSL, copy `probe/` and `hosts/` into its own file system, write the same lines into a script file, and run it by
`MSYS_NO_PATHCONV=1 wsl.exe -d Ubuntu -- bash -lc 'bash <script>'`: a `$` typed into that line expands too early.

- A bare `/probe` is no load check: without the mod the model answers it as a prompt, and the run exits 0.
- Add neither `--bare` nor `CLAUDE_CODE_SIMPLE=1`: no mod loads then.
- The PowerShell tool holds no `CLAUDE_CODE_EXECPATH`: run from the Bash tool, or set `PROBE_CLAUDE` to the program.
- Each `<folder>/work` gets a folder under `~/.claude/projects/`: delete yours when you are done.

## Without a model, and with a dialog answered

`PROBE_STANDIN=1` puts a local server in the model's place: it calls the ask tool once, then says "done" (`block()` in
`hosts/stand-in.mjs`), and proves nothing about a real model. Both lines answer a dialog (the ask tool's, or with
`/probe ask` the mod's own) with `HOST_ANSWER`, "Blue" if unset. All of this needs `node`, which WSL does not have:

    bash probe/run.sh <folder> -p '/probe ask' --mcp-config <hosts>/mcp.json --permission-prompt-tool mcp__host__approve
    PROBE_SDK=1 bash probe/run.sh <folder> -p '/probe ask'

## Add a handler

Copy this folder and `hosts/` side by side into your own scratch folder. In `mod/index.ts`, inside `register`:

    on('agent.spawn', async ($, e, next) => {
      const result = await next(e)
      await record($, 'agent.spawn', { e, result })
      return result
    })
