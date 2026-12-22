// A made-up `$` for a test that calls a function of mod/io/ itself. The `$` a test is handed acts as Claude Code and is no
// engine, so this one stands in for it: files in memory, a clock that moves only by `sleep`, the state, and a dialog whose
// answers are given beforehand. A test that needs one call more spreads `$` and adds it.
import type { EngineInterface } from 'claude-code'

export interface Given {
  readonly files?: Readonly<Record<string, string>>
  readonly now?: number
  readonly cwd?: string
  /** The folder the session was started in, which stays where a shell's `cd` moves `cwd`. */
  readonly root?: string
  readonly conversation?: string
  readonly platform?: 'macos' | 'windows' | 'wsl' | 'linux'
  /** The variables of the process. */
  readonly env?: Readonly<Record<string, string>>
  /** The answers of the dialog in their order. A question with none left is rejected, as where nobody can answer. */
  readonly answers?: readonly string[]
}

/** A value of the state, as `$.state` names it: a member of a family has an `id` beside its key. */
interface StateRef {
  readonly key: string
  readonly id?: string
}

/** Where `Engine.state` keeps a value: under its key, and a member of a family under `<key>#<id>`, as Claude Code keeps one apart. */
const keyOf = ({ key, id }: StateRef): string => (id === undefined ? key : `${key}#${id}`)

export interface Engine {
  readonly $: EngineInterface
  /** Each file by its path with forward slashes. */
  readonly files: Map<string, string>
  /** When a file was last changed, in milliseconds. One that was given stands at 0 until a test says otherwise. */
  readonly changedAt: Map<string, number>
  /** Each value of the state by its key, and a member of a family by `<key>#<id>`. */
  readonly state: Map<string, unknown>
  /** The questions that were asked. */
  readonly asked: string[]
  /** What was done to the files, each as `write <path>`, `rename <from> <to>` or `remove <path>`. */
  readonly steps: string[]
  /** The lines that were logged, each with where it went. */
  readonly logged: { readonly text: string; readonly to: string }[]
  /** The next `times` renames onto a path fail with this code, as where another program holds the file. */
  readonly holdFile: (path: string, code: 'EPERM' | 'EBUSY' | 'EACCES', times: number) => void
}

export function makeEngine(given: Given = {}): Engine {
  const files = new Map(Object.entries(given.files ?? {}))
  const changedAt = new Map<string, number>()
  const state = new Map<string, unknown>()
  const asked: string[] = []
  const steps: string[] = []
  const logged: { text: string; to: string }[] = []
  const held = new Map<string, { code: string; left: number }>()
  const answers = [...(given.answers ?? [])]
  const timers = new Set<{ at: number; run: () => void }>()
  let now = given.now ?? Date.UTC(2026, 0, 2, 3, 4, 5)

  // The words of the system, and then the code where Claude Code's own text has it, at the end.
  const refusal = (code: string, words: string): string => `${code}: ${words} failed: ${code}`
  const put = (path: string, text: string): void => {
    files.set(path, text)
    changedAt.set(path, now)
  }
  const take = (path: string): string => {
    const text = files.get(path)
    if (text === undefined) throw new Error(refusal('ENOENT', `no such file or directory, '${path}'`))
    return text
  }
  const isFolder = (path: string): boolean => [...files.keys()].some((file) => file.startsWith(`${path}/`))
  const stat = (path: string) => {
    if (isFolder(path)) return { kind: 'dir', size: 0, mtimeMs: 0, isLink: false, realPath: path }
    return { kind: 'file', size: take(path).length, mtimeMs: changedAt.get(path) ?? 0, isLink: false, realPath: path }
  }
  const list = (folder: string) => {
    if (!isFolder(folder)) throw new Error(refusal('ENOENT', `no such file or directory, '${folder}'`))
    const below = [...files.keys()].filter((file) => file.startsWith(`${folder}/`))
    const names = new Set(below.map((file) => file.slice(folder.length + 1).split('/')[0] ?? ''))
    return [...names].map((name) => ({ name, ...stat(`${folder}/${name}`) }))
  }
  const rename = (from: string, to: string): void => {
    const hold = held.get(to)
    if (hold && hold.left > 0) {
      hold.left -= 1
      throw new Error(refusal(hold.code, `operation not permitted, rename '${from}' -> '${to}'`))
    }
    const text = take(from)
    steps.push(`rename ${from} ${to}`)
    files.delete(from)
    put(to, text)
  }

  // What throws in `work` rejects, as a call of Claude Code's does.
  const answer = <T>(work: () => T): Promise<T> => Promise.resolve().then(work)
  const engine = {
    fs: {
      read: (path: string) => answer(() => take(path)),
      write: (path: string, text: string) =>
        answer(() => {
          steps.push(`write ${path}`)
          put(path, text)
        }),
      rename: (from: string, to: string) =>
        answer(() => {
          rename(from, to)
        }),
      remove: (path: string) =>
        answer(() => {
          take(path)
          steps.push(`remove ${path}`)
          files.delete(path)
        }),
      exists: (path: string) => answer(() => files.has(path) || isFolder(path)),
      stat: (path: string) => answer(() => stat(path)),
      list: (folder: string) => answer(() => list(folder)),
    },
    clock: {
      now: () => answer(() => now),
      sleep: (milliseconds: number) =>
        answer(() => {
          now += milliseconds
          for (const timer of [...timers].filter(({ at }) => at <= now)) {
            timers.delete(timer)
            timer.run()
          }
        }),
      // It runs once a `sleep` has moved the clock so far.
      after: (milliseconds: number, run: () => void) => {
        const timer = { at: now + milliseconds, run }
        timers.add(timer)
        return { cancel: () => timers.delete(timer) }
      },
    },
    state: {
      get: (ref: StateRef) => answer(() => ({ value: state.get(keyOf(ref)), version: 0 })),
      set: (ref: StateRef, value: unknown) =>
        answer(() => {
          state.set(keyOf(ref), value)
          return { isSet: true, version: 1 }
        }),
    },
    // No checkout, as git is missing here.
    vcs: {
      detect: () => answer(() => null),
    },
    env: {
      get: (name: string) => answer(() => given.env?.[name]),
    },
    session: {
      info: () => answer(() => ({ transcriptPath: '', platform: given.platform ?? 'linux' })),
      id: () => answer(() => given.conversation ?? 'this-conversation'),
      cwd: () => answer(() => given.cwd ?? '/shop'),
      root: () => answer(() => given.root ?? '/shop'),
      // Claude Code's own look for secrets, which finds none.
      redact: (text: string) => answer(() => text),
    },
    ui: {
      ask: (question: string) =>
        answer(() => {
          asked.push(question)
          const given = answers.shift()
          if (given === undefined) throw new Error('nobody can answer')
          return given
        }),
      invalidate: () => undefined,
      log: (text: string, options?: { to?: string }) => {
        logged.push({ text, to: options?.to ?? 'transcript' })
      },
    },
  }
  return {
    $: engine as unknown as EngineInterface,
    files,
    changedAt,
    state,
    asked,
    steps,
    logged,
    holdFile: (path, code, times) => {
      held.set(path, { code, left: times })
    },
  }
}
