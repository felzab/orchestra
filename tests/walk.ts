// Plays a session by steps drawn at random, asks what still keeps it from ending, and does exactly what each answer names
// until nothing does. So the states of a review are found by the program and not by a reader.
//
// Three things hold in every walk. What is called ready to begin, `brief` gives an order for at that moment. It ends: no call that an answer names is refused, and no answer comes a second time with
// nothing changed. No part is built while the person is asked about a requirement of it. And each line that stands in the result was seen by somebody who did not write it, or stands in the
// handback as unread. The walk knows both from its own steps: each change is one line of its own in a file, and a reader has
// seen the lines that its order or its message put before it.
import type { EngineInterface } from 'claude-code'
import { readFacts } from '../mod/core/order.ts'
import { findSteps, findWaiting, nameDue } from '../mod/core/due.ts'
import { findOpenSession } from '../mod/core/holder.ts'
import type { Helper, LedgerEntry, Plan, PlannedItem, SessionStage, Work } from '../mod/core/records.ts'
import { lastRepair } from '../mod/core/covered.ts'
import { type FixReading, fixReadingOf } from '../mod/core/review-message.ts'
import type { Answer, EndFacts, JsonObject, RefusalFacts } from '../mod/core/types.ts'
import { readDue } from '../mod/events/due.ts'
import { findLiveSession } from '../mod/io/holder.ts'
import { fixRefusal, roundsHold } from '../mod/ops/fix-rounds.ts'
import { lookAhead } from '../mod/ops/landing-reading.ts'
import { describeUnread, findTogether, reviewParts } from '../mod/ops/end-review.ts'
import { stageParts } from '../mod/ops/end-stages.ts'
import { briefTexts } from '../mod/text/brief.ts'
import { coveredTexts } from '../mod/text/covered.ts'
import { planReadingTexts } from '../mod/text/plan-reading.ts'
import { reviewAnswers } from '../mod/text/review-orders.ts'
import { agentFiles, cutAt } from './caller.ts'
import { planned, reviewed, shop } from './reviewed.ts'

/** The headers of the checklists as the plugin ships them. */
const code = '["**", "!**/*.md"]'
const headers: Readonly<Record<string, readonly [string, string]>> = {
  logic: [code, 'code'],
  contract: [code, 'code'],
  data: ['always', 'code'],
  security: [code, 'code'],
  words: ['always', 'words'],
  conformance: ['always', 'intent'],
  essential: ['always', 'intent'],
  practice: ['always', 'intent'],
  tests: [code, 'proof'],
  operations: [code, 'proof'],
  accessibility: ['declared', 'proof, exercise'],
  sources: ['research', 'proof'],
  cost: ['declared', 'proof'],
  visual: ['face', 'exercise'],
}
const checklistFiles = (): Readonly<Record<string, string>> =>
  Object.fromEntries(
    Object.entries(headers).map(([name, [applies, perspective]]) => [
      `/plugin/checklists/${name}.md`,
      `---\napplies: ${applies}\nperspective: [${perspective}]\n---\n\n1. Is it so?\n`,
    ]),
  )

/** Numbers from 0 to 1 that a seed gives, the same in each run. */
function drawer(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let mixed = Math.imul(state ^ (state >>> 15), state | 1)
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61)
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296
  }
}

const kinds = {
  build: [
    ...['build', 'build', 'build', 'again', 'read', 'read', 'read', 'whole', 'whole', 'exercise', 'mend', 'mend', 'mend'],
    ...['land', 'land', 'land', 'pass', 'own', 'own', 'stray', 'byHand', 'level', 'letStand', 'undo', 'close', 'report'],
    ...['obey', 'obey', 'plan', 'wish', 'session'],
  ],
  review: ['cut', 'cut', 'cut', 'goesOn', 'rewrite', 'rewrite', 'whole', 'whole', 'exercise', 'other', 'otherGoes', 'update', 'mendReview', 'level', 'close', 'report', 'obey', 'obey'],
  question: ['answer', 'answer', 'write', 'write', 'whole', 'whole', 'mendAnswer', 'mendAnswer', 'level', 'close', 'report', 'obey', 'plan'],
} as const
type Kind = (typeof kinds)[keyof typeof kinds][number]

interface Step {
  readonly kind: Kind
  /** What the step draws its own choices from, so that it stays the same where others are left out. */
  readonly draw: number
}
interface Walk {
  readonly seed: number
  readonly work: keyof typeof kinds
  readonly way: 'quick' | 'simple' | 'thorough'
  readonly items: number
  /** Whether now and then a reader's report is sent back, and a finding is mended without being given to an item. */
  readonly isRough: boolean
  /** Whether the items of a plan have a file in common. */
  readonly isShared: boolean
  /** Whether half of what readers find is small. Its draws are its own, so each seed plays the same without. */
  readonly hasSmall: boolean
  /** Whether it builds at `thorough`, where somebody reads the requirements of its parts before the first step. */
  readonly hasReading: boolean
  /** Whether it builds at `thorough` and most readers find something small, so that one repair mends what several found. */
  readonly hasMany: boolean
  /** Whether it builds one part at `simple` and most readers find something small, so that short repairs go unread. */
  readonly isAlone: boolean
  /** Whether every agent's conversation is long and old, so that a new one reads each repair. Whoever tries the work out finds something in it too. */
  readonly isLong: boolean
  readonly steps: readonly Step[]
}

function drawWalk(seed: number, hasSmall: boolean, hasReading: boolean, hasMany: boolean, isAlone: boolean, isLong: boolean): Walk {
  const next = drawer(seed)
  const one = <T>(all: readonly T[]): T => all[Math.floor(next() * all.length)] as T
  const drawn = one(['build', 'build', 'build', 'review', 'question'] as const)
  const isBuild = hasReading || hasMany
  const work = isBuild || isAlone ? 'build' : drawn
  const steps = Array.from({ length: 2 + Math.floor(next() * 12) }, () => ({ kind: one<Kind>(kinds[work]), draw: Math.floor(next() * 2 ** 31) }))
  const walk = { seed, work, way: one(['quick', 'simple', 'simple', 'thorough'] as const), items: one([1, 2, 2, 3]), isRough: next() < 0.5, isShared: work === 'build' && next() < 0.5, hasSmall, hasReading, hasMany, isAlone, isLong, steps }
  if (isAlone) return { ...walk, way: 'simple', items: 1 }
  return isBuild ? { ...walk, way: 'thorough', items: Math.max(2, walk.items) } : walk
}

type Rule = 'refused' | 'circle' | 'endless' | 'unread' | 'broken'

/** What a walk fails by. */
class Fault extends Error {
  readonly rule: Rule
  constructor(rule: Rule, text: string) {
    super(text)
    this.rule = rule
  }
}

/** One line that somebody wrote into a file. */
interface Edit {
  readonly line: string
  readonly path: string
  readonly item: string | null
  /** The commit that brought it, `null` where the result is in none. */
  readonly commit: string | null
  /** Whether the handback of an earlier session named it as unread. */
  isNamed: boolean
  readonly seenBy: string[]
}

/** The branch of a writer that has not landed. */
interface Branch {
  readonly name: string
  readonly item: string
  readonly tree: string
  readonly edits: Edit[]
}

type Session = Awaited<ReturnType<typeof play>>

const most = { ends: 30, tries: 16 }

/** A session of `reviewed` with what a person, a coordinator and its agents do in it. */
async function play(walk: Walk, told: string[]) {
  const isReview = walk.work === 'review'
  const items = isReview ? [] : Array.from({ length: walk.items }, (_, at) => itemOf(at + 1, walk))
  const made = await reviewed({
    kind: walk.work,
    session: { way: walk.way },
    plan: { items, requirements: items.map(({ id }) => requirementOf(id)) },
    // The person is asked early in a rough one, since few items are mended twice.
    files: { ...checklistFiles(), ...(walk.isRough ? { '/shop/.claude/orchestra/config.json': '{"reviewFixRounds":1}' } : {}) },
  })
  const { files, git, scope } = made
  const running: { id: string; status: string; type: string }[] = []
  /** The files that a landing which was taken back had changed. */
  const undone = new Set<string>()
  const copy = (from: string, to: string): Promise<void> => Promise.resolve(void files.set(to, files.get(from) ?? ''))
  let next = drawer(walk.seed)
  // Asked whether another round of fixes begins, the person takes either answer.
  const { ask: goOn } = made.$.ui
  const askPerson: typeof goOn = (question, options) =>
    question.includes(coveredTexts.still) ? Promise.resolve(chance(0.5) ? coveredTexts.accept : coveredTexts.another) : goOn(question, options)
  const $: EngineInterface = Object.assign(made.$, { agent: { list: () => Promise.resolve([...running, ...ended()]) }, fs: { ...made.$.fs, copy }, ui: { ...made.$.ui, ask: askPerson } })
  const ended = (): readonly object[] =>
    walk.isLong
      ? names('agents').flatMap((name) => {
          const id = recordOf(name)?.agentId ?? ''
          return running.some((one) => one.id === id) ? [] : [{ id, status: 'completed', type: 'orchestra:reviewer', tokenCount: 150_000, lastRequest: { at: 0 } }]
        })
      : []
  // A result in no commit has no branch, and a review stands on the branch it reviews.
  if (walk.work === 'question') made.raise(() => ({ branch: null, base: null }))
  const chance = (part: number): boolean => next() < part
  const pick = <T>(all: readonly T[]): T | undefined => all[Math.floor(next() * all.length)]
  const say = (text: string): void => void told.push(text)

  const readJson = (path: string): unknown => JSON.parse(files.get(`${shop}/${path}`) ?? 'null')
  const work = (): Work => readJson('work.json') as Work
  const plan = (): Plan => readJson('plan.json') as Plan
  const session = (): Work['sessions'][number] => {
    const found = findOpenSession(work())
    if (found === null) throw new Error('no session is open')
    return found
  }
  const stages = (): readonly SessionStage[] => session().stages ?? []
  const itemsOf = (): readonly PlannedItem[] => (plan().items ?? []).filter(({ stage, dropped }) => stage === undefined && dropped === undefined)
  const recordOf = (name: string): Helper | null => readJson(`agents/${name}.json`) as Helper | null
  const orderOf = (name: string): string => files.get(`${shop}/briefs/${name}.md`) ?? ''
  const names = (folder: string): string[] =>
    [...files.keys()].flatMap((path) => (path.startsWith(`${shop}/${folder}/`) ? [path.slice(shop.length + folder.length + 2).replace(/\.\w+$/, '')] : []))
  /** A name nobody has, as `brief` counts them. */
  const nameFor = (stem: string): string => {
    const taken = [...names('agents'), ...names('briefs')]
    let name = stem
    for (let count = 2; taken.includes(name); count += 1) name = `${stem}-${String(count)}`
    return name
  }

  const edits: Edit[] = []
  /** How many lines were written, those among them that are gone. */
  let count = 0
  const branches: Branch[] = []
  /** Which findings an agent's work or a commit of the coordinator's mends. */
  const mends = new Map<string, readonly string[]>()
  /** The line that each finding is about. */
  const foundAt = new Map<string, Edit>()
  const drawSmall = drawer(walk.seed + 1)
  const isSmall = (): boolean => walk.hasSmall && drawSmall() < 0.5
  const drawUnmended = drawer(walk.seed + 2)
  const unmendedLuck = { left: 2 }
  /** The findings that the report of a writer says it did not mend. */
  const unmended = new Map<string, readonly string[]>()
  const isIn = (commit: string, other: string): boolean => made.made.run('/shop', ['merge-base', '--is-ancestor', commit, other]).exitCode === 0

  /** Waits, and has git and the program agree on the time. */
  const pass = async (): Promise<void> => {
    await made.pass()
    made.made.clock.now = Date.parse(made.now())
  }
  /** One line more in a file, committed there. A file that another open branch or the session's changed since gets none, since the made-up git takes far lines of one file for a conflict. */
  const edit = async (at: string, paths: readonly string[], item: string | null, about: string): Promise<Edit> => {
    await pass()
    count += 1
    const line = `e${String(count)}`
    if (walk.work === 'question') {
      const path = pick(paths) ?? ''
      files.set(`/shop/${path}`, `${files.get(`/shop/${path}`) ?? ''}${line}\n`)
      made.changedAt.set(`/shop/${path}`, Date.parse(made.now()))
      const written: Edit = { line, path, item, commit: null, isNamed: false, seenBy: [] }
      edits.push(written)
      say(`${about}: ${line} in ${path}`)
      return written
    }
    const tipOfSession = made.made.commitOf(session().branch ?? '') ?? ''
    const isFree = (path: string): boolean => {
      const own = edits.filter((one) => one.path === path)
      if (at === '/shop') return !branches.some((one) => one.edits.some((other) => other.path === path))
      const tip = git(at, 'rev-parse', 'HEAD')
      if (undone.has(path)) return false
      const isAlone = branches.every((one) => one.tree === at || !one.edits.some((other) => other.path === path))
      // What the session repairs in a review never goes into the change itself.
      if (at === beside('feature') || at === beside('other')) return true
      return isAlone && own.every(({ commit }) => commit === null || isIn(commit, tip) || !isIn(commit, tipOfSession))
    }
    const path = pick(paths.filter(isFree)) ?? `src/${item ?? 'else'}/${line}.ts`
    const before = files.get(`${at}/${path}`) ?? ''
    const written: Edit = { line, path, item, commit: made.commit(at, path, `${before}${line}\n`), isNamed: false, seenBy: [] }
    edits.push(written)
    say(`${about}: ${line} in ${path}`)
    return written
  }
  const pathsOf = (item: string): readonly string[] =>
    walk.work !== 'build' ? (plan().items?.find(({ id }) => id === item)?.paths ?? []).map((path) => (walk.work === 'question' && !path.endsWith('.md') ? `${path}/part.md` : path)) : [`src/${item}.ts`, `src/${item}.ts`, `docs/${item}.md`, `src/${item}/new.ts`]

  /** Whether the person passed the refusal before this call. */
  let isPassed = false
  const call = async (operation: string, input: JsonObject): Promise<Answer> => {
    await pass()
    const open = operation === 'land' ? (await made.entries()).map(({ id }) => id) : []
    const answer = await made.call(operation, input)
    say(`> ${operation} ${JSON.stringify(input)} = ${String(answer.exitCode)}: ${answer.text.split('\n')[0]?.slice(0, 260) ?? ''}`)
    if (operation === 'land' && typeof input.agent === 'string' && answer.exitCode === 0 && !isPassed) {
      checkLanded(input.agent)
      const left = (await made.entries()).map(({ id }) => id)
      checkClosed(input.agent, open.filter((id) => !left.includes(id)))
    }
    isPassed = operation === 'override'
    if (/fault|Orchestra broke/i.test(answer.text) && [...files.keys()].some((path) => path.includes('/issues/'))) throw new Fault('broken', `${operation}: ${[...files].find(([path]) => path.includes('/issues/'))?.[1] ?? ''}`)
    return answer
  }

  // What agents do

  const record = (name: string, given: Partial<Helper>): void => {
    const old = recordOf(name)
    if (old !== null) made.write(`agents/${name}.json`, { ...old, ...given })
    else {
      const id = `a${String(names('agents').length + 1)}`
      const own = { session: session().name, dispatchedAt: made.now(), ...given }
      for (const [path, text] of Object.entries(agentFiles(id, name, own))) files.set(path, text)
    }
  }
  const lists = { done: [], requirements: [], findings: [], questions: [], notVerified: [], wrongInBrief: [], besides: [] }
  const file = async (name: string, given: object): Promise<void> => {
    const { rounds: round = 1 } = recordOf(name) ?? {}
    made.write(`reports/${name}.${String(round)}.json`, { name, round, at: made.now(), status: 'done', summary: 'Done.', ...lists, ...given })
    files.set(`${shop}/reports/${name}.${String(round)}.md`, 'A report.\n')
    record(name, { state: 'reported', report: `${shop}/reports/${name}.${String(round)}.md` })
    await pass()
  }
  /** A message starts an agent once more. */
  const message = (name: string): void => {
    const round = (recordOf(name)?.rounds ?? 1) + 1
    record(name, { rounds: round, state: 'running' })
    made.append('log/0001.jsonl', { at: made.now(), kind: 'messaged', session: session().name, conversation: 'this-conversation', agent: name, round })
  }
  /** The lines that each agent has read since it was judged last. */
  const unjudged = new Map<string, readonly Edit[]>()
  /** The findings that an accepted report on a fix answered for, and the lines that somebody read with all of a part or of the session. */
  const [answered, readWithAll] = [new Set<string>(), new Set<Edit>()]
  const sees = (name: string, seen: readonly Edit[]): void => {
    for (const one of seen) one.seenBy.push(name)
    unjudged.set(name, [...(unjudged.get(name) ?? []), ...seen])
  }
  /** The lines of a fix that an agent read in a round that was sent back. */
  const reread = new Map<string, readonly Edit[]>()
  /** How often a rough walk still does what is rare, so that it comes to its end. */
  const rare = { left: 3 }
  const isRare = (): boolean => {
    if (!walk.isRough || rare.left === 0 || !chance(0.25)) return false
    rare.left -= 1
    return true
  }
  const sentBack = new Set<string>()
  /** Whether the report of an agent may be sent back: that of a reader, whom somebody else can stand in for. */
  const mayGoBack = (name: string): boolean => {
    const stage = stages().find(({ readers }) => readers.includes(originOf(name)))
    return stage !== undefined
  }
  const judge = async (name: string): Promise<void> => {
    const before = ledgerIds()
    const isBack = mayGoBack(name) && isRare()
    const { exitCode, text } = await call('judge', isBack ? { agent: name, verdict: 'sent-back', reason: 'Look once more.' } : { agent: name, verdict: 'accepted' })
    if (exitCode !== 0) throw new Error(text)
    // Such a report says nothing, so nobody has read what it is about, but for a fix that its reader answers for later on.
    const own = unjudged.get(name) ?? []
    unjudged.delete(name)
    if (!isBack) holdAgainst(name)
    if (isBack) for (const { seenBy } of own) seenBy.splice(seenBy.lastIndexOf(name), 1)
    if (isBack && reread.has(name)) reread.set(name, [...(reread.get(name) ?? []), ...own])
    else reread.delete(name)
    sentBack[isBack ? 'add' : 'delete'](name)
    for (const entry of await made.entries()) {
      if (before.includes(entry.id) || entry.class === undefined) continue
      const line = /^(?:.*: )?(e\d+) is wrong/.exec(entry.text)?.[1]
      const wrong = edits.find((one) => one.line === line)
      if (wrong !== undefined) foundAt.set(entry.id, wrong)
    }
  }
  const ledgerIds = (): string[] =>
    (files.get(`${shop}/ledger/0001.jsonl`) ?? '').split('\n').flatMap((line) => (line === '' ? [] : [(JSON.parse(line) as { id: string }).id]))

  /** The lines that stand before a reader by its order, each a part of its own work and none it is told to pass over. */
  const before = (name: string): readonly Edit[] => {
    const first = originOf(name)
    const text = orderOf(first)
    const facts = readFacts(text, first)
    if (facts === null || facts.job === 'exercise') return []
    // The name of an order that was taken back is free again.
    const stage = stages().findLast((one) => one.readers.includes(first))
    if (stage === undefined) return []
    if (facts.commit === null) {
      const at = /copies of its files: `(.*)`/.exec(text)?.[1] ?? ''
      return edits.filter(({ path, line }) => facts.reads.includes(path) && (files.get(`${at}/${path}`) ?? '').split('\n').includes(line))
    }
    const { commit, base } = stage
    const all = edits.filter((one) => one.commit !== null && facts.reads.includes(one.path) && isIn(one.commit, commit ?? '') && (base === null || !isIn(one.commit, base)))
    const isFurther = stage.further?.some((one) => one.name === first) === true
    if (stage.stage === 'slice' || isFurther) return all
    // Whoever reads the whole passes over what a reader of its own has read, and is told what nobody has.
    const own = /read them line by line: (.*)$/m.exec(text)?.[1]?.split(', ') ?? []
    const beside = [...(/^- Files that are yours too.*?: (.*)$/m.exec(text)?.[1] ?? '').matchAll(/`([^`]*)`/g)].map(([, path]) => path)
    return all.filter((one) => own.includes(one.item ?? '') || beside.includes(one.path))
  }
  /** The first agent of a line of successors, whose order names what is read. */
  const originOf = (name: string): string => {
    const earlier = readFacts(orderOf(name), name)?.succeeds ?? null
    return earlier === null ? name : originOf(earlier)
  }

  /** How much may still go wrong while the answers are followed, so that a walk comes to its end. */
  const luck = { left: 2 }
  const drawMany = drawer(walk.seed + 3)
  const manyLuck = { left: walk.hasMany || walk.isAlone ? 8 : 0 }
  const smallLuck = { left: 3 }
  /** A reader goes out, or goes on, and reports, unless it breaks off or stays at work. */
  const reads = async (name: string, isCalm: boolean): Promise<void> => {
    if (orderOf(name) === '') throw new Fault('refused', `${name} is to go out, and it has no order`)
    const facts = readFacts(orderOf(name), name)
    // One that reads a repair in place of another was given the message before it went out.
    const asked = files.get(`${shop}/messages/${name}.md`)
    if (asked !== undefined) return rereads(name, asked, isCalm)
    const first = readFacts(orderOf(originOf(name)), originOf(name))
    if (recordOf(name) === null) record(name, { type: 'orchestra:reviewer', job: facts?.job ?? null, item: facts?.item ?? null, tree: null, branch: null, succeeds: facts?.succeeds ?? null })
    else if (recordOf(name)?.state !== 'running') message(name)
    const id = recordOf(name)?.agentId ?? ''
    const isBad = !isCalm || (luck.left > 0 && chance(0.15))
    const isOut = running.some((one) => one.id === id)
    const kind = isBad ? pick(['read', 'read', 'finds', 'finds', 'finds', 'leaves', 'stops', isOut ? 'read' : 'runs']) : 'read'
    if (isBad && isCalm) luck.left -= 1
    await pass()
    if (kind === 'runs') {
      say(`${name} is at work`)
      running.push({ id, status: 'running', type: 'orchestra:reviewer' })
      return
    }
    running.splice(0, running.length, ...running.filter((one) => one.id !== id))
    if (kind === 'stops') {
      say(`${name} breaks off`)
      record(name, { state: 'stopped' })
      return
    }
    const seen = before(name)
    const left = kind === 'leaves' ? pick(seen) : undefined
    const { commit: at = null, stage = null } = first ?? {}
    const met = walk.isLong && facts?.job === 'exercise' ? edits.filter(({ commit }) => commit !== null && isIn(commit, at ?? '')) : seen
    // Its draws are its own, so each seed plays the same without.
    const isOneMore = kind === 'read' && met.length > 0 && manyLuck.left > 0 && drawMany() < 0.7
    if (isOneMore) manyLuck.left -= 1
    const wrong = isOneMore ? met[Math.floor(drawMany() * met.length)] : kind === 'finds' ? pick(seen) : undefined
    const other = wrong !== undefined && chance(0.3) ? pick(seen.filter((one) => one !== wrong)) : undefined
    const what = left === undefined ? '' : left.item !== null && chance(0.5) ? left.item : left.path
    const isLeft = (one: Edit): boolean => left !== undefined && (one.item === what || one.path === what)
    sees(name, seen.filter((one) => !isLeft(one)))
    for (const one of seen) readWithAll.add(one)
    say(`${name} reads ${seen.map(({ line }) => line).join(' ') || 'nothing of its own'}${[wrong, other].map((one) => (one === undefined ? '' : `, ${one.line} is wrong`)).join('')}${left === undefined ? '' : `, leaves ${what}`}`)
    await file(name, {
      ...(at === null ? {} : { commit: at }),
      ...(stage === null ? {} : { stage: stage.stage }),
      findings: [wrong, other].flatMap((one) =>
        one === undefined ? [] : [{ title: `${one.line} is wrong`, place: { path: one.path, symbol: 'it' }, class: isOneMore || isSmall() ? 'minor' : 'important', harm: 'It fails', likelihood: 'Always', repair: 'Mend it', proof: 'run it' }],
      ),
      ...(facts?.job === 'exercise' ? {} : { unread: left === undefined ? [] : [{ what, left: 'all of it' }] }),
    })
    if (isCalm || chance(0.85)) await judge(name)
  }
  /** Who read a fix answers for it. */
  const rereads = async (name: string, text: string, isCalm: boolean): Promise<void> => {
    const fix = fixReadingOf(text)
    if (fix === null) throw new Error(`no fix in the message: ${text}`)
    const lines = (files.get(fix.diff) ?? '').split('\n')
    // An order for a fix names what it mends, and whoever reads that finds more on it at the most.
    const by = branches.find(({ tree }) => tree === fix.tree)
    const own = mends.get(by?.name ?? '') ?? []
    // One that is open again has another number.
    const isHere = (id: string): boolean => own.some((one) => one === id || openedAs(one)?.from === openedAs(id)?.from) || by?.edits.some((one) => one === foundAt.get(id)) === true
    const strange = by !== undefined && recordOf(by.name)?.job === 'fix' ? fix.entries.filter((id) => !isHere(id)) : []
    if (strange.length > 0) throw new Fault('refused', `${name} is asked about ${strange.join(' ')}, which ${by?.name ?? ''} does not mend`)
    await answers(name, fix, edits.filter(({ line }) => lines.includes(`+${line}`)), isCalm)
  }
  const answers = async (name: string, { commit, entries, requirements = [] }: Partial<FixReading> & Pick<FixReading, 'entries'>, seen: readonly Edit[], isCalm: boolean): Promise<void> => {
    const { job = null, item = null, succeeds = null } = readFacts(orderOf(name), name) ?? {}
    if (recordOf(name) === null) record(name, { type: 'orchestra:reviewer', job, item, tree: null, branch: null, succeeds })
    else message(name)
    await pass()
    sees(name, [...seen, ...(reread.get(name) ?? [])])
    reread.set(name, [])
    // What is small is called open often, so that a session comes to the last repair of it.
    const isSmallFix = isCalm && entries.length > 0 && entries.every((id) => openedAs(id)?.class === 'minor')
    const bad = isSmallFix ? smallLuck : luck
    const isOpen = isCalm ? bad.left > 0 && chance(isSmallFix ? 0.6 : 0.15) : chance(0.3)
    if (isOpen && isCalm) bad.left -= 1
    say(`${name} reads the fix ${seen.map(({ line }) => line).join(' ')} for ${entries.join(' ')} as ${isOpen ? 'open' : 'closed'}`)
    await file(name, { ...(commit === undefined ? {} : { commit }), reread: entries.map((entry) => ({ entry, state: isOpen ? 'open' : 'closed', evidence: 'Seen.' })), requirements: requirements.map((id) => ({ id, verdict: 'met', evidence: 'Seen.' })) })
    await judge(name)
    if (sentBack.has(name)) return
    holdWithFix(requirements)
    for (const id of entries) answered.add(id)
  }
  /** Sends out whom an answer of `review` names. */
  const sendAll = async ({ text }: Answer, isCalm: boolean): Promise<void> => {
    for (const [, name = ''] of text.matchAll(/"name": "([^"]+)"/g)) if (isCalm || chance(0.85)) await reads(name, isCalm)
    const parts = text.split(/(?=^.*Send \S+ this message as it stands)/m)
    for (const part of parts) {
      const name = /Send (\S+) this message as it stands/.exec(part)?.[1]
      if (name === undefined) continue
      if (walk.isLong && (fixReadingOf(part)?.entries.length ?? 0) > 0) throw new Fault('refused', `${name} is woken, whose conversation is long and old`)
      await rereads(name, part, isCalm)
    }
  }
  /** Has somebody whose report is missing file it, by whatever its state calls for. */
  const bring = async (name: string): Promise<void> => {
    const own = recordOf(name)
    if (own === null || own.state === 'running') return reads(name, true)
    const { rounds: round = 1 } = own
    if (sentBack.has(name)) return reads(name, true)
    if (names('reports').includes(`${name}.${String(round)}`)) return judge(name)
    if (chance(0.5)) return reads(name, true)
    const facts = readFacts(orderOf(name), name)
    const heir = nameFor(name.replace(/-\d+$/, ''))
    made.changedAt.set(`${shop}/briefs/${heir}.md`, Date.parse(made.now()))
    files.set(`${shop}/briefs/${heir}.md`, orderOf(name).replace(/^Agent: .*$/m, briefTexts.agent(heir)).replace(/^Succeeds: .*\n/m, '').replace(/^(Job: .*)$/m, `$1\n${briefTexts.succeeds(name)}`))
    say(`${heir} takes up the work of ${name}, on the job ${facts?.job ?? ''}`)
    return reads(heir, true)
  }

  // What the coordinator does

  const branchOf = (name: string): Branch | undefined => branches.find((one) => one.name === name)
  const drop = (branch: Branch): void => void branches.splice(branches.indexOf(branch), 1)
  const send = async (item: string, job: string, findings: readonly string[]): Promise<Branch> => {
    const name = nameFor(`${item}-${job.toUpperCase()}`)
    const header = findings.length === 0 ? [] : [briefTexts.mends(findings.join(', '))]
    const paths = itemsOf().find(({ id }) => id === item)?.paths ?? []
    const lines = [briefTexts.agent(name), briefTexts.job(job), briefTexts.item(item, 'It'), ...header, '', `## ${briefTexts.paths}`, '', ...paths.map((path) => `- \`${path}\``)]
    files.set(`${shop}/briefs/${name}.md`, `${lines.join('\n')}\n`)
    await pass()
    const id = `a${String(names('agents').length + 1)}`
    record(name, { job, item, state: 'running' })
    const tree = `/shop/.claude/worktrees/agent-${id}`
    git('/shop', 'worktree', 'add', '-b', `worktree-agent-${id}`, tree)
    const branch = { name, item, tree, edits: [] }
    branches.push(branch)
    return branch
  }
  const works = async (branch: Branch, about: string, left: readonly string[] = []): Promise<void> => {
    branch.edits.push(await edit(branch.tree, pathsOf(branch.item), branch.item, about))
    await pass()
    await file(branch.name, { checks: [{ check: 'the tests', exitCode: 0 }], notVerified: left.map((id) => `${id}: no proof of it could be made.`) })
    await judge(branch.name)
  }
  const land = (name: string): Promise<Answer> => call('land', { agent: name })
  /** The coordinator's own commit, which `land` records, and what somebody has done with it. */
  const change = async (item: string, about: string, isUsed: boolean): Promise<string> => {
    const { commit } = await edit('/shop', pathsOf(item), item, about)
    const { exitCode, text } = await call('land', { commit: commit ?? '', item })
    if (exitCode !== 0) throw new Error(text)
    if (isUsed) await use(item)
    return commit ?? ''
  }
  const use = async (item: string): Promise<void> => {
    const requirements = itemsOf().find(({ id }) => id === item)?.requirements ?? []
    if (requirements.length === 0) return
    const entries = ['buy tea', 'buy nothing'].map((what) => ({ requirements, kind: 'driven', what, exitCode: 0, commit: made.made.commitOf('HEAD') ?? '' }))
    const { exitCode, text } = await call('prove', { entries })
    if (exitCode !== 0) throw new Error(text)
  }
  const addItem = (paths?: readonly string[], source?: string): string => {
    const old = plan()
    const id = `S${String(Math.max(0, ...(old.items ?? []).map((one) => Number(one.id.slice(1)))) + 1)}`
    const item = itemOf(Number(id.slice(1)), walk)
    made.write('plan.json', {
      ...old,
      items: [...(old.items ?? []), { ...item, ...(paths === undefined ? {} : { paths }) }],
      requirements: [...(old.requirements ?? []), { ...requirementOf(id), ...(source === undefined ? {} : { source }) }],
    })
    say(`${id} is planned${source === undefined ? '' : `, ${source}`}`)
    return id
  }
  /** The person wants one thing more of an item. */
  const wish = (id: string): void => {
    const { requirements = [], items: all = [], ...old } = plan()
    const more = `REQ-${String(100 + requirements.length)}`
    const items = all.map((one) => (one.id === id ? { ...one, requirements: [...one.requirements, more] } : one))
    made.write('plan.json', { ...old, items, requirements: [...requirements, { ...requirementOf(id), id: more }] })
    say(`${more} is asked of ${id} too`)
  }
  /** The requirements that whoever read an item by itself held it against, each behind the item's id. */
  const heldAgainst = new Set<string>()
  const holdAgainst = (name: string): void => {
    const { item, stage } = readFacts(orderOf(originOf(name)), originOf(name)) ?? {}
    if (stage?.stage !== 'slice') return
    for (const [id] of orderOf(originOf(name)).matchAll(/REQ-\d+/g)) heldAgainst.add(`${item ?? ''} ${id}`)
  }
  /** So does whoever reads a repair, of each that its message names. */
  const holdWithFix = (ids: readonly string[]): void => {
    for (const { id, requirements } of plan().items ?? []) for (const one of requirements) if (ids.includes(one)) heldAgainst.add(`${id} ${one}`)
  }
  /** What one item was to meet is asked of another: where one was read already, of that one. */
  const moveWish = (to: string): void => {
    const { items: all = [], ...old } = plan()
    const others = itemsOf().filter(({ id }) => id !== to)
    const isRead = ({ id, requirements }: PlannedItem): boolean => heldAgainst.has(`${id} ${requirements.at(-1) ?? ''}`)
    const from = (pick(others.filter(isRead)) ?? pick(others))?.id
    const moved = all.find(({ id }) => id === from)?.requirements.at(-1)
    if (moved === undefined) return
    const now = (one: PlannedItem): readonly string[] => (one.id === from ? one.requirements.filter((id) => id !== moved) : one.id === to ? [...one.requirements, moved] : one.requirements)
    made.write('plan.json', { ...old, items: all.map((one) => ({ ...one, requirements: now(one) })) })
    say(`${moved} is asked of ${to} and no more of ${from ?? ''}`)
  }
  /** What an agent built first lands only where somebody held it against all it is to meet. */
  const checkLanded = (name: string): void => {
    const branch = branchOf(name)
    const item = plan().items?.find(({ id }) => id === branch?.item)
    const isFirst = recordOf(name)?.job === 'build' && !lands.has(item?.id ?? '')
    lands.add(item?.id ?? '')
    const lost = item?.requirements.filter((id) => !heldAgainst.has(`${item.id} ${id}`)) ?? []
    if (isFirst && session().way !== 'quick' && lost.length > 0) throw new Fault('unread', `${name} landed, and nobody held it against ${lost.join(' ')}`)
  }
  /** What a reader of this session found is over once a reader says so, or has read all of the part since, and not because its item lands. */
  const checkClosed = (name: string, ids: readonly string[]): void => {
    const isUnread = (id: string): boolean => !isMendedLast(id) && openedAs(id)?.stage !== undefined && recordOf(finderOf(id) ?? '')?.session === session().name
    const isReadWhole = branchOf(name)?.edits.some((one) => readWithAll.has(one)) === true
    const lost = session().way === 'quick' || isReadWhole ? [] : ids.filter(isUnread)
    if (lost.length > 0) throw new Fault('unread', `the landing of ${name} closed ${lost.join(' ')}, and whoever found it has not looked`)
    const left = ids.filter((id) => unmended.get(name)?.includes(id))
    if (left.length > 0) throw new Fault('unread', `the landing of ${name} closed ${left.join(' ')}, which its report says it did not mend`)
  }
  const lands = new Set<string>()
  /** Whether the end named the finding for the last repair of what is small, which nobody reads. */
  const isMendedLast = (id: string): boolean =>
    (files.get(`${shop}/ledger/0001.jsonl`) ?? '')
      .split('\n')
      .flatMap((line) => (line === '' ? [] : [JSON.parse(line) as Partial<LedgerEntry>]))
      .findLast((one) => one.id === id && one.repair !== undefined)?.repair === lastRepair
  /** Whether nobody has to read a short repair of the coordinator's own that closed nothing but what is small. */
  const isOwnUnread = (commit: string | null): boolean => {
    const parts = itemsOf().filter(({ requirements }) => !requirements.every((id) => plan().requirements?.find((one) => one.id === id)?.source.startsWith('derived') === true))
    if (commit === null || walk.work !== 'build' || session().way !== 'simple' || parts.length !== 1) return false
    const closed = ledgerIds().filter((id, at, all) => all.indexOf(id) === at && closedWith(id) === commit)
    return closed.length > 0 && closed.every((id) => openedAs(id)?.class === 'minor')
  }
  const closedWith = (id: string): string | undefined =>
    (files.get(`${shop}/ledger/0001.jsonl`) ?? '')
      .split('\n')
      .flatMap((line) => (line === '' ? [] : [JSON.parse(line) as { readonly id: string; readonly how?: string; readonly evidence?: string }]))
      .findLast((one) => one.id === id && one.how === 'fixed')?.evidence
  /** What such a repair wrote and nobody was sent to read, of which the handback says so. */
  const lastEdits = new Set<Edit>()
  /** What the ledger says of a finding as it was opened. */
  const openedAs = (id: string): Partial<LedgerEntry> | undefined =>
    (files.get(`${shop}/ledger/0001.jsonl`) ?? '')
      .split('\n')
      .flatMap((line) => (line === '' ? [] : [JSON.parse(line) as Partial<LedgerEntry> & { readonly event: string }]))
      .find((one) => one.id === id && one.event === 'open')
  const closedAs = (id: string): string | undefined =>
    (files.get(`${shop}/ledger/0001.jsonl`) ?? '')
      .split('\n')
      .flatMap((line) => (line === '' ? [] : [JSON.parse(line) as { readonly id: string; readonly how?: string }]))
      .findLast((one) => one.id === id && one.how !== undefined)?.how
  const finderOf = (id: string): string | undefined => openedAs(id)?.from?.split(' ')[0]
  const stageOf = (id: string): string => openedAs(id)?.stage ?? 'slice'
  /** What an agent can mend, so none that the person was asked about. */
  const openFindings = async (): Promise<readonly LedgerEntry[]> =>
    (await made.entries()).filter((one) => one.kind === 'finding' && (one.class === 'important' || (walk.hasSmall && one.class === 'minor')) && !(one.holder === 'person' && one.ruling !== undefined))
  /** Has a finding mended: by its writer where that has not landed, else by an agent of its own or the coordinator. */
  const mend = async (entry: LedgerEntry): Promise<void> => {
    const wrong = foundAt.get(entry.id)
    let item = entry.item ?? wrong?.item ?? null
    if (item !== null && plan().items?.find(({ id }) => id === item)?.stage !== undefined) item = null
    item ??= addItem([wrong?.path ?? 'src/else.ts'], `derived: ${entry.id}`)
    if (entry.item !== item && !(walk.isRough && chance(0.4))) {
      const { exitCode, text } = await call('settle', { fix: [{ id: entry.id, item }] })
      if (exitCode !== 0) throw new Error(text)
      await pass()
    }
    if (walk.work === 'question') {
      const written = await edit('/shop', pathsOf(item), item, `the coordinator mends ${entry.id}`)
      // The files are in no commit, so the coordinator asks who found it by a message of its own.
      // Without a commit there is no diff either: whoever is asked reads the file as it stands.
      return answers(entry.from?.split(' ')[0] ?? '', { entries: [entry.id] }, edits.filter(({ path }) => path === written.path), true)
    }
    const open = branches.findLast((one) => one.item === item)
    // Whoever mends the item is told of all that was given to it, since the next answers name each as that one's to mend.
    const given = (await made.entries()).filter((one) => one.kind === 'finding' && one.item === item).map(({ id }) => id)
    const ids = [...new Set([...given, entry.id])]
    // Behind the last round of fixes the person says whether another begins, and what was held is noted as it is.
    const hold = open === undefined ? null : await roundsHold($).ask(scope, open.name)
    if (open !== undefined && hold?.trigger === `landed:${open.name}`) {
      // What is small waits for the end behind the first repair, and the refusal names the landing as the next call.
      say(`the message to ${open.name} is refused: ${hold.sentence.slice(0, 120)}`)
      await named('land', { agent: open.name })
      drop(open)
      return
    }
    if (open !== undefined && hold !== null) {
      say(`the message to ${open.name} is held: ${hold.sentence.slice(0, 120)}`)
      const waits = { kind: 'message', trigger: hold.trigger, agent: open.name, text: `Mend ${ids.join(', ')}.`, holder: 'coordinator' }
      made.append('ledger/0001.jsonl', { id: `L-${String(Math.max(0, ...ledgerIds().map((id) => Number(id.slice(2)))) + 1)}`, at: made.now(), event: 'open', ...waits })
      return
    }
    if (open !== undefined) {
      message(open.name)
      mends.set(open.name, [...(mends.get(open.name) ?? []), ...ids])
      return works(open, `${open.name} mends ${ids.join(' ')}`)
    }
    if (chance(0.6)) {
      const branch = await send(item, 'fix', [entry.id])
      mends.set(branch.name, [entry.id])
      return works(branch, `${branch.name} mends ${entry.id}`)
    }
    mends.set(await change(item, `the coordinator mends ${entry.id}`, chance(0.5)), [entry.id])
  }

  /** The requirements that each open question to the person on what the reader of them found is about, by its entry. */
  const asked = new Map<string, readonly string[]>()
  /** The questions whose answer an item waits for, in the order of the ledger. */
  const askedOf = ({ requirements }: PlannedItem): readonly string[] =>
    ledgerIds().filter((id, at, all) => all.indexOf(id) === at && asked.get(id)?.some((one) => requirements.includes(one)) === true)
  const waiting = (): readonly PlannedItem[] => itemsOf().filter((one) => askedOf(one).length > 0)
  /** The person answers one of them. */
  const answerPerson = async (id: string): Promise<void> => {
    await pass()
    made.append('ledger/0001.jsonl', { id, at: made.now(), event: 'close', how: 'answered', evidence: 'ruling 1' })
    asked.delete(id)
    say(`the person answers ${id}`)
  }

  /** Has `brief` write these orders one behind the other, takes them back, and gives why it refused the first that it did, or `null`. */
  const tryOrders = async (all: readonly { readonly item: string; readonly job: string; readonly findings?: readonly string[] }[]): Promise<string | null> => {
    const [disk, times] = [new Map(files), new Map(made.changedAt)]
    let refused: string | null = null
    for (const input of all) {
      const { exitCode, text } = await made.call('brief', input)
      if (exitCode !== 0) refused ??= `${input.item}: ${text}`
    }
    for (const [now, before] of [[files, disk], [made.changedAt, times]] as const) {
      now.clear()
      for (const [path, held] of before) (now as Map<string, typeof held>).set(path, held)
    }
    return refused
  }
  /** One agent, or the coordinator where it may, mends all of these on one item, and each finder is asked. */
  const mendTogether = async (item: string, ids: readonly string[]): Promise<void> => {
    const all = (await made.entries()).filter(({ id }) => ids.includes(id))
    const ungiven = all.filter((one) => one.item !== item).map(({ id }) => ({ id, item }))
    if (ungiven.length > 0) {
      const { exitCode, text } = await call('settle', { fix: ungiven })
      if (exitCode !== 0) throw new Error(text)
    }
    if (walk.work === 'question') {
      if (!ids.every(isMendedLast)) {
        for (const entry of all) await mend({ ...entry, item })
        return
      }
      for (const { id } of all) lastEdits.add(await edit('/shop', pathsOf(item), item, `the coordinator mends ${id} a last time`))
      const { exitCode, text } = await call('settle', { close: all.map(({ id }) => ({ id, how: 'fixed', evidence: 'It reads right now.' })) })
      if (exitCode !== 0) throw new Error(text)
      return
    }
    // A message that asks for a fix the person decided against is closed first, as the answer to it says.
    const waits = (await made.entries()).filter(({ trigger, agent = '' }) => trigger === 'rounds' && recordOf(agent)?.item === item)
    if (waits.length > 0) await call('settle', { close: waits.map(({ id }) => ({ id, how: 'moot', evidence: 'The person let it stay.' })) })
    const planned = itemsOf().find(({ id }) => id === item)
    const refusal = (): Promise<string | null> => fixRefusal($).ask({ job: 'fix', item: planned, folder: shop, scope } as unknown as RefusalFacts)
    const held = await refusal()
    if (held !== null) {
      // The person is asked only for one that a part not yet begun builds on, once the item has had its last round.
      say(`the repair of ${ids.join(' ')} is held: ${held.slice(0, 120)}`)
      const writers = names('agents').map(recordOf).filter((one) => one?.type === 'orchestra:writer')
      const unbegun = itemsOf().filter(({ id, landed }) => landed === undefined && !writers.some((one) => one?.item === id))
      const isBuiltOn = ({ path = '\0' }: Partial<Edit> = {}): boolean => unbegun.some(({ paths }) => paths.some((own) => path === own || path.startsWith(`${own}/`)))
      if (!ids.some((id) => held.includes(`(${id})`) && isBuiltOn(foundAt.get(id)))) throw new Fault('refused', `${ids.join(' ')} are to be mended together: ${held}`)
      if ((await refusal()) !== null) return
    }
    // Its draws are its own, so each seed plays the same without.
    if (planned?.landed !== undefined && walk.way === 'simple' && drawUnmended() < 0.5) {
      const by = await change(item, `the coordinator mends ${ids.join(' ')}`, true)
      mends.set(by, ids)
      if (ids.every(isMendedLast)) for (const one of edits) if (one.commit === by) lastEdits.add(one)
      if (!ids.every(isMendedLast) && !isOwnUnread(by)) await readBy(by, ids)
      return
    }
    const refused = await tryOrders([{ item, job: 'fix', findings: ids }])
    // Whoever still holds one of its files has to land or to go first.
    if (refused !== null && !names('agents').some((name) => refused.includes(name))) throw new Fault('refused', `${ids.join(' ')} are to be mended together on ${refused}`)
    const branch = await send(item, 'fix', ids)
    mends.set(branch.name, ids)
    // Mostly in the last repair, whose landing nobody has looked at before.
    const left = unmendedLuck.left > 0 && drawUnmended() < (ids.every(isMendedLast) ? 0.7 : 0.1) ? ids.slice(-1) : []
    unmendedLuck.left -= left.length
    unmended.set(branch.name, left)
    await works(branch, `${branch.name} mends ${ids.join(' ')}${left.length === 0 ? '' : `, but for ${left.join(' ')}`}`, left)
    if (ids.every(isMendedLast) && left.length === 0) for (const one of branch.edits) lastEdits.add(one)
    else await readBy(branch.name, ids)
  }
  /** Has what mends these read by a call at one of the stages where they were found. The answer names the others it takes. */
  const readBy = async (fix: string, ids: readonly string[]): Promise<void> => {
    const stages = [...new Set(ids.map((id) => stageOf(id)))]
    for (const stage of stages) if ((await named('review', { stage, fix }, isNothingNew)).exitCode === 0) return
  }
  /** What the coordinator mended is over once somebody answered for it, or read all of the part since, and not because it is closed. */
  const checkAnswered = (): void => {
    if (session().way === 'quick') return
    for (const [by, ids] of mends) {
      const own = edits.filter(({ commit }) => commit === by)
      const isGone = ({ path, line }: Edit): boolean => files.get(`/shop/${path}`)?.split('\n').includes(line) !== true
      if (own.length === 0 || isOwnUnread(by) || own.some((one) => readWithAll.has(one) || isGone(one))) continue
      const lost = ids.filter((id) => closedAs(id) === 'fixed' && !answered.has(id) && !isMendedLast(id) && openedAs(id)?.stage !== undefined && recordOf(finderOf(id) ?? '')?.session === session().name)
      if (lost.length > 0) throw new Fault('unread', `the session ends, and nobody has answered for ${lost.join(' ')}`)
    }
  }

  const pathsIn = (range: string): string[] => {
    const [from = '', to = ''] = range.split('..')
    return git('/shop', 'diff', '--name-only', git('/shop', 'merge-base', from, to), to).split('\n').filter((path) => path !== '')
  }

  // Following an answer

  /** All that a call could have changed. */
  const stand = (): string =>
    JSON.stringify([
      ...['work.json', 'plan.json', 'ledger/0001.jsonl'].map((path) => files.get(`${shop}/${path}`)),
      ...[...names('briefs'), ...names('reports'), ...names('agents').map((name) => `${name} ${recordOf(name)?.state ?? ''} ${String(recordOf(name)?.rounds)}`)],
      ...[made.made.commitOf(session().branch ?? ''), (files.get(`${shop}/log/0001.jsonl`) ?? '').split('"judged"').length],
    ])

  /** Makes a call that an answer names. Where it is refused with a step that helps, it does that and calls once more. */
  const named = async (operation: string, input: JsonObject, mayFail: (text: string) => boolean = () => false): Promise<Answer> => {
    for (let count = 0; count < most.tries; count += 1) {
      const answer = operation === 'review' ? await review(input) : await call(operation, input)
      if (answer.exitCode === 0) {
        if (operation === 'review') await sendAll(answer, true)
        await follow(answer.text, false)
        return answer
      }
      if (mayFail(answer.text)) {
        await follow(answer.text, false)
        return answer
      }
      const was = stand()
      if (!(await follow(answer.text, true)) || stand() === was) throw new Fault('refused', `${operation} ${JSON.stringify(input)}: ${answer.text}`)
    }
    throw new Fault('circle', `${operation} ${JSON.stringify(input)} is refused again and again`)
  }
  const spanOf = (stage: string, item: string | null, given?: string): JsonObject => {
    if (given !== undefined) return { span: JSON.parse(given) as JsonObject }
    if (!isReview) return item === null ? {} : { item }
    const part = stage === 'slice' ? plan().items?.find(({ id }) => id === item) : undefined
    // What repairs the change stands on the session's branch behind it.
    if (part !== undefined && part.stage === undefined) return { span: { range: 'main..shop-1', paths: part.paths } }
    const range = (part === undefined ? undefined : ranges.find(({ parts }) => parts.has(part.id))) ?? ranges.at(-1)
    if (range === undefined) return { span: { range: 'main..feature' } }
    const paths = (part?.paths ?? []).filter((path) => pathsIn(range.range).includes(path))
    return { span: { range: range.range, ...(paths.length === 0 ? {} : { paths }) } }
  }
  /** Calls a stage of a review, and keeps for which range it was. */
  const review = async (input: JsonObject): Promise<Answer> => {
    const first = await call('review', input)
    // Which harm would hurt most only the coordinator knows, and the answer names the field alone.
    const answer = first.text.includes(reviewAnswers.harmMissing) ? await call('review', { ...input, harm: 'a wrong sum' }) : first
    const { range = '' } = (input.span ?? {}) as { readonly range?: string }
    if (answer.exitCode !== 0 || range === '' || !/ has (?:one order|\d+ orders)/.test(answer.text)) return answer
    // An answer names a range by its commits, which is one of those a step named by its branch.
    const tip = git('/shop', 'rev-parse', range.split('..')[1] ?? '')
    const known = ranges.find((one) => one.range === range || isIn(one.tip, tip) || isIn(tip, one.tip)) ?? { range, parts: new Set<string>(), tip }
    if (isIn(known.tip, tip)) known.tip = tip
    const cut = input.stage === 'slice' ? stages().findLast(({ stage }) => stage === 'slice')?.item : undefined
    if (cut !== undefined) known.parts.add(cut)
    ranges.splice(0, ranges.length, ...ranges.filter((one) => one !== known), known)
    return answer
  }

  /** What `review` says of a fix that nobody is asked about, for which the answer names another step. */
  const isNothingNew = (said: string): boolean => /No finding of a reader|nothing that is new|nothing new to read|has given nothing to readers/.test(said)
  /** The names in a list of an answer. */
  const listed = (text: string): readonly string[] => text.split(/, | and /).filter((one) => one !== '')
  /**
   * Does what an answer names, one step behind the other, and says whether it named any. One of a call that went through may
   * say what else is open, of which only the next call is a step.
   */
  const follow = async (text: string, isRefusal: boolean): Promise<boolean> => {
    let has = false
    const each = async (pattern: RegExp, run: (found: readonly string[]) => Promise<unknown>): Promise<void> => {
      for (const [, ...found] of text.matchAll(pattern)) {
        has = true
        await run(found)
      }
    }
    await each(/Call the stage "slice" with "item" as "(S\d+)"/g, ([item = '']) => named('review', { stage: 'slice', item }))
    await each(/This fix goes to [^`]*? by a call of its own: `review` with "fix" as (\S+) and the stage `(\w+)`/g, ([fix = '', stage = '']) => named('review', { stage, fix }, isNothingNew))
    if (!isRefusal) return has
    const bringAll = async ([all = '']: readonly string[]): Promise<void> => {
      for (const name of listed(all)) await bring(name)
    }
    await each(/^- Not sent out yet, though the order stands: (.*)\.$/gm, bringAll)
    await each(/^- At work: (.*)\.$/gm, bringAll)
    await each(/^- Ended without a report: (.*?)\. Have it/gm, bringAll)
    await each(/Not reported yet: (.*?)\. (?:Wait|A reader)/g, bringAll)
    await each(/these have not reported yet: (.*?)\. /g, bringAll)
    await each(/Not judged yet: (.*?)\. Call/g, bringAll)
    await each(/no accepted report of (.*?) is there\. Send out/g, bringAll)
    await each(/for an earlier fix that these have not reported on yet: .*?`review` with "fix" as "(\w+)" gives it again/g, async ([fix = '']) => {
      for (const { stage } of stages().filter(({ fixes }) => fixes !== undefined)) {
        const answer = await call('review', { stage, fix })
        if (answer.exitCode === 0) return sendAll(answer, true)
      }
      throw new Fault('refused', `no stage gives the earlier fix ${fix} again`)
    })
    await each(/is your own change, and .*? recorded since it landed/g, () => use(/(S\d+) is your own change/.exec(text)?.[1] ?? ''))
    await each(/The part (S\d+) was read at another commit/g, ([item = '']) => named('review', { stage: 'slice', ...spanOf('slice', item) }))
    await each(/Left unread and given to nobody: .*? Call `review` once more with the stage `(\w+)`(?: and (?:the item (S\d+)|"span" as (\{.*?\})))?, which/g, ([stage = '', item, span]) =>
      named('review', { stage, ...spanOf(stage, item ?? null, span) }),
    )
    await each(/a part of its review is still open: (.*?)\. Tell/g, async ([all = '']) => {
      for (const name of listed(all)) {
        const [stage = '', number = ''] = name.split('-')
        const item = stages().find((one) => one.stage === stage && one.number === Number(number))?.item ?? ''
        const isPlanned = plan().items?.find(({ id }) => id === item)?.stage === undefined
        if (stages().some((one) => one.stage === stage && one.number === Number(number) && one.endedAt === undefined)) await named('review', { stage, end: true, ...(isPlanned || stage === 'slice' ? { item } : {}) })
      }
    })
    // The whole and the use of it come last, as an answer lists them, and each finds what stands by then.
    /** Whoever found what the last change mends reads it, and where nobody did, or that brings nothing new, a further reader does. */
    const readAnew = async ([item = '', by = '', span]: readonly string[]): Promise<void> => {
      const found = [...mends].filter(([who]) => who === by || (edits.some((one) => one.item === item && one.commit === who))).flatMap(([, ids]) => ids)
      const stage = found.length === 0 ? 'slice' : stageOf(found.at(-1) ?? '')
      const answer = await named('review', { stage, fix: by }, isNothingNew)
      if (answer.exitCode !== 0) await named('review', { stage: 'slice', ...spanOf('slice', item, span) }, (said) => /Nothing of S\d+ waits for a reader/.test(said))
    }
    const further = 'finds nothing new, call `review` with the stage `slice`(?: and (?:the item S\\d+|"span" as (\\{.*?\\})))?\\.'
    await each(new RegExp(`(S\\d+) was changed after it was read\\. Call \`review\` with "fix" as (\\S+) and .*? ${further}`, 'g'), readAnew)
    await each(new RegExp(`(S\\d+) was given .*? after it was read, .*? "fix" as (\\S+): that reader .*? ${further}`, 'g'), readAnew)
    await each(/(S\d+|The whole of the session|The result of the session) was not (?:read by all that its level asks for|tried out by anybody) yet\. Call `review` with the stage `(\w+)`(?: and "span" as (\{.*?\}))?/g, ([what = '', stage = '', span]) =>
      named('review', { stage, ...spanOf(stage, what.startsWith('S') ? what : null, span) }),
    )
    await each(/(S\d+) was changed after it was read, and it is in no Git commit\./g, async ([item = '']) => {
      const open = (await made.entries()).filter(({ id }) => foundAt.get(id)?.item === item)
      const fixes = open.map(({ id }) => id)
      const finder = fixes.map((id) => finderOf(id)).findLast((one) => one !== undefined)
      if (finder === undefined) return named('review', { stage: 'whole' })
      const ungiven = open.filter((one) => one.item !== item).map(({ id }) => ({ id, item }))
      if (ungiven.length > 0) await call('settle', { fix: ungiven })
      return answers(finder, { entries: fixes.filter((id) => finderOf(id) === finder) }, edits.filter((one) => one.item === item), true)
    })
    await each(/No part of what is to be reviewed was read yet/g, () => named('review', { stage: 'slice', ...spanOf('slice', null) }))
    await each(/(S\d+) was changed for (.*?), and no reader has said yet that (?:it|each) is gone\. Call `review` with "fix" as (\S+) and/g, ([, ids = '', by = '']) => readBy(by, listed(ids)))
    await each(/What is small and still open is mended together before the end: (.*?)\. Whether one may stay/g, async ([told = '']) => {
      // What a review found is its result, and nobody mends it unasked.
      if (isReview) throw new Fault('refused', `a review is to mend what it found: ${told}`)
      for (const [, ids = '', item = ''] of told.matchAll(/((?:L-\d+(?:, | and )?)+) on (S\d+)/g)) {
        const still = (await made.entries()).map(({ id }) => id).filter((id) => listed(ids).includes(id))
        if (still.length > 0) await mendTogether(item, still)
      }
      const [, others = ''] = /No item holds (.*?), so add one for/.exec(told) ?? []
      // Whoever read one repair may have answered for one of another too.
      const left = (await made.entries()).map(({ id }) => id).filter((id) => listed(others).includes(id))
      if (left.length > 0) await mendTogether(addItem(undefined, `derived: ${left[0] ?? ''}`), left)
    })
    const mendEach = async ([all = '']: readonly string[]): Promise<void> => {
      for (const id of listed(all)) {
        const entry = (await openFindings()).find((one) => one.id === id)
        if (entry === undefined) continue
        await mend(entry)
        const [by] = [...mends].findLast(([, all]) => all.includes(id)) ?? []
        if (by !== undefined && branchOf(by) !== undefined) await named('review', { stage: stageOf(id), fix: by }, isNothingNew)
      }
    }
    await each(/important findings? (?:on S\d+ )?(?:is|are) open: (.*?)\. Have each mended/g, mendEach)
    await each(/small findings? holds? S\d+ as well: .*? will change a file that (.*?) (?:is|are) about\. Have (?:it|each) mended/gi, mendEach)
    // No reader of this session answers for it, so it is taken off the item.
    await each(/ names ((?:L-\d+(?:, | and )?)+) under what its order has wrong, what it could not check or what it asks/g, async ([all = '']) => {
      const { exitCode, text: refused } = await call('settle', { leave: listed(all).map((id) => ({ id, holder: 'coordinator' })) })
      if (exitCode !== 0) throw new Error(refused)
    })
    // Put to the person, it is answered or left open.
    await each(/((?:L-\d+(?:, | and )?)+) waits? for the person's answer and (?:was|were) not put to them yet/g, async ([all = '']) => {
      for (const id of listed(all)) {
        if (chance(0.5)) await answerPerson(id)
        else made.give(id, { askedAt: made.now() })
      }
    })
    // The person lets it stay, since the part that would change its file comes behind it anyway.
    await each(/mall findings? holds? S\d+: .*?, which nobody has begun, will change a file that (.*?) (?:is|are) about\./g, ([all = '']) => {
      for (const id of listed(all)) made.give(id, { holder: 'person', ruling: 1, item: null })
      return Promise.resolve()
    })
    await each(/repairs? (?:is|are) not merged with Git yet: (.*?)\. Call `land`/g, async ([all = '']) => {
      for (const name of listed(all)) {
        const branch = branchOf(name)
        await named('land', { agent: name })
        if (branch !== undefined) drop(branch)
      }
    })
    await each(/Nobody read what was changed outside every item: (.*?)\. Record a change/g, () => named('review', { stage: 'whole', ...spanOf('whole', null) }))
    return has
  }

  // A review

  /** Each range that was given to readers, with its parts and its end as it was then. */
  const ranges: { readonly range: string; readonly parts: Set<string>; tip: string }[] = []

  const factsOfEnd = (): EndFacts => ({ call: { ...scope }, folder: shop, work: work(), session: session(), plan: plan() }) as unknown as EndFacts
  /** Why the session stays open, as the first part of `end` that keeps it so says it, or `null`. */
  const ask = async (): Promise<string | null> => {
    for (const part of [...stageParts($), ...reviewParts($)]) {
      const why = part.kind === 'bar' ? await part.ask(factsOfEnd()) : null
      if (why !== null) return why
    }
    return null
  }
  /** Holds what a turn's end calls due against what then happens: each message it tells to send goes out, and all it calls ready are ordered one behind the other, which is taken back. */
  const checkDue = async (): Promise<Awaited<ReturnType<typeof findTogether>>> => {
    const live = await findLiveSession($, scope)
    if (live === null) throw new Error('no session is open')
    const due = await readDue($, scope, live)
    const isHeld = due.entries.some(({ trigger }) => trigger === 'rounds')
    const facts = { ...due, ...(isHeld ? await lookAhead($, scope, live.folder, [], false) : {}), isWeekHeld: false }
    const line = nameDue(facts, []).line ?? ''
    for (const { id, trigger, agent = '' } of facts.entries) {
      if (trigger !== 'rounds' || !line.includes(`${id} waits no longer`)) continue
      const hold = await roundsHold($).ask(scope, agent)
      if (hold !== null) throw new Fault('refused', `${id} is to be sent to ${agent}: ${hold.sentence}`)
    }
    const { ready } = findSteps(facts)
    for (const { id } of waiting()) {
      if (ready.some(({ item }) => item === id)) throw new Fault('unread', `${id} is called ready while the person is asked about it`)
      if ((await tryOrders([{ item: id, job: 'build' }])) === null) throw new Fault('unread', `${id} gets an order while the person is asked about it`)
    }
    const refused = await tryOrders(ready.map(({ item }) => ({ item, job: 'build' })))
    if (refused !== null) throw new Fault('refused', `it is called ready: ${refused}`)
    return walk.hasSmall ? findTogether($, scope, live.folder) : []
  }
  /**
   * Does what the line at a turn's end names until the requirements are read. In each state it names one step, nobody is
   * called ready before all that was found is settled or asked, none that waits for an answer is before that comes, and what the week holds back counts among what waits for it.
   */
  const readRequirements = async (): Promise<void> => {
    const isReader = (name = ''): boolean => name.startsWith(`${session().name}-REQUIREMENTS-`)
    /** What the reader left that is still the coordinator's to answer. */
    const findLeft = async (): Promise<readonly LedgerEntry[]> =>
      (await made.entries()).filter(({ kind, holder, class: weight, from, agent }) => holder === 'coordinator' && ((kind === 'finding' && weight !== undefined && isReader(from)) || (kind === 'question' && isReader(agent))))
    let isAccepted = false
    let isLeftOut = false
    // How often it goes on in another way than straight to its end.
    const turns = { left: 6 }
    const isTurn = (part: number): boolean => turns.left > 0 && chance(part) && (turns.left -= 1) >= 0
    const goesOut = (name: string): void => {
      if (recordOf(name) === null) record(name, { type: 'orchestra:reviewer', job: 'read-plan', item: `${session().name}-REQUIREMENTS`, state: 'running', tree: null, branch: null })
      else message(name)
      running.push({ id: recordOf(name)?.agentId ?? '', status: 'running', type: 'orchestra:reviewer' })
      say(`${name} reads the requirements`)
    }
    const comesBack = async (name: string): Promise<void> => {
      running.splice(0, running.length, ...running.filter(({ id }) => id !== recordOf(name)?.agentId))
      if (isTurn(0.3)) {
        say(`${name} breaks off`)
        record(name, { state: 'stopped' })
        return
      }
      const some = (all: readonly string[]): readonly string[] => all.filter(() => chance(0.5))
      const about = (): string => pick(['the whole', 'REQ-1', 'REQ-2', 'REQ-1 against REQ-2']) ?? ''
      const findings = some(['No line says how it rounds', 'Two lines cannot both hold']).map((title) => ({ title, place: { path: 'plan.json', symbol: about() }, class: chance(0.5) ? 'minor' : 'important', harm: 'It guesses', likelihood: 'Always', repair: 'Say it', proof: 'REQ-1' }))
      const questions = some([`Whose money is it in ${about()}?`])
      say(`${name} reports ${String(findings.length)} findings and ${String(questions.length)} questions`)
      await file(name, { findings, questions })
    }
    const answerSome = async (): Promise<void> => {
      const all = await findLeft()
      const some = all.filter(() => chance(0.6))
      const [first = '', ...rest] = (some.length === 0 ? all : some).map(({ id }) => id)
      const isQuestion = (id: string): boolean => all.some((one) => one.id === id && one.kind === 'question')
      const [fix, ask, close]: string[][] = [[], [], []]
      for (const id of [first, ...rest]) (chance(0.6) ? close : !isQuestion(id) && isTurn(0.5) ? fix : ask)?.push(id)
      const { exitCode, text } = await call('settle', {
        fix: (fix ?? []).map((id) => ({ id, item: itemsOf()[0]?.id ?? '' })),
        ask: (ask ?? []).map((id) => ({ id, text: `What of ${id}?`, options: ['This', 'That'], recommended: 'This' })),
        close: (close ?? []).map((id) => ({ id, how: 'moot', evidence: 'REQ-1 says it now.' })),
      })
      if (exitCode !== 0) throw new Fault('refused', `what the reader of the requirements found cannot be answered: ${text}`)
      for (const id of ask ?? []) asked.set(id, ['REQ-1', 'REQ-2'].filter((one) => all.find((entry) => entry.id === id)?.text.includes(one)))
    }
    for (let count = 0; count < most.ends; count += 1) {
      const live = await findLiveSession($, scope)
      if (live === null) throw new Error('no session is open')
      const facts = await readDue($, scope, live)
      const line = nameDue({ ...facts, isWeekHeld: false }, []).line ?? ''
      say(`line: ${line}`)
      const { ready } = findSteps({ ...facts, isWeekHeld: false })
      const isOver = isLeftOut || (isAccepted && (await findLeft()).length === 0)
      const free = isOver ? itemsOf().filter(({ id }) => !waiting().some((one) => one.id === id)) : []
      if (free[0]?.id !== ready[0]?.item) throw new Fault('unread', `${free[0]?.id ?? 'no part'} can begin, and called ready is ${ready[0]?.item ?? 'none'}`)
      if (isOver) {
        for (const item of waiting()) {
          const { id } = item
          if (ready.some((one) => one.item === id)) throw new Fault('unread', `${id} is called ready while the person is asked about it`)
          const refused = await tryOrders([{ item: id, job: 'build' }])
          if (refused?.includes(planReadingTexts.notAnswered(id, askedOf(item))) !== true) throw new Fault('unread', `${id} waits for an answer, and an order for it says ${refused ?? 'nothing of it'}`)
        }
        // Some answers come at once, and the others while the free parts are built.
        const some = [...asked.keys()].filter(() => chance(0.5))
        for (const id of some) await answerPerson(id)
        if (some.length === 0) return
        continue
      }
      const isToCall = /call plan-show/i.test(line)
      if (isToCall && /call plan-show/i.test(nameDue({ ...facts, isWeekHeld: true }, []).line ?? '')) throw new Fault('refused', 'a reader is to go out while the week holds')
      if (isToCall !== findWaiting(facts).others.some((one) => /call plan-show/i.test(one))) throw new Fault('circle', 'the reading does not wait for the week as it is named')
      const own = /Judge the report of|call plan-show|open points? on the requirements/i.exec(line)?.[0]
      if (own !== undefined && nameDue({ ...facts, isWeekHeld: false, isAway: true }, []).line?.includes(own) !== true) throw new Fault('circle', 'while the person is away the step is not named')
      if (itemsOf().length < 4 && isTurn(0.2)) addItem()
      const report = /Judge the report of (\S+), round/.exec(line)?.[1]
      const back = /Send (\S+) a message, or call plan-show/.exec(line)?.[1]
      if (report !== undefined) {
        const isBack = isTurn(0.4)
        const { exitCode, text } = await call('judge', isBack ? { agent: report, verdict: 'sent-back', reason: 'Look once more.' } : { agent: report, verdict: 'accepted' })
        if (exitCode !== 0) throw new Fault('refused', text)
        isAccepted ||= !isBack
      } else if (back !== undefined && chance(0.5)) goesOut(back)
      else if (isToCall) {
        const { text } = await call('plan-show', {})
        const name = /"name": "([^"]+)"/.exec(text)?.[1]
        if (name === undefined || !isReader(name)) throw new Fault('refused', `plan-show gives no call of a reader: ${text}`)
        // Its call can be passed over, as after a compaction, and the order is then there all the same.
        if (isTurn(0.25)) say('nobody goes out')
        else if (isTurn(0.2)) {
          const { exitCode, text: refused } = await call('discard', { agent: name, reason: 'The person settled each line today.' })
          if (exitCode !== 0) throw new Fault('refused', refused)
          isLeftOut = true
        } else goesOut(name)
      } else if (/open points? on the requirements/.test(line)) await answerSome()
      else {
        const name = names('agents').find((one) => isReader(one) && running.some(({ id }) => id === recordOf(one)?.agentId))
        if (name === undefined) throw new Fault('circle', `nobody is at work, and the line names no step: ${line}`)
        await comesBack(name)
      }
      await pass()
    }
    throw new Fault('endless', 'the requirements are never read')
  }
  /** Asks until nothing keeps the session open, or once where `isOnce` says so. */
  const finish = async (isOnce = false): Promise<void> => {
    let was = { said: '', at: '' }
    for (let count = 0; count < most.ends; count += 1) {
      const together = walk.work === 'build' ? await checkDue() : []
      const said = await ask()
      say(`end: ${said ?? 'nothing keeps it open'}`)
      const line = coveredTexts.together(together, session().way !== 'quick')
      // A stage that is still to be closed is asked for by itself, before all else.
      const isOfStage = said?.includes('a part of its review is still open') === true
      if (together.length > 0 && !isOfStage && said?.includes(line) !== true) throw new Fault('refused', `a turn's end names what the end does not: ${line}`)
      if (said === null) {
        checkAnswered()
        return
      }
      const at = stand()
      if (was.said === said && was.at === at) throw new Fault('circle', `the end says the same again, and nothing changed: ${said}`)
      was = { said, at }
      if (!(await follow(said, true))) throw new Fault('refused', `the end names no step: ${said}`)
      if (isOnce) return
    }
    throw new Fault('endless', 'the end still names something')
  }

  /** The first line of the result that nobody but whoever wrote it has seen, and of which nobody is told. */
  const findUnseen = async (): Promise<Edit | undefined> => {
    if (session().way === 'quick') return undefined
    const handback = (await describeUnread($, factsOfEnd())) ?? ''
    if (handback !== '') say(`handback: ${handback.replaceAll('\n', ' ')}`)
    const titleOf = (id: string | null): string => plan().items?.find((one) => one.id === id)?.title ?? '\0'
    // That nobody has tried an item out says nothing of who read it.
    const { notRead, notReadLast, notToItsEnd, lastByTests, lastByNobody } = coveredTexts
    const isLastTold = [lastByTests, lastByNobody].some((words) => handback.includes(words))
    const isSpared = (one: Edit): boolean => lastEdits.has(one) || isOwnUnread(one.commit)
    if (isLastTold && !edits.filter(isSpared).some((one) => one.seenBy.length === 0 && !one.isNamed)) throw new Fault('unread', 'the handback says that nobody has read the last repairs, and somebody has')
    const isTold = (one: Edit): boolean => isNamedIn(one) || (isSpared(one) && isLastTold)
    const isNamedIn = ({ item, path }: Edit): boolean =>
      [notRead(titleOf(item)), notReadLast(titleOf(item)), notToItsEnd(titleOf(item), 'all of it'), path].some((words) => handback.includes(words))
    const inResult = (one: Edit): boolean => {
      if (isReview && one.commit !== null) {
        const { commit } = one
        // Of a review the result is what each range held when it was given out last, and what repairs it. An order that was
        // taken back gave out nothing.
        const isHeld = ({ commit: at, base }: SessionStage): boolean => at !== null && base !== null && isIn(commit, at) && !isIn(commit, base)
        if (one.item === null) return stages().some(isHeld)
      }
      return (files.get(`/shop/${one.path}`) ?? '').split('\n').includes(one.line)
    }
    const unseen = edits.filter((one) => inResult(one) && one.seenBy.length === 0 && !one.isNamed)
    const [first] = unseen.filter((one) => !isTold(one))
    // What the handback of a session names stays told in the next one.
    for (const one of unseen) one.isNamed = true
    return first
  }

  return {
    ...{ made, $, walk, edits, branches, mends, ranges, luck, foundAt, running, undone, stageOf, chance, pick, say, call, review, edit, pass, git, files },
    ...{ plan, session, stages, itemsOf, recordOf, names, reads, sendAll, judge, send, works, land, change, use, addItem, wish, moveWish, mend, openFindings },
    ...{ drop, message, named, checkDue, asked, waiting, answerPerson, readRequirements, finish, findUnseen, file, record, isIn, pathsOf, nameFor, pathsIn, bring },
    draw: (seed: number): void => void (next = drawer(seed)),
  }
}

const itemOf = (number: number, { work, isShared }: Pick<Walk, 'work' | 'isShared'>): PlannedItem => {
  const id = `S${String(number)}`
  const own = [`src/${id}.ts`, `docs/${id}.md`, `src/${id}`, ...(isShared ? ['src/shared.ts'] : [])]
  return planned(id, `The part number ${String(number)}`, { requirements: [`REQ-${String(number)}`], paths: work === 'question' ? [number % 2 === 0 ? `docs/${id}` : `docs/${id}.md`] : own })
}
const requirementOf = (id: string): NonNullable<Plan['requirements']>[number] => ({
  ...{ id: `REQ-${id.slice(1)}`, statement: `The shop does ${id}.`, source: 'sentence 1', proof: 'by test', kind: 'test' },
})

const beside = (branch: string): string => `/shop/.claude/worktrees/${branch}`
type Steps = Readonly<Record<Kind, (own: Session) => Promise<unknown>>>

function setWay({ made, say }: Session, way: Walk['way']): void {
  say(`the level is ${way}`)
  made.raise(({ end }) => (end === null ? { way } : {}))
}

/** Each does nothing where the session has no such thing. */
const steps: Steps = {
  wish: (own) => {
    const branch = own.pick(own.branches)
    if (branch !== undefined && own.chance(0.5)) own.wish(branch.item)
    else if (branch !== undefined) own.moveWish(branch.item)
    return Promise.resolve()
  },
  plan: (own) => Promise.resolve(own.itemsOf().length < 4 ? own.addItem() : null),
  build: async (own) => {
    const begun = (id: string): boolean => own.names('agents').some((name) => name.startsWith(`${id}-BUILD`))
    const item = own.pick(own.itemsOf().filter(({ id, landed }) => landed === undefined && !begun(id) && !own.waiting().some((one) => one.id === id)))
    if (item !== undefined) await own.works(await own.send(item.id, 'build', []), `${item.id}-BUILD builds`)
  },
  again: async (own) => {
    const branch = own.pick(own.branches)
    if (branch === undefined) return
    own.message(branch.name)
    await own.works(branch, `${branch.name} goes on`)
  },
  read: async (own) => {
    const item = own.pick(own.itemsOf())
    if (item !== undefined) await own.sendAll(await own.review( { stage: 'slice', item: item.id }), false)
  },
  whole: async (own) => {
    const range = own.pick(own.ranges)
    if (own.walk.work === 'review' && range === undefined) return
    await own.sendAll(await own.review( { stage: 'whole', ...(range === undefined ? {} : { span: { range: range.range } }) }), false)
  },
  exercise: async (own) => {
    const range = own.pick(own.ranges)
    if (own.walk.work === 'review' && range === undefined) return
    const item = own.walk.work === 'build' && own.chance(0.4) ? own.pick(own.itemsOf()) : undefined
    const input: JsonObject = range !== undefined ? { span: { range: range.range } } : item === undefined ? {} : { item: item.id }
    await own.sendAll(await own.review( { stage: 'exercise', ...input }), false)
  },
  mend: async (own) => {
    const entry = own.pick(await own.openFindings())
    if (entry === undefined) return
    await own.mend(entry)
    if (own.chance(0.3)) return
    const [by = ''] = [...own.mends].findLast(([, ids]) => ids.includes(entry.id)) ?? []
    await own.sendAll(await own.review( { stage: own.stageOf(entry.id), fix: by }), false)
  },
  land: async (own) => {
    const branch = own.pick(own.branches)
    if (branch !== undefined && (await own.land(branch.name)).exitCode === 0) own.drop(branch)
  },
  pass: async (own) => {
    const branch = own.pick(own.branches)
    if (branch === undefined) return
    if ((await own.land(branch.name)).exitCode !== 0) {
      await own.call('override', { reason: 'The person agreed.' })
      if ((await own.land(branch.name)).exitCode !== 0) return
    }
    own.drop(branch)
  },
  own: async (own) => {
    const item = own.pick(own.itemsOf())
    if (item !== undefined) await own.change(item.id, `the coordinator changes ${item.id}`, own.chance(0.5))
  },
  stray: (own) => own.edit('/shop', ['readme.md', ...own.pathsOf('S1')], null, 'somebody commits without a word'),
  byHand: async (own) => {
    const name = `hand-${String(own.edits.length)}`
    const tree = `/shop/.claude/worktrees/${name}`
    own.git('/shop', 'worktree', 'add', '-b', name, tree)
    await own.edit(tree, [...own.pathsOf('S1'), 'readme.md'], null, 'on a branch beside')
    own.git('/shop', 'merge', '--no-ff', '--no-edit', name)
    own.say('and that is merged by hand')
  },
  level: (own) => {
    setWay(own, own.pick(['quick', 'simple', 'simple', 'thorough'] as const) ?? 'simple')
    return Promise.resolve()
  },
  letStand: async (own) => {
    const entry = own.pick(await own.openFindings())
    if (entry === undefined) return
    own.say(`the person lets ${entry.id} stand`)
    own.made.give(entry.id, { holder: 'person', ruling: 1, item: null })
  },
  undo: async (own) => {
    const log = (own.files.get('/home/ada/.local/share/orchestra/shop/log/0001.jsonl') ?? '').split('\n').filter((line) => line !== '')
    // The made-up git tells no file that went from one that was renamed, so what an earlier session brought stays.
    const landings = log.map((line) => JSON.parse(line) as { kind: string; agent?: string | null; item?: string; commit?: string; session?: string; paths?: readonly string[] })
    // The coordinator's own change of an item goes back whole, by one call.
    type Line = (typeof landings)[number]
    const pathsWith = (line: Line): readonly string[] =>
      landings.flatMap((one) => (one === line || (line.agent === null && one.agent === null && one.item === line.item) ? (one.paths ?? []) : []))
    // It takes far lines of one file for a conflict too, so what an open branch builds on stays as well.
    const isBuiltOn = (paths: readonly string[]): boolean => own.branches.some(({ edits }) => edits.some(({ path }) => paths.includes(path)))
    const landing = own.pick(landings.filter((one) => one.kind === 'landed' && one.session === own.session().name && !isBuiltOn(pathsWith(one))))
    if (landing?.commit === undefined || (await own.call('undo', { landing: landing.commit })).exitCode !== 0) return
    for (const path of pathsWith(landing)) own.undone.add(path)
  },
  close: async (own) => {
    const stage = own.pick(own.stages().filter(({ endedAt }) => endedAt === undefined))
    if (stage !== undefined) await own.call('review', { stage: stage.stage, end: true, ...(stage.stage === 'slice' ? { item: stage.item } : {}) })
  },
  report: async (own) => {
    const name = own.pick(own.names('agents').filter((one) => own.recordOf(one)?.state === 'running' && !own.branches.some((branch) => branch.name === one)))
    if (name !== undefined) await own.reads(name, true)
  },
  obey: (own) => own.finish(true),
  session: async (own) => {
    const { way } = own.session()
    if (way === 'quick') return
    await finishWalk(own)
    const old = own.session()
    // What has not landed stays with the session that ends.
    for (const branch of [...own.branches]) own.drop(branch)
    const tip = own.git('/shop', 'rev-parse', 'HEAD')
    own.made.raise(({ name, end }) => (name === old.name && end === null ? { end: own.made.now() } : {}))
    const name = `shop-${String(old.number + 1)}`
    own.git('/shop', 'switch', '-c', name)
    const work = JSON.parse(own.files.get('/home/ada/.local/share/orchestra/shop/work.json') ?? '') as Work
    const { conversations } = old
    const next = { ...cutAt(tip, { way }), branch: name, number: old.number + 1, name, conversations, start: own.made.now(), end: null, stages: [], wayReason: null, stoppedAt: null }
    own.made.write('work.json', { ...work, sessions: [...work.sessions, next] })
    own.say(`the session ${name} begins`)
  },
  // A review
  cut: async (own) => {
    const names = ['feature', ...(own.made.made.commitOf('other') === null ? [] : ['other'])]
    const range = `main..${own.pick(names) ?? ''}`
    const all = own.pathsIn(range)
    const paths = all.filter(() => own.chance(0.5))
    const isWhole = paths.length === 0 || own.chance(0.2)
    await own.sendAll(await own.review({ stage: 'slice', span: { range, ...(isWhole ? {} : { paths }) } }), false)
  },
  goesOn: (own) => own.edit(beside('feature'), own.pathsIn('main..feature'), null, 'the change goes on'),
  // As by `git commit --amend`: what the last commit held is gone, and something else stands in its place. The old state can
  // stand on the remote still.
  rewrite: async (own) => {
    const at = beside('feature')
    const tip = own.git(at, 'rev-parse', 'HEAD')
    const last = own.edits.find(({ commit }) => commit === tip)
    if (last === undefined) return
    if (own.chance(0.3) && !own.made.made.run('/shop', ['remote']).stdout.includes('origin')) {
      own.git('/shop', 'remote', 'add', 'origin', 'https://example.com/shop.git')
      own.git('/shop', 'push', 'origin', 'feature')
      own.say('the change is pushed')
    }
    own.git(at, 'reset', '--merge', `${tip}^`)
    own.edits.splice(own.edits.indexOf(last), 1)
    const { commit } = await own.edit(at, own.chance(0.6) ? [last.path] : own.pathsIn('main..feature'), null, `${last.line} is rewritten`)
    for (const range of own.ranges.filter((one) => one.tip === tip && one.range !== 'main..shop-1')) {
      own.ranges.splice(own.ranges.indexOf(range), 1, { ...range, range: 'main..feature', tip: commit ?? '' })
    }
  },
  // The second change was given up, and its branch is gone, so nobody has to read its lines any more.
  otherGoes: (own) => {
    const tip = own.made.made.commitOf('other')
    if (tip === null) return Promise.resolve()
    own.git(beside('other'), 'switch', '--detach', tip)
    own.git('/shop', 'update-ref', '-d', 'refs/heads/other', tip)
    own.say('the second change has no branch any more')
    const gone = own.edits.filter(({ item, commit }) => item === null && commit !== null && own.isIn(commit, tip) && !own.isIn(commit, 'feature') && !own.isIn(commit, 'main'))
    for (const one of gone) own.edits.splice(own.edits.indexOf(one), 1)
    for (const range of own.ranges.filter(({ range }) => range === 'main..other')) {
      own.ranges.splice(own.ranges.indexOf(range), 1, { ...range, range: `main..${tip}` })
    }
    return Promise.resolve()
  },
  other: async (own) => {
    if (own.made.made.commitOf('other') !== null || own.files.has(`${beside('other')}/.git`)) return
    own.git('/shop', 'worktree', 'add', '-b', 'other', beside('other'), 'main')
    for (let count = own.chance(0.5) ? 1 : 2; count > 0; count -= 1) await own.edit(beside('other'), own.chance(0.6) ? own.pathsIn('main..feature') : [], null, 'a second change')
  },
  update: async (own) => {
    if (!own.files.has(`${beside('main')}/.git`)) own.git('/shop', 'worktree', 'add', beside('main'), 'main')
    await own.edit(beside('main'), [], null, 'somebody else goes on on main')
    own.git(beside('feature'), 'merge', '--no-ff', '--no-edit', 'main')
    own.say('and main is merged into the change')
  },
  mendReview: async (own) => {
    const found = own.pick([...own.foundAt])
    if (found === undefined) return
    const [id, edit] = found
    const item = own.addItem([edit.path])
    own.mends.set(await own.change(item, `the coordinator repairs ${id}`, own.chance(0.5)), [id])
    await own.call('settle', { fix: [{ id, item }] })
  },
  // A result in no commit
  answer: async (own) => {
    const item = own.pick(own.itemsOf())
    if (item === undefined) return
    const before = own.names('agents').find((one) => one.startsWith(`${item.id}-ANSWER`))
    const name = before ?? own.nameFor(`${item.id}-ANSWER`)
    if (before === undefined) own.record(name, { type: 'orchestra:reviewer', job: 'research', item: item.id, tree: null, branch: null })
    else own.message(name)
    const { path } = await own.edit('/shop', own.pathsOf(item.id), item.id, `${name} answers`)
    await own.pass()
    await own.file(name, { summary: `See ${path}.` })
    await own.judge(name)
  },
  write: async (own) => {
    const item = own.pick(own.itemsOf())
    if (item !== undefined) await own.edit('/shop', own.pathsOf(item.id), item.id, 'the coordinator writes the answer')
  },
  mendAnswer: async (own) => {
    const entry = own.pick(await own.openFindings())
    if (entry !== undefined) await own.mend(entry)
  },
}

/** Ends the session, and holds its result against what was seen of it. */
async function finishWalk(own: Session): Promise<void> {
  await own.finish()
  const first = await own.findUnseen()
  if (first !== undefined) throw new Fault('unread', `nobody read ${first.line} in ${first.path} of ${first.item ?? 'no item'}, and nobody is told`)
}

interface Failed {
  readonly walk: Walk
  readonly fault: Fault
  readonly told: readonly string[]
}

/** Plays a walk to its end, and gives what it fails by, or `null`. */
async function playWalk(walk: Walk): Promise<Failed | null> {
  const told: string[] = []
  try {
    const own = await play(walk, told)
    if (walk.work === 'review') {
      own.git('/shop', 'worktree', 'add', '-b', 'feature', beside('feature'), 'main')
      for (let count = 0; count <= walk.items; count += 1) await own.edit(beside('feature'), [], null, 'the change')
      own.git('/shop', 'merge', '--ff-only', 'feature')
      own.made.raise(() => ({ beganAt: own.git('/shop', 'rev-parse', 'HEAD') }))
    }
    if (walk.hasReading) {
      // Its draws are its own too, and each step sets them anew.
      own.say('* the requirements')
      await own.readRequirements()
    }
    for (const { kind, draw } of walk.steps) {
      own.say(`* ${kind}`)
      own.draw(draw)
      await steps[kind](own)
      if (walk.work === 'build') await own.checkDue()
    }
    own.draw(walk.seed)
    own.say('* the end')
    for (const id of [...own.asked.keys()]) await own.answerPerson(id)
    if (own.session().way === 'quick') setWay(own, 'simple')
    // Whoever reviews has a change that was rewritten read anew, as the field `range` of `review` says.
    for (const { range, tip } of [...own.ranges]) {
      if (!own.stages().some(({ commit }) => commit === tip)) await own.sendAll(await own.review({ stage: 'slice', span: { range } }), false)
    }
    await own.finish()
    for (const branch of [...own.branches]) {
      await own.named('land', { agent: branch.name })
      if (own.branches.includes(branch)) own.drop(branch)
    }
    await finishWalk(own)
    return null
  } catch (error) {
    const fault = error instanceof Fault ? error : new Fault('broken', error instanceof Error ? (error.stack ?? error.message) : String(error))
    return { walk, fault, told }
  }
}

/** The same failure with the fewest steps that still show it. */
async function shorten(failed: Failed): Promise<Failed> {
  let best = failed
  for (let at = best.walk.steps.length - 1; at >= 0; at -= 1) {
    const less = await playWalk({ ...best.walk, steps: best.walk.steps.filter((_, index) => index !== at) })
    if (less?.fault.rule === best.fault.rule) best = less
  }
  return best
}

const describe = ({ walk, fault, told }: Failed): string =>
  [`walk ${String(walk.seed)}, ${walk.work}, ${walk.way}, ${String(walk.items)} items: ${fault.rule}: ${fault.message}`, ...told].join('\n  ')

/**
 * Plays the walks of these seeds until one fails, and gives that one as the fewest of its steps that fail, or `null`. With
 * `hasSmall` their readers find small things too, which are mended together before the end, and with `hasReading` each builds
 * at `thorough`, where somebody reads the requirements first. With `hasMany` it does so too, and most readers find something small.
 * With `isAlone` each builds one part at `simple`, whose short repairs of what is small nobody reads. With `isLong` a new
 * agent reads each repair in place of whoever found something in it, by reading or by trying it out.
 * It runs outside the tests too, where a thousand take twenty seconds:
 * `node -e "import('./tests/walk.ts').then((walk) => walk.firstFailure(Array.from({ length: 1000 }, (_, at) => at + 1))).then(console.log)"`
 */
export async function firstFailure(seeds: readonly number[], hasSmall = false, hasReading = false, hasMany = false, isAlone = false, isLong = false): Promise<string | null> {
  for (const seed of seeds) {
    const failed = await playWalk(drawWalk(seed, hasSmall, hasReading, hasMany, isAlone, isLong))
    if (failed !== null) return describe(await shorten(failed))
  }
  return null
}
