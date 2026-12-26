// The order of whoever checks a work that has no plan. Nobody calls for it: it is written as the agent goes out, so that it
// names what stands by then.
import type { EngineInterface } from 'claude-code'
import type { Setting } from '../core/config.ts'
import { agentCallOf } from '../core/model.ts'
import { type Order, readFacts, renderOrder } from '../core/order.ts'
import { briefFile, messagesFile, planFile, requestFile, rulingsFile, scratchFolder, sessionCacheFolder } from '../core/paths.ts'
import { admittedPlaces } from '../core/places.ts'
import { promptFiles } from '../core/prompt.ts'
import { asPlan, asRuling, type PlannedItem } from '../core/records.ts'
import { isCheckName, isSimple } from '../core/simple.ts'
import type { Scope } from '../core/types.ts'
import { readSettings } from '../io/config.ts'
import { spanOf } from '../io/frozen-copy.ts'
import { commitAt } from '../io/git.ts'
import { historyOf } from '../io/history.ts'
import type { Live } from '../io/holder.ts'
import { messagesOf } from '../io/messages.ts'
import { readJson, readLines, readText, writeText } from '../io/store.ts'
import { endUnwritten, step } from '../io/work.ts'
import { mostLines } from '../text/land-direct.ts'
import { checkOrderTexts as texts, simpleSteps, simpleTexts } from '../text/simple.ts'

/** What was built, as the one thing that is checked. */
const wholeOf = (session: string): PlannedItem => ({ id: session, title: 'all that was made', paths: [], requirements: [], premises: [] })

/** The `Agent` call that sends somebody out to check the work, whose order is written as the call is made. */
export async function callOfCheck($: EngineInterface, scope: Scope, { folder, session }: Pick<Live, 'folder' | 'session'>, name: string): Promise<string> {
  const [{ layers }, history] = await Promise.all([readSettings($, scope), historyOf($, scope.place.workspace)])
  const ordered = { name, job: 'check', item: session.name, path: briefFile(folder, name), hasTree: history.git === 'yes', layers } as const
  return JSON.stringify(agentCallOf(ordered), null, 2)
}

/** What the coordinator wrote behind the prompt it was given, or all it wrote where that is not in it. */
export const linesBehind = (prompt: string, given: string): string | null => {
  const own = (prompt.startsWith(given) ? prompt.slice(given.length) : prompt).trim()
  return own === '' ? null : own
}

/** Whether an agent of this name goes out to check a work without a plan. */
export async function isCheckOf($: EngineInterface, { folder, kind }: Pick<Live, 'folder' | 'kind'>, name: string): Promise<boolean> {
  if (!isCheckName(name)) return false
  const plan = await readJson($, planFile(folder), asPlan)
  return plan.kind === 'missing' && isSimple({ kind }, null)
}

/**
 * Writes the order anew at each call, since what was built goes on while a call waits, and gives what the answer to the call
 * says besides. Only for an agent that has not started.
 */
export function writeCheckOrder(
  $: EngineInterface,
  scope: Scope,
  { folder, work, session }: Live,
  { name, notes, treeSetup, hasTree }: { readonly name: string; readonly notes: string | null; readonly treeSetup: Setting; readonly hasTree: boolean },
): Promise<string | null> {
  return step(simpleSteps.writeOrder, async () => {
    const { workspace, roots } = scope.place
    const root = $.plugin.root
    const { goalAdditions } = promptFiles(root, workspace, { job: 'check', paths: [], isPlanSession: false })
    const [info, hasGoals, request, rulings, commit] = await Promise.all([
      $.session.info(),
      $.fs.exists(goalAdditions),
      readText($, requestFile(folder)),
      readLines($, rulingsFile(folder), asRuling),
      session.branch === null ? null : commitAt($, workspace, `refs/heads/${session.branch}`),
    ])
    // An order without their words would have somebody check what nobody asked for.
    if (request.kind !== 'found') throw new Error(request.kind === 'unreadable' ? request.file.cause : request.kind)
    const harm = texts.harmBehind.exec(notes ?? '')?.[1]?.replace(/\s+/g, ' ') ?? null
    const base = session.beganAt ?? null
    const isInCommit = base !== null && commit !== null
    const order: Order = {
      ...{ name, job: 'check', item: wholeOf(session.name), root, isPlanSession: false, requirements: [], workFolder: folder, treeSetup, earlier: null, checklists: [], notes: harm === null ? notes : null },
      base: session.branch === null || commit === null ? null : { branch: session.branch, commit },
      goalAdditions: hasGoals ? goalAdditions : null,
      places: admittedPlaces({
        ...{ type: 'runner', tree: hasTree ? { path: null } : null, session: info },
        scratch: scratchFolder(sessionCacheFolder(roots, work, session.name), name),
      }),
      ...(isInCommit ? { commit } : {}),
    }
    const said = [
      `## ${texts.task}`,
      texts.opening(isInCommit ? texts.commit(commit, base) : texts.noCommit(workspace)),
      texts.request(request.value),
      ...(rulings.items.length === 0 ? [] : [texts.answers(rulings.items)]),
      harm === null ? texts.all : texts.oneHarm(harm),
      texts.answer,
    ]
    const text = await renderOrder(order, said)
    const unwritten = endUnwritten(await writeText($, scope, briefFile(folder, name), text))
    if (unwritten !== null) throw new Error(unwritten.text)
    if (!isInCommit) return null
    const { changedLines } = await spanOf($, workspace, { base, commit })
    return changedLines > mostLines ? simpleTexts.grown(changedLines) : null
  })
}

/**
 * The commit somebody who checked looked at in a round: at first that of the order, and later the one that the message names:
 * of several where the branch stands, or else the last. Where the branch stands if it names none. `null` where the result is in no commit.
 */
export async function commitOfRound($: EngineInterface, { place }: Scope, folder: string, name: string, round: number): Promise<string | null> {
  const order = await readText($, briefFile(folder, name))
  const facts = order.kind === 'found' ? readFacts(order.value, name) : null
  if (round === 1 || facts?.commit == null) return facts?.commit ?? null
  const messages = await readText($, messagesFile(folder, name))
  const text = messages.kind === 'found' ? (messagesOf(messages.value).at(-1)?.text ?? '') : ''
  const [head, ...named] = await Promise.all(['HEAD', ...(text.match(/\b[0-9a-f]{7,40}\b/g) ?? [])].map((one) => commitAt($, place.workspace, one)))
  const known = named.filter((commit) => commit !== null)
  return (known.includes(head ?? '') ? head : known.at(-1)) ?? head ?? null
}
