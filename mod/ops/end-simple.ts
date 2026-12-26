// The end of a work without a plan: what keeps it open, and the facts of what nobody checked. Git and the records of
// whoever checked give both, so that no word of the conversation's own decides.
import type { EngineInterface } from 'claude-code'
import { agentsFolder, reportPage, reportsFolder } from '../core/paths.ts'
import { asHelper, asReport } from '../core/records.ts'
import { freeCheckName, isChecker, isSimple, linesToLookAt, type Look, lookOf } from '../core/simple.ts'
import type { EndFacts, EndPart } from '../core/types.ts'
import { listStatus } from '../io/commit-own.ts'
import { spanOf } from '../io/frozen-copy.ts'
import { commitAt } from '../io/git.ts'
import { readEntries } from '../io/store.ts'
import { nameFile } from '../io/work.ts'
import { handbackSteps } from '../text/handback.ts'
import { simpleSteps, simpleTexts as texts } from '../text/simple.ts'
import { callOfCheck } from './check-order.ts'
import { whysOfGate } from './end-review.ts'

export const isSimpleEnd = ({ work, plan }: EndFacts): boolean => isSimple(work, plan)

export function simpleParts($: EngineInterface): readonly EndPart[] {
  return [
    { kind: 'bar', name: simpleSteps.askCheck, ask: (facts) => askCheck($, facts) },
    { kind: 'section', name: handbackSteps.outcome, text: (facts) => sayUnchecked($, facts) },
  ]
}

/** Each round in which somebody checked the work of this session, the oldest first, and the names of all its agents. */
async function readLooks($: EngineInterface, { folder, session }: EndFacts) {
  const [helpers, reports] = await Promise.all([
    readEntries($, agentsFolder(folder), asHelper),
    readEntries($, reportsFolder(folder), asReport),
  ])
  const all = helpers.items.map(({ value }) => value)
  const own = all.filter((one) => isChecker(one) && one.session === session.name).map(({ name }) => name)
  const looks = reports.items.flatMap(({ value }): readonly Look[] =>
    'unstructured' in value && own.includes(value.name) ? [lookOf(value)] : [],
  )
  return {
    looks: looks.sort((one, other) => Date.parse(one.at) - Date.parse(other.at)),
    names: all.map(({ name }) => name),
    unreadable: [...helpers.unreadable, ...reports.unreadable],
  }
}

/** What changed in the session's branch since this commit, or `null` where the result is in no commit. */
async function changesSince($: EngineInterface, { call, session }: EndFacts, commit: string | null) {
  const { workspace } = call.place
  if (commit === null || session.branch === null) return null
  // Its own branch is gone once it was merged and the end is asked for again.
  const tip = (await commitAt($, workspace, `refs/heads/${session.branch}`)) ?? (await commitAt($, workspace, 'HEAD'))
  return tip === null ? null : { tip, ...(await spanOf($, workspace, { base: commit, commit: tip })) }
}

export async function askCheck($: EngineInterface, facts: EndFacts): Promise<string | null> {
  const { call, folder, work, session } = facts
  if (session.end !== null) return null
  const why = session.way === 'quick' ? null : await whyUnchecked($, facts)
  // A repair makes a commit of its own, so the project's own check is asked for once all else is done.
  return why ?? ((await whysOfGate($, call, { folder, work, session })).join('\n\n') || null)
}

async function whyUnchecked($: EngineInterface, facts: EndFacts): Promise<string | null> {
  const { call, folder, session } = facts
  const { looks, names, unreadable } = await readLooks($, facts)
  const [shut] = unreadable
  if (shut !== undefined) return nameFile(shut)
  const [first] = looks
  const last = looks.at(-1)
  if (first === undefined || last === undefined) return texts.unchecked(await callOfCheck($, call, { folder, session }, freeCheckName(names)))
  const isHarmful = session.way === 'thorough'
  if (isHarmful && new Set(looks.map(({ name }) => name)).size === 1) return texts.oneMore(freeCheckName(names))
  // Nobody looks a third time at what the second look brought.
  if (looks.length > (isHarmful ? 2 : 1)) return null
  const since = await changesSince($, facts, last.commit)
  const isUnsure = looks.some(({ serious }) => serious === null)
  const serious = looks.reduce((sum, look) => sum + (look.serious ?? 0), 0)
  if (!isUnsure && serious === 0 && since?.hasUncounted !== true && (since?.changedLines ?? 0) <= linesToLookAt) return null
  return texts.lookAgain(first.name, isUnsure ? null : serious, since?.hasUncounted === true ? null : (since?.changedLines ?? 0), since?.tip ?? null)
}

/** That the work has ended, and what of it nobody checked, for the closing message. */
async function sayUnchecked($: EngineInterface, ending: EndFacts): Promise<string> {
  const { call, folder, work, session, stays } = ending
  const { looks } = await readLooks($, ending)
  const last = looks.at(-1)
  const [since, listed] = await Promise.all([
    changesSince($, ending, last?.commit ?? null),
    session.branch === null ? null : listStatus($, call.place.workspace),
  ])
  const changes = listed?.kind === 'done' ? listed.changes : []
  const loose = changes.map(({ path }) => path).filter((path) => session.carried?.includes(path) !== true)
  const rounds = new Map(looks.map(({ name }) => [name, looks.filter((look) => look.name === name).length]))
  const said =
    last === undefined
      ? [session.way === 'quick' ? texts.onlyWords : texts.notChecked]
      : [
          texts.checked(rounds.size, looks[0]?.commit ?? null, last.commit, looks.length > rounds.size),
          since === null ? null : since.paths.length === 0 ? texts.nothingSince : texts.since(since.changedLines, since.paths),
        ]
  const facts = [
    ...[texts.ended(work.name), ...said, loose.length === 0 ? null : texts.inNoCommit(loose)],
    last === undefined ? null : texts.notReached([...rounds].flatMap(([name, count]) => Array.from({ length: count }, (_, index) => reportPage(folder, name, index + 1)))),
  ]
  return [facts.filter((one) => one !== null).join(' '), ...(stays ?? []).map(({ text }) => text)].join('\n\n')
}
