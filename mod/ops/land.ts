// Brings an agent's work from its tree onto the session's branch, as one commit that `undo` takes back.
import type { EngineInterface } from 'claude-code'
import { StepFailed } from '../core/fault.ts'
import type { Landing } from '../core/landing.ts'
import { logFolder, planFile } from '../core/paths.ts'
import { asHelper, asLogLine, asPlan, isOfKind, type Helper, type PlannedItem } from '../core/records.ts'
import type {
  AgentTree,
  Call,
  DispatchHold,
  LandingCheck,
  LandingFacts,
  Operation,
  Outcome,
  Passable,
  Phase,
  Refusal,
  Scope,
  Written,
} from '../core/types.ts'
import { clearLanded } from '../io/after-landing.ts'
import { isName, ownTypeOf, recordFile, runs } from '../io/agents.ts'
import { endClaims } from '../io/claims.ts'
import { git } from '../io/git.ts'
import { findOpenLanding } from '../io/land-again.ts'
import { runSteps } from '../io/land-steps.ts'
import { barOf, branchAt, type Unbarred } from '../io/landing-bars.ts'
import { closeEntry, readOpen } from '../io/ledger.ts'
import { logLine } from '../io/log.ts'
import { mergeInTree, mergeLast } from '../io/merge.ts'
import { runBetweenLooks } from '../io/outside-changes.ts'
import { changeJson, reach, readJson, readLines } from '../io/store.ts'
import { noteTip } from '../io/tree-record.ts'
import { changedBeyondSetUp, leftBySetUp } from '../io/tree-setup.ts'
import { endUnwritten, nameFile, ran, refuse, step } from '../io/work.ts'
import { isClosedByStart } from '../text/dispatch.ts'
import { landSteps, landTexts } from '../text/land.ts'
import { noteByHand } from '../text/work.ts'
import { carriedCheck } from './landing-carried.ts'
import { askChecks } from './landing-checks.ts'
import { tellFault } from './sections.ts'

/** What `land` asks of the modules around it, in the order in which it asks. */
function landingSteps($: EngineInterface) {
  return {
    findOpenLanding: (landing: Landing) => findOpenLanding($, landing),
    changedBeyondSetUp: (scope: Scope, tree: AgentTree) => changedBeyondSetUp($, scope, tree),
    askChecks: (checks: readonly LandingCheck[], facts: LandingFacts, notes: string[]) =>
      askChecks($, checks, facts, notes),
    mergeInTree: (landing: Landing) => mergeInTree($, landing),
    runSteps: (landing: Landing) => runSteps($, landing),
    mergeLast: (landing: Landing) => runBetweenLooks($, landing.scope, () => mergeLast($, landing)),
    noteTip: (scope: Scope, agent: Parameters<typeof noteTip>[2]) => noteTip($, scope, agent),
    endClaims: (scope: Scope, agent: Parameters<typeof endClaims>[2]) => endClaims($, scope, agent),
    clearLanded: (landing: Landing) => clearLanded($, landing),
  }
}
export type LandingSteps = ReturnType<typeof landingSteps>

export function land(
  $: EngineInterface,
  checks: readonly LandingCheck[],
  steps: LandingSteps = landingSteps($),
): Operation {
  return {
    name: 'land',
    summary: "Lands a writer's work on the session's branch",
    input: {
      type: 'object',
      properties: {
        agent: { type: 'string', minLength: 1, description: 'The writer whose work lands, by its name.' },
      },
      required: ['agent'],
      additionalProperties: false,
    },
    callers: ['coordinator'],
    changes: 'the work',
    handler: (call) => runLand($, call, checks, steps),
    byHand: [
      "In the writer's tree run git merge --no-ff --no-edit <the session's branch>, and at a conflict git merge --abort.",
      "Run the project's steps there by their commands, and commit there what they changed.",
      "Look through the changed paths. Where the person's rules deny one of them to Edit, land nothing and name the path.",
      "In the session's checkout run git merge --no-ff --no-edit <the writer's branch>.",
      noteByHand,
    ],
  }
}

const failed = (text: string): Outcome => ({ kind: 'failed', text })
const stops = (text: string): Phase<never> => ({ kind: 'stops', text })

// Keeping the agent from starting while its work lands

/** The landings under way in this process, so that none outlasts it. */
const underWay = new Set<{
  /** The agent's name. */
  readonly agent: string
  /** Whether the agent had ended when the landing began. Where it had not, nothing lands, and nothing is held. */
  readonly hadEnded: Promise<boolean>
}>()

/** What a held message waits for, as its ledger entry names it. */
const triggerOf = (agent: string): string => `landed:${agent}`

/**
 * The landing of an agent's work, as an entry of the list the dispatch asks. An agent at work would write into the tree
 * whose changes the landing commits. The person is told of each message held: Claude Code shows one they typed to the
 * agent as sent, and the sentence of the refusal nowhere, and nothing here tells whose message it is.
 */
export function landHold($: EngineInterface): DispatchHold {
  return {
    name: "a landing of the agent's work",
    ask: async (_scope, agent) => {
      for (const landing of underWay) {
        if (landing.agent !== agent || !(await landing.hadEnded)) continue
        $.ui.log(landTexts.heldForPerson(agent))
        return { trigger: triggerOf(agent), sentence: landTexts.held(agent) }
      }
      return null
    },
  }
}

/**
 * Runs a part of a landing with its agent held back, or gives why it does not run, where the agent runs already. The hold
 * stands before Claude Code answers whether it runs, so that no start falls between the two. It ends with the part,
 * whatever way that ends, and what waited for it is named then.
 */
async function whileHeld<T>(
  $: EngineInterface,
  call: Call,
  { work, agent }: Pick<Landing, 'work' | 'agent'>,
  part: () => Promise<T>,
): Promise<T | Outcome> {
  // Asked once the hold below stands.
  const running = Promise.resolve().then(() => runs($, agent))
  const landing = {
    agent: agent.name,
    hadEnded: running.then(
      (isRunning) => !isRunning,
      () => false,
    ),
  }
  underWay.add(landing)
  try {
    if (await step(landSteps.readWork, () => running)) return failed(landTexts.runs(agent.name))
    return await part()
  } finally {
    underWay.delete(landing)
    await nameHeld($, call, work, agent.name)
  }
}

/**
 * Names each message the landing held back in front of the call's answer. An entry that no start closes is closed here. It
 * throws nothing, since the landing has its own outcome by now.
 */
async function nameHeld($: EngineInterface, call: Call, work: string, name: string): Promise<void> {
  try {
    const { items } = await readOpen($, call, work)
    const waiting = items.filter(({ agent, trigger }) => agent === name && trigger === triggerOf(name))
    if (waiting.length === 0) return
    const unkept = waiting.filter((entry) => !isClosedByStart(entry))
    const kept = waiting.filter(isClosedByStart).map(({ id, text }) => `${id}: ${text}`)
    call.notes.push(landTexts.waited(name, kept, unkept.length > 0))
    for (const { id } of unkept) {
      const unclosed = endUnwritten(await closeEntry($, call, id, 'named', landTexts.namedAtEnd, work))
      if (unclosed !== null) call.notes.push(unclosed.text)
    }
  } catch (error) {
    // Where Claude Code has given up on the call, nobody reads its answer, and the ledger keeps what waits.
    if (call.signal.aborted) return
    const fault = new StepFailed(landSteps.nameHeld, error)
    call.notes.push(landTexts.heldUnread(name, await tellFault($, call, fault, call, 'land')))
  }
}

/** The first refusal that nothing passes, or `null`. */
function findFirm(refusals: readonly Refusal[]): Outcome | null {
  const firm = refusals.find(({ isPassable }) => !isPassable)
  return firm === undefined ? null : refuse(firm.reason)
}

async function runLand(
  $: EngineInterface,
  call: Call,
  checks: readonly LandingCheck[],
  steps: LandingSteps,
): Promise<Outcome | Passable> {
  const bar = await step(landSteps.askBars, () => barOf($, call))
  if (bar.kind === 'stops') return failed(bar.text)
  const found = await step(landSteps.readWork, () => findAgent($, bar.folder, call.input.agent as string))
  if (found.kind === 'stops') return failed(found.text)
  return whileHeld($, call, { work: bar.work, agent: found.agent }, () => judge($, call, bar, found, checks, steps))
}

/** Looks at the work, asks the checks and lands it. */
async function judge(
  $: EngineInterface,
  call: Call,
  bar: Unbarred,
  found: Writer,
  checks: readonly LandingCheck[],
  steps: LandingSteps,
): Promise<Outcome | Passable> {
  const prepared = await step(landSteps.readWork, () => prepare($, call, bar, found))
  if (prepared.kind === 'stops') return failed(prepared.text)
  const { landing } = prepared
  const open = await step(landSteps.findOpen, () => steps.findOpenLanding(landing))
  if (open.kind === 'stops') return failed(open.text)
  // It can name a copy of the person's own edit, so it stands in front of the answer however the call ends.
  call.notes.push(...open.said)
  if (open.commit !== null) return finish($, prepared, steps, { commit: open.commit, ran: null, said: [] })

  const why = await step(landSteps.lookAtTree, () => findUnready($, prepared, steps))
  if (why !== null) return failed(why)

  const facts: LandingFacts = {
    scope: call,
    agent: landing.agent,
    item: landing.item,
    branch: landing.tree.branch,
    commits: landing.ownCommits,
    paths: landing.paths,
    stepPaths: prepared.stepPaths,
  }
  const refusals = await step(landSteps.askChecks, () => steps.askChecks(checks, facts, call.notes))
  const firm = findFirm(refusals)
  if (firm !== null) return firm
  const [refusal, ...others] = refusals
  if (refusal === undefined) return bring($, call, prepared, steps, facts)
  // The hold ends with this answer, since the refusal may stand.
  const goOn = (): Promise<Outcome> => whileHeld($, call, landing, () => bring($, call, prepared, steps, facts))
  return { kind: 'refused', refusal: { ...refusal, isPassable: true }, others, work: landing.work, goOn }
}

/** What is known of the work before anything is changed. */
interface Prepared {
  readonly landing: Landing
  /** The last commit of the agent's branch, or `null` where the branch is gone. */
  readonly tip: string | null
  /** What the steps of an earlier call changed on the branch. */
  readonly stepPaths: readonly string[]
}

/** The agent whose work is to land, and where that work stands. */
interface Writer {
  readonly agent: Helper
  readonly agentId: string
  readonly path: string
  readonly branch: string
}

/** Reads the agent's record. */
async function findAgent($: EngineInterface, folder: string, name: string): Promise<Phase<Writer>> {
  if (!isName(name)) return stops(landTexts.noAgent)
  const record = await readJson($, recordFile(folder, name), asHelper)
  if (record.kind === 'missing') return stops(landTexts.noAgent)
  if (record.kind === 'unreadable') return stops(landTexts.recordUnread(nameFile(record.file)))
  // On Windows the file opens under the name in other letters too, so the record's own name counts from here on.
  const agent = record.value
  const { agentId = null, tree: path = null, branch = null } = agent
  if (agentId === null || path === null || branch === null) return stops(landTexts.noTree(agent.name))
  if (agent.type !== undefined && ownTypeOf(agent.type) !== 'writer') return stops(landTexts.noWriter(agent.name))
  return { kind: 'goes', said: [], agent, agentId, path, branch }
}

/** Reads what the agent's branch would bring. The tree may be gone, and so may the branch. */
async function prepare(
  $: EngineInterface,
  scope: Scope,
  { work, folder, branch: sessionBranch }: Unbarred,
  { agent, agentId, path, branch }: Writer,
): Promise<Phase<Prepared>> {
  const plan = await readJson($, planFile(folder), asPlan)
  // Nothing lands whose item could not be told of it afterwards.
  if (plan.kind === 'unreadable') return stops(landTexts.unread(nameFile(plan.file)))
  const items = plan.kind === 'found' ? (plan.value.items ?? []) : []

  const { workspace } = scope.place
  const sessionTip = await tipOf($, workspace, sessionBranch)
  if (sessionTip === null) throw new Error('no session branch')
  const tip = await tipOf($, workspace, branch)
  const { ownCommits, paths, stepPaths } =
    tip === null ? nothing : await readBranch($, workspace, { sessionTip, tip, landCommits: agent.landCommits ?? [] })
  const landing: Landing = {
    scope,
    work,
    folder,
    agent,
    item: items.find(({ id }) => id === agent.item) ?? null,
    tree: { agentId, path, branch, commit: beganAt(agent) },
    sessionBranch,
    sessionTip,
    paths,
    ownCommits,
    leftBySetUp: await leftBySetUp($, scope, agentId),
  }
  return { kind: 'goes', said: [], landing, tip, stepPaths }
}

const nothing = { ownCommits: [], paths: [], stepPaths: [] }

/** The commit the agent's tree began at, by the record's last entry of a tree, or `null` where it holds none. */
function beganAt({ created = [] }: Helper): string | null {
  const commits = created.flatMap((made) =>
    typeof made === 'object' && made !== null && 'kind' in made && made.kind === 'tree' ? [made.commit] : [],
  )
  const last = commits.at(-1)
  return typeof last === 'string' ? last : null
}

/**
 * The agent's own commits, and each path its branch would bring, by what differs in the end: a change that was taken back
 * is none. A path that the steps of an earlier call changed alone stands in `stepPaths` and not in `paths`.
 */
async function readBranch(
  $: EngineInterface,
  folder: string,
  { sessionTip, tip, landCommits }: { sessionTip: string; tip: string; landCommits: readonly string[] },
) {
  const listed = await ask($, folder, ['log', '--format=%H %P', `${sessionTip}..${tip}`])
  const commits = listed
    .split('\n')
    .filter((line) => line !== '')
    .map((line) => line.split(' '))
  const isOwn = ([id = '']: readonly string[]): boolean => !landCommits.includes(id)
  const changedIn = async (some: readonly (readonly string[])[]): Promise<readonly string[]> => {
    const each = await Promise.all(some.map(([id = '', parent = '']) => changedPaths($, folder, parent, id)))
    return [...new Set(each.flat())]
  }
  const own = commits.filter(isOwn)
  const base = (await ask($, folder, ['merge-base', sessionTip, tip])).trim()
  const all = await changedPaths($, folder, base, tip)
  // A merge of `land`'s has two parents, and a commit of the steps has one.
  const stepPaths = await changedIn(commits.filter((commit) => !isOwn(commit) && commit.length === 2))
  const ownPaths = stepPaths.length === 0 ? all : await changedIn(own)
  return {
    ownCommits: own.map(([id = '']) => id),
    paths: all.filter((path) => !stepPaths.includes(path) || ownPaths.includes(path)),
    stepPaths,
  }
}

/** Why the agent's tree cannot be landed as it stands, or `null`. */
async function findUnready(
  $: EngineInterface,
  { landing, tip }: Prepared,
  steps: LandingSteps,
): Promise<string | null> {
  const { agent, tree, scope, ownCommits, sessionBranch } = landing
  if (tip === null) return landTexts.branchGone(agent.name, tree.branch)
  // Without a `.git` of its own git would answer there for the checkout around it.
  const stands = await reach($, `${tree.path}/.git`, $.fs.exists(`${tree.path}/.git`))
  if (stands.kind === 'unreadable') return landTexts.unread(nameFile(stands.file))
  if (stands.kind === 'missing' || !stands.value) return landTexts.treeGone(agent.name, tree.path, tree.branch)
  const at = await branchAt($, tree.path)
  if (at.kind === 'stops') return at.text
  if (at.branch !== tree.branch) return landTexts.otherBranch(agent.name, tree.path, at.branch, tree.branch)

  const uncommitted = await steps.changedBeyondSetUp(scope, tree)
  if (uncommitted.length > 0) return landTexts.uncommitted(agent.name, tree.path, uncommitted)
  if (tip === tree.commit) return landTexts.nothingToLand(agent.name)
  // As where somebody merged the branch by hand and git made no commit for it.
  return ownCommits.length === 0 ? landTexts.isInAlready(agent.name, sessionBranch) : null
}

/** Merges in the tree, runs the steps there and merges into the session's branch. */
async function bring(
  $: EngineInterface,
  call: Call,
  prepared: Prepared,
  steps: LandingSteps,
  facts: LandingFacts,
): Promise<Outcome> {
  const { landing } = prepared
  const { sessionBranch, sessionTip } = landing
  const merged = await step(landSteps.mergeInTree, () => steps.mergeInTree(landing))
  if (merged.kind === 'stops') return failed(merged.text)
  const stepped = await step(landSteps.runSteps, () => steps.runSteps(landing))
  if (stepped.kind === 'stops') return failed(stepped.text)
  // A step can have changed a file in which the person has a change of their own. The other checks have their answer.
  const refusals = await step(landSteps.askChecks, () =>
    steps.askChecks([carriedCheck($)], { ...facts, stepPaths: stepped.paths }, call.notes),
  )
  const firm = findFirm(refusals)
  if (firm !== null) return firm

  // Directly before the merge, since the steps can take minutes.
  const bar = await step(landSteps.askBars, () => barOf($, call))
  if (bar.kind === 'stops') return failed(bar.text)
  const tip = await step(landSteps.askBars, () => tipOf($, call.place.workspace, sessionBranch))
  if (tip !== sessionTip) return failed(landTexts.moved(sessionBranch))
  const last = await step(landSteps.mergeLast, () => steps.mergeLast(landing))
  if (last.kind === 'stops') return failed(last.text)
  return finish($, prepared, steps, {
    commit: last.commit,
    ran: stepped.steps,
    said: [...merged.said, ...stepped.said, ...last.said],
  })
}

interface Merged {
  readonly commit: string
  /** The project's steps that ran, or `null` where an earlier call merged, since nothing kept them. */
  readonly ran: readonly { readonly command: string; readonly exitCode: number }[] | null
  readonly said: readonly string[]
}

/**
 * Makes each thing that follows a landing and is not there yet, so that a call after a crash makes the rest alone. The
 * landing stands by now, so what cannot be written is named beside it.
 */
async function finish(
  $: EngineInterface,
  { landing, tip }: Prepared,
  steps: LandingSteps,
  { commit, ran: stepsRan, said }: Merged,
): Promise<Outcome> {
  const { scope, work, folder, agent, item, sessionBranch } = landing
  const { name } = agent
  const paths = await step(landSteps.record, () => changedPaths($, scope.place.workspace, `${commit}^`, commit))
  const undeclared = item === null ? [] : paths.filter((path) => !isDeclared(item, path))
  const { items: lines } = await step(landSteps.record, () => readLines($, logFolder(folder), asLogLine))
  const landings = lines.filter((line) => isOfKind(line, 'landed'))
  const known = landings.findIndex((line) => line.commit === commit)
  // The branch came in with the landing of another agent, whose own call writes the line under that agent's name.
  const isOfOther =
    stepsRan === null &&
    known === -1 &&
    (await step(landSteps.record, () => ask($, scope.place.workspace, ['rev-parse', `${commit}^2`]))).trim() !== tip
  const fields = { agent: name, commit, item: item?.id ?? null, paths, steps: stepsRan ?? [] }
  const logged =
    known === -1 && !isOfOther
      ? // It answers `null` where this conversation holds no work any more.
        ((await step(landSteps.record, () => logLine($, scope, 'landed', fields, work))) ?? {
          kind: 'stopped' as const,
        })
      : null
  const unlogged = endUnwritten(logged)
  // Another agent's landing of the same item that came later is the one the item names.
  const isOver = known !== -1 && landings.slice(known + 1).some((line) => line.item === item?.id)
  const unplanned =
    item === null || isOver
      ? null
      : endUnwritten(await step(landSteps.record, () => noteLanded($, scope, planFile(folder), item.id, commit)))
  if (tip !== null) await step(landSteps.record, () => steps.noteTip(scope, { work, name }))
  await step(landSteps.record, () => steps.endClaims(scope, { work, name, why: 'landed' }))
  // Without its line the landing is found by the branch alone, so the branch stands until a later call has written it.
  const cleared = unlogged === null ? await step(landSteps.clear, () => steps.clearLanded(landing)) : null

  const told = ran([
    (stepsRan === null ? landTexts.landedBefore : landTexts.landed)(name, sessionBranch, commit),
    isOfOther
      ? landTexts.ofOther
      : stepsRan === null && known === -1 && unlogged === null
        ? landTexts.stepsUnknown
        : null,
    item === null || undeclared.length === 0 ? null : landTexts.undeclared(item.id, undeclared),
    stepsRan === null || stepsRan.length === 0 ? null : landTexts.steps(stepsRan),
    ...said,
    ...(cleared?.kind === 'goes' ? cleared.said : [cleared?.text ?? null]),
    ...new Set([unlogged?.text ?? null, unplanned?.text ?? null]),
  ])
  const isWhole = unlogged === null && unplanned === null && cleared?.kind === 'goes'
  return isWhole ? told : failed(told.text)
}

/** Gives the plan's item the commit, in the plan as it stands at each try. */
function noteLanded($: EngineInterface, scope: Scope, path: string, id: string, commit: string): Promise<Written> {
  return changeJson($, scope, path, asPlan, (old) => {
    const items = old?.items ?? []
    if (!items.some((item) => item.id === id && item.landed !== commit)) return null
    return { items: items.map((item) => (item.id === id ? { ...item, landed: commit } : item)) }
  })
}

/** Whether the item names this path or a folder above it. */
function isDeclared({ paths }: PlannedItem, path: string): boolean {
  const plain = (one: string): string =>
    one
      .replaceAll('\\', '/')
      .split('/')
      .filter((part) => part !== '' && part !== '.')
      .join('/')
  return paths.map(plain).some((declared) => declared === '' || path === declared || path.startsWith(`${declared}/`))
}

// What is asked of git, in the session's checkout

/** What git prints. That it fails is a fault here, since each question has an answer. */
async function ask($: EngineInterface, folder: string, args: readonly string[]): Promise<string> {
  const answer = await git($, folder, args)
  if (answer === 'missing') throw new Error('git is missing')
  if (answer.exitCode !== 0) throw new Error(answer.stderr.trim())
  if (answer.isCut) throw new Error('git gave no whole answer')
  return answer.stdout
}

/** The last commit of a branch, or `null` where there is no such branch. */
async function tipOf($: EngineInterface, folder: string, branch: string): Promise<string | null> {
  const listed = await git($, folder, ['rev-parse', '--verify', '--quiet', `refs/heads/${branch}`])
  if (listed === 'missing') throw new Error('git is missing')
  if (listed.exitCode > 1) throw new Error(listed.stderr.trim())
  return listed.exitCode === 0 ? listed.stdout.trim() : null
}

/** Each path that differs between two commits, both of a moved file, by its name as it is. */
async function changedPaths($: EngineInterface, folder: string, from: string, to: string): Promise<readonly string[]> {
  const listed = await ask($, folder, ['diff', '--name-only', '--no-renames', '-z', from, to])
  return listed.split('\0').filter((path) => path !== '')
}
