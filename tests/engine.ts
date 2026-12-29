// A made-up `$` for a test that calls a function of mod/io/ itself. The `$` a test is handed acts as Claude Code and is no
// engine, so this one stands in for it: files in memory, a clock that moves only by `sleep`, the state, and a dialog whose
// answers are given beforehand. A test that needs a call more, or another answer, makes it by `standIn`.
import type { EngineInterface, SessionAppendArgs } from 'claude-code'

/**
 * The time of a test that calls the `$` it is handed, or that goes through many works. The first such call loads the whole
 * mod, and either can take longer on a busy computer, or on GitHub's Windows, than the 5 seconds a test has otherwise.
 */
export const loadLimit = 30_000

/** What the clock shows as a test begins, unless it says otherwise. */
export const now = Date.UTC(2026, 0, 2, 3, 4, 5)

/** Calls a test makes up, by their names in `$`. What they are given and answer stands open, their names do not. */
export type Calls = {
  readonly [Group in keyof EngineInterface]?: { readonly [Name in keyof EngineInterface[Group]]?: unknown }
}

/** The engine `$` with these calls in place of its own. No other place in the tests makes up a part of Claude Code. */
export function standIn($: Partial<EngineInterface>, calls: Calls): EngineInterface {
  const groups = Object.entries(calls).map(([group, own]) => [group, { ...$[group as keyof EngineInterface], ...own }])
  return { ...$, ...(Object.fromEntries(groups) as EngineInterface) }
}

export interface Given {
  readonly files?: Readonly<Record<string, string>>
  /** Each symbolic link by its path, with where it leads, or `null` where it leads nowhere. */
  readonly links?: Readonly<Record<string, string | null>>
  /** What the clock shows, by default `now`. */
  readonly now?: number
  /** The folder the session was started in, which stays where a shell's `cd` leads elsewhere. */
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
  /** Each symbolic link by its path, as `Given.links` names it. */
  readonly links: Map<string, string | null>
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
  /** The lines that were added to a conversation for the model, each with the agent whose it is. */
  readonly appended: { readonly text: string; readonly agentId?: string }[]
  /** The prompts that were sent. */
  readonly submitted: string[]
  /** The next `times` writes of a path and renames onto it fail with this code, as where another program holds the file. */
  readonly holdFile: (path: string, code: 'EPERM' | 'EBUSY' | 'EACCES', times: number) => void
}

export function makeEngine(given: Given = {}): Engine {
  const files = new Map(Object.entries(given.files ?? {}))
  const links = new Map(Object.entries(given.links ?? {}))
  /** The folders whose last entry was removed, which stand until they are removed too. */
  const emptied = new Set<string>()
  const changedAt = new Map<string, number>()
  const state = new Map<string, unknown>()
  const asked: string[] = []
  const steps: string[] = []
  const logged: { text: string; to: string }[] = []
  const appended: { text: string; agentId?: string }[] = []
  const submitted: string[] = []
  const held = new Map<string, { code: string; left: number }>()
  const answers = [...(given.answers ?? [])]
  const timers = new Set<{ at: number; run: () => void }>()
  let time = given.now ?? now

  // The words of the system, and then the code where Claude Code's own text has it, at the end.
  const refusal = (code: string, words: string): string => `${code}: ${words} failed: ${code}`
  const missing = (path: string): Error => new Error(refusal('ENOENT', `no such file or directory, '${path}'`))
  /** Where the path lands, every link in it followed, or `null` where one leads nowhere. */
  const follow = (path: string): string | null => {
    const link = [...links.keys()].find((one) => path === one || path.startsWith(`${one}/`))
    if (link === undefined) return path
    const lead = links.get(link) ?? null
    return lead === null ? null : follow(lead + path.slice(link.length))
  }
  const landed = (path: string): string => {
    const real = follow(path)
    if (real === null) throw missing(path)
    return real
  }
  const put = (path: string, text: string): void => {
    files.set(landed(path), text)
    changedAt.set(landed(path), time)
  }
  const take = (path: string): string => {
    const text = files.get(landed(path))
    if (text === undefined) throw missing(path)
    return text
  }
  const everything = (): readonly string[] => [...files.keys(), ...links.keys(), ...emptied]
  /** What the path of all in a folder begins with. `/` and a drive's root end with a separator already. */
  const inside = (folder: string): string => (folder.endsWith('/') ? folder : `${folder}/`)
  const isFolder = (path: string): boolean =>
    emptied.has(path) || everything().some((entry) => entry.startsWith(inside(path)))
  const stat = (path: string) => {
    const isLink = links.has(path)
    const real = follow(path)
    if (real === null) {
      if (isLink) return { kind: 'other', size: 0, mtimeMs: 0, isLink }
      throw missing(path)
    }
    if (isFolder(real)) return { kind: 'dir', size: 0, mtimeMs: 0, isLink, realPath: real }
    return { kind: 'file', size: take(real).length, mtimeMs: changedAt.get(real) ?? 0, isLink, realPath: real }
  }
  const list = (path: string) => {
    const folder = landed(path)
    if (!isFolder(folder)) throw missing(path)
    const below = everything().filter((entry) => entry.startsWith(inside(folder)))
    const names = new Set(below.map((entry) => entry.slice(inside(folder).length).split('/')[0] ?? ''))
    // A link is listed as what it is, and not as what it leads to.
    return [...names].map((name) =>
      links.has(`${inside(folder)}${name}`)
        ? { name, kind: 'other', size: 0, mtimeMs: 0, isLink: true }
        : { name, ...stat(`${inside(folder)}${name}`) },
    )
  }
  /** Removes one name, as Claude Code does: a file, a link itself, or a folder that holds nothing. */
  const remove = (path: string): void => {
    const above = path.slice(0, path.lastIndexOf('/'))
    const at = links.has(path) ? path : `${landed(above)}${path.slice(above.length)}`
    if (!links.has(path) && !files.has(at)) {
      if (!isFolder(at)) throw missing(path)
      if (!emptied.has(at) || list(at).length > 0) {
        throw new Error(refusal('ENOTEMPTY', `directory not empty, rmdir '${path}'`))
      }
    }
    steps.push(`remove ${path}`)
    if (!links.delete(path) && !files.delete(at)) emptied.delete(at)
    const folder = at.slice(0, at.lastIndexOf('/'))
    if (folder !== '' && !isFolder(folder)) emptied.add(folder)
  }
  const meetHold = (path: string, call: string): void => {
    const hold = held.get(path)
    if (hold === undefined || hold.left <= 0) return
    hold.left -= 1
    throw new Error(refusal(hold.code, `operation not permitted, ${call}`))
  }
  const rename = (from: string, to: string): void => {
    meetHold(to, `rename '${from}' -> '${to}'`)
    const text = take(from)
    steps.push(`rename ${from} ${to}`)
    files.delete(landed(from))
    put(to, text)
  }

  // What throws in `work` rejects, as a call of Claude Code's does.
  const answer = <T>(work: () => T): Promise<T> => Promise.resolve().then(work)
  const $ = standIn({}, {
    fs: {
      /** As bytes too, where each sign of a file stands for one. */
      read: (path: string, options: { readonly as?: 'bytes'; readonly offset?: number; readonly length?: number } = {}) =>
        answer(() => {
          const { as, offset = 0, length = Infinity } = options
          return as === 'bytes' ? { base64: btoa(take(path).slice(offset, offset + length)) } : take(path)
        }),
      write: (path: string, text: string) =>
        answer(() => {
          meetHold(path, `open '${path}'`)
          steps.push(`write ${path}`)
          put(path, text)
        }),
      rename: (from: string, to: string) =>
        answer(() => {
          rename(from, to)
        }),
      remove: (path: string) =>
        answer(() => {
          remove(path)
        }),
      exists: (path: string) =>
        answer(() => {
          const real = follow(path)
          return real !== null && (files.has(real) || isFolder(real))
        }),
      stat: (path: string) => answer(() => stat(path)),
      list: (folder: string) => answer(() => list(folder)),
    },
    clock: {
      now: () => answer(() => time),
      sleep: (milliseconds: number) =>
        answer(() => {
          time += milliseconds
          for (const timer of [...timers].filter(({ at }) => at <= time)) {
            timers.delete(timer)
            timer.run()
          }
        }),
      // It runs once a `sleep` has moved the clock so far.
      after: (milliseconds: number, run: () => void) => {
        const timer = { at: time + milliseconds, run }
        timers.add(timer)
        return { cancel: () => timers.delete(timer) }
      },
      // Once at most in each `sleep`, as after a computer slept, and its next time counts from there.
      every: (milliseconds: number, run: () => void) => {
        const timer = {
          at: time + milliseconds,
          run: () => {
            timer.at = time + milliseconds
            timers.add(timer)
            run()
          },
        }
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
    process: {
      // No program is there.
      run: ([program = '']: readonly string[]) =>
        answer(() => {
          throw new Error(`$.process.run(${program}) failed to start: ENOENT`)
        }),
    },
    plugin: { name: 'orchestra', root: '/plugin' },
    agent: {
      list: () => answer(() => []),
    },
    env: {
      get: (name: string) => answer(() => given.env?.[name]),
    },
    session: {
      info: () => answer(() => ({ transcriptPath: '', platform: given.platform ?? 'linux' })),
      version: () => answer(() => ({ version: '2.1.358' })),
      id: () => answer(() => given.conversation ?? 'this-conversation'),
      root: () => answer(() => given.root ?? '/shop'),
      // No figure of the week yet, as before the first reply.
      usage: () => answer(() => ({ startedAt: 0, context: { window: 1_000_000 }, rateLimits: [] })),
      // Drawn on nothing, as with nobody there.
      surfaces: () => answer(() => []),
      // Claude Code's own look for secrets, which finds none.
      redact: (text: string) => answer(() => text),
      append: ({ message, agentId }: SessionAppendArgs) =>
        answer(() => {
          const { content = [] } = message as { readonly content?: readonly { readonly text?: string }[] }
          const text = content.map((block) => block.text ?? '').join('')
          appended.push(agentId === undefined ? { text } : { text, agentId })
          return { message, uuid: `row-${String(appended.length)}` }
        }),
      // Nothing was said yet.
      messages: () => answer(() => []),
    },
    prompt: {
      submit: ({ text }: { readonly text: string }) =>
        answer(() => {
          submitted.push(text)
          return { text }
        }),
    },
    ui: {
      ask: (question: string) =>
        answer(() => {
          asked.push(question)
          // Claude Code refuses a longer one before it opens the dialog.
          if (question.length > 2000) throw new Error('InputValidationError: about 2,000 characters at most')
          const given = answers.shift()
          if (given === undefined) throw new Error('nobody can answer')
          return given
        }),
      invalidate: () => undefined,
      log: (text: string, options?: { to?: string }) => {
        logged.push({ text, to: options?.to ?? 'transcript' })
      },
    },
  })
  return {
    $,
    files,
    links,
    changedAt,
    state,
    asked,
    steps,
    logged,
    appended,
    submitted,
    holdFile: (path, code, times) => {
      held.set(path, { code, left: times })
    },
  }
}
