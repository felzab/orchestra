// A made-up work with git whose agents built, read and mended something, for the tests of what a landing and an end ask of
// a reading. Each step is written as orchestra writes it: the order, the agent's record, its report and the judgement.
import type { EngineInterface } from 'claude-code'
import { expect } from 'claude-code/testing'
import type { Helper, LedgerEntry, LogLine, Plan, PlannedItem, Session, SessionStage, Work } from '../mod/core/records.ts'
import { timeAt } from '../mod/core/time.ts'
import type { Answer, JsonObject } from '../mod/core/types.ts'
import { makeScope } from '../mod/events/session.ts'
import { readOpen } from '../mod/io/ledger.ts'
import { answerCall } from '../mod/ops/do.ts'
import { makeRegistry } from '../mod/ops/registry.ts'
import { briefTexts } from '../mod/text/brief.ts'
import { agentFiles, callOf, cutAt, data, inProject, makeCaller, me, recorded, run, worked } from './caller.ts'

export const shop = `${data}/shop`
const treeOf = (id: string): string => `/shop/.claude/worktrees/agent-${id}`

interface Given {
  readonly kind?: Work['kind']
  readonly session?: Partial<Session>
  readonly plan?: Partial<Plan>
  readonly answers?: readonly string[]
  readonly files?: Readonly<Record<string, string>>
}

export const planned = (id: string, title: string, more: Partial<PlannedItem> = {}): PlannedItem => ({
  ...{ id, title, paths: [`src/${id}.ts`], requirements: [], premises: [] },
  ...more,
})

/** The session `shop-1` at the level `normal` with the items S1 and S2, unless `session` or `plan` says otherwise. */
export async function reviewed({ kind = 'build', session, plan, answers = [], files: more = {} }: Given = {}) {
  const given = worked(me)
  const engine = inProject(
    makeCaller({ answers, now: Date.parse(recorded.createdAt), files: { ...given.files, '/shop/till.txt': 'one\n', ...more } }),
  )
  const { files, made } = engine
  const git = (at: string, ...args: readonly string[]): string => {
    const { exitCode, stdout } = made.run(at, args)
    expect([args, exitCode]).toEqual([args, 0])
    return stdout.trim()
  }
  const commit = (at: string, path: string, text = `${path}\n`): string => {
    files.set(`${at}/${path}`, text)
    git(at, 'add', '--', path)
    git(at, 'commit', '-m', `Change ${path}`)
    return git(at, 'rev-parse', 'HEAD')
  }
  files.set('/shop/.git/info/exclude', '.claude/\n')
  git('/shop', 'switch', '-c', 'shop-1')
  const began = git('/shop', 'rev-parse', 'HEAD')

  const write = (path: string, value: object): void => void files.set(`${shop}/${path}`, JSON.stringify(value))
  const append = (path: string, line: object): void => {
    files.set(`${shop}/${path}`, `${files.get(`${shop}/${path}`) ?? ''}${JSON.stringify(line)}\n`)
  }
  const work = (): Work => JSON.parse(files.get(`${shop}/work.json`) ?? '') as Work
  const change = (to: (session: Session) => Partial<Session>): void => {
    const old = work()
    write('work.json', { ...old, kind, sessions: old.sessions.map((one) => ({ ...one, ...to(one) })) })
  }
  change(() => ({ ...cutAt(began, { way: 'normal' }), ...session }))
  write('plan.json', { format: 1, sessions: [], items: [planned('S1', 'The till'), planned('S2', 'The drawer')], ...plan })

  const $ = {
    ...engine.$,
    agent: { list: () => Promise.resolve([]) },
    plugin: { name: 'orchestra', root: '/plugin' },
  } as unknown as EngineInterface
  const scope = await makeScope($, run)
  // The files are written at once, so the clock moves beside them.
  let minutes = 0
  const now = (): string => timeAt(Date.parse(recorded.createdAt) + minutes * 60_000)
  const pass = async (): Promise<void> => {
    minutes += 1
    await engine.$.clock.sleep(60_000)
  }
  const log = (kindOf: string, line: object): void => {
    append('log/0001.jsonl', { at: now(), kind: kindOf, session: 'shop-1', conversation: me, ...line })
  }
  const call = (operation: string, input: JsonObject = {}): Promise<Answer> =>
    answerCall($, makeRegistry($), callOf(operation, 'coordinator', input), run)

  const agents = new Map<string, string>()
  /** Writes the order of an agent and its record as its start and its end leave them. */
  const send = (name: string, facts: Partial<Helper>, header: readonly string[] = []): string => {
    const id = agents.get(name) ?? `a${String(agents.size + 1)}`
    agents.set(name, id)
    const { job = 'build', item = 'S1' } = facts
    const lines = [briefTexts.agent(name), briefTexts.job(job ?? ''), briefTexts.item(item ?? '', 'It'), ...header]
    files.set(`${shop}/briefs/${name}.md`, `${lines.join('\n')}\n\n`)
    const own = { state: 'reported' as const, dispatchedAt: now(), ...facts }
    for (const [path, text] of Object.entries(agentFiles(id, name, own))) files.set(path, text)
    return id
  }
  const report = (name: string, more: object, round = 1): void => {
    const lists = { done: [], requirements: [], findings: [], questions: [], notVerified: [], wrongInBrief: [], besides: [] }
    write(`reports/${name}.${String(round)}.json`, { name, round, at: now(), status: 'done', summary: 'Done.', ...lists, ...more })
    log('judged', { agent: name, round, verdict: 'accepted', reason: null })
  }

  return {
    ...engine,
    ...{ $, scope, git, commit, write, append, work, raise: change, log, call, pass, began },
    /** A writer builds or mends an item on a branch of its own, and its report is accepted. It gives the last commit. */
    build: async (
      name: string,
      { findings = [], text = name, ...facts }: Partial<Helper> & { readonly findings?: readonly string[]; readonly text?: string } = {},
    ): Promise<string> => {
      await pass()
      const id = send(name, facts, findings.length === 0 ? [] : [briefTexts.mends(findings.join(', '))])
      git('/shop', 'worktree', 'add', '-b', `worktree-agent-${id}`, treeOf(id))
      const last = commit(treeOf(id), `src/${facts.item ?? 'S1'}.ts`, `${text}\n`)
      await pass()
      report(name, {})
      return last
    },
    /** One more commit of a writer's. */
    further: (name: string, text: string, item = 'S1'): string =>
      commit(treeOf(agents.get(name) ?? ''), `src/${item}.ts`, `${text}\n`),
    treeOf: (name: string): string => treeOf(agents.get(name) ?? ''),
    /** `review` orders these readers, each of whom has an accepted report on the commit, but those of `silent`. */
    read: async (
      readers: readonly string[],
      commitRead: string,
      { silent = [], report: more = {}, job = 'review-code', ...stage }: Partial<SessionStage> & {
        readonly silent?: readonly string[]
        readonly report?: object
        readonly job?: string
      } = {},
    ): Promise<void> => {
      await pass()
      change(({ stages = [] }) => ({
        stages: [
          ...stages,
          { stage: 'slice', number: stages.length + 1, item: 'S1', commit: commitRead, base: began, tree: null, readers, ...stage },
        ],
      }))
      for (const name of readers) {
        send(name, { job, item: stage.item ?? 'S1', type: 'orchestra:reviewer', tree: null, branch: null })
        if (!silent.includes(name)) report(name, { commit: commitRead, ...more })
      }
    },
    /** `review` with `fix`: a reader answers in its next round for these findings, by the commit that mends them. */
    readAgain: async (name: string, commitRead: string, entries: readonly string[], state: 'open' | 'closed' = 'closed'): Promise<void> => {
      await pass()
      change(({ stages = [] }) => ({
        stages: stages.map((one) => (one.readers.includes(name) ? { ...one, fixes: (one.fixes ?? 0) + 1 } : one)),
      }))
      const path = `${shop}/agents/${name}.json`
      const old = JSON.parse(files.get(path) ?? '') as Helper
      const round = (old.rounds ?? 1) + 1
      files.set(path, JSON.stringify({ ...old, rounds: round }))
      log('messaged', { agent: name, round })
      await pass()
      report(name, { commit: commitRead, reread: entries.map((entry) => ({ entry, state, evidence: 'Seen.' })) }, round)
      // As `judge` does: what the reader calls closed is closed, and what it calls open is given to its item anew by hand.
      const line = state === 'closed' ? { event: 'close', how: 'fixed', evidence: commitRead } : { event: 'change', item: null }
      for (const id of entries) append('ledger/0001.jsonl', { id, at: now(), ...line })
    },
    /** An important finding of this reader, given to the item. */
    find: async (id: string, from: string, more: Partial<LedgerEntry> = {}): Promise<void> => {
      await pass()
      const own = { kind: 'finding', text: `The sum is off (${id})`, holder: 'coordinator', class: 'important', item: 'S1' }
      append('ledger/0001.jsonl', { id, at: now(), event: 'open', stage: 'slice', from: `${from} 1 F1`, ...own, ...more })
    },
    /** What the person says of an entry, by the number of their ruling where they gave one. */
    give: (id: string, fields: object): void => {
      append('ledger/0001.jsonl', { id, at: now(), event: 'change', ...fields })
    },
    /** A change of the coordinator's own, made on the session's branch and recorded by `land`. */
    change: async (path: string, item: string | null = 'S1', text = `${path}\n`): Promise<string> => {
      await pass()
      const own = commit('/shop', path, text)
      expect(await call('land', { commit: own, ...(item === null ? {} : { item }) })).toMatchObject({ exitCode: 0 })
      return own
    },
    entries: async (): Promise<readonly LedgerEntry[]> => (await readOpen($, scope)).items,
    lines: (): readonly LogLine[] =>
      (files.get(`${shop}/log/0001.jsonl`) ?? '')
        .split('\n')
        .filter((line) => line !== '')
        .map((line) => JSON.parse(line) as LogLine),
  }
}
export type Reviewed = Awaited<ReturnType<typeof reviewed>>
