// The command pages a person types. Most are answered by the program itself, without calling a model.
import type { CommandRunInput, EngineInterface } from 'claude-code'
import { isFromPerson } from '../core/holder.ts'
import type { Answer, Run } from '../core/types.ts'
import { readAway } from '../io/away.ts'
import { orFault } from '../io/fault.ts'
import { countsAsTyped, noteStart } from '../io/holder.ts'
import { setOffered } from '../io/offered.ts'
import { makeScope } from '../io/scope.ts'
import { answerTyped } from '../ops/do.ts'
import { exitCodes, findOperation, makeRegistry } from '../ops/registry.ts'
import { awaySteps, awayTexts } from '../text/away.ts'
import { estimateSteps } from '../text/estimate.ts'
import { stopTexts } from '../text/stop.ts'
import { workToLose } from './holder.ts'
import { noteEstimateTyped, sendDue } from './turn-end.ts'

interface Page {
  /** The prefixed name, which Claude Code gives however the command was typed. */
  readonly command: string
  /** The words of `/orchestra:do` the page stands for, before what is typed; `null` for one a model reads and acts on. */
  readonly words: string | null
  /** For a page that is typed alone or with its `short` word, what ends the answer where other words typed after it could not be read. */
  readonly alone?: string
  /** What a word stands for that is typed behind the page and nothing else. */
  readonly short?: Readonly<Record<string, string>>
}

/** Every command page but that of `/orchestra:remove`, which goes to a model that needs none of orchestra's tools. */
const pages: readonly Page[] = [
  { command: 'orchestra:do', words: '' },
  { command: 'orchestra:status', words: 'status ', short: { full: 'full=true' } },
  { command: 'orchestra:stop', words: 'stop ', alone: stopTexts.howToType, short: { finish: 'finish=true' } },
  { command: 'orchestra:away', words: 'away ', alone: awayTexts.howToType('away') },
  { command: 'orchestra:back', words: 'back ', alone: awayTexts.howToType('back') },
  { command: 'orchestra:estimate', words: 'estimate ' },
  { command: 'orchestra:start', words: null },
  { command: 'orchestra:setup', words: null },
  { command: 'orchestra:issue', words: null },
]

const findPage = (command: string): Page | undefined => pages.find((page) => page.command === command)

/** Whether the program answers a page itself, so that nothing stands beneath the hook. */
export const isAnswered = (command: string): boolean => (findPage(command)?.words ?? null) !== null

/** The operation a typed command calls, or `null`. The words may be anybody's, so one that names none is not handed on. */
export function operationTyped($: EngineInterface, { command, args }: CommandRunInput): string | null {
  const [name = ''] = `${findPage(command)?.words ?? ''}${args}`.trim().split(/\s/, 1)
  return findOperation(makeRegistry($), name)?.name ?? null
}

/** The program's answer, or `null` for a page that goes on to a model, which then finds orchestra's tools. */
export async function answerCommand($: EngineInterface, e: CommandRunInput, run: Run): Promise<Answer | null> {
  const page = findPage(e.command)
  if (page === undefined) return null
  const { command, words, alone, short = {} } = page
  if (words !== null) {
    const answer = await answerTyped($, makeRegistry($), short[e.args.trim()] ?? e.args, e.origin.kind, run, { command, words })
    const isMisread = alone !== undefined && answer.exitCode === exitCodes.malformed
    const text = isMisread ? `${answer.text} ${alone}` : answer.text
    const follows = isFromPerson(e.origin.kind) ? await followTyped($, operationTyped($, e), answer.exitCode, run) : []
    return { ...answer, text: [text, ...follows].join('\n\n') }
  }

  await setOffered($, true)
  const name = e.command.slice('orchestra:'.length)
  if (name === 'start') await $.state.set({ plugin: 'orchestra', key: 'startOrigin' }, e.origin.kind)
  if ((name === 'start' || name === 'setup') && (await countsAsTyped($, e.origin.kind, name))) {
    await noteStart($, name)
  }
  return null
}

/**
 * What the program does once it has answered a command of the person's, since no turn of Claude's follows one, and what
 * stands behind the answer. No command but `back` ends an absence, and Claude Code raises no `prompt.submit` for one that is
 * answered here (docs/platform.md, "A line beside a prompt"), so the answer itself says that they still count as away.
 */
async function followTyped(
  $: EngineInterface,
  operation: string | null,
  exitCode: Answer['exitCode'],
  run: Run,
): Promise<readonly string[]> {
  const ask = { event: 'command.run', signal: run.signal }
  const hasRun = exitCode === exitCodes.ran
  if (operation === 'away' || operation === 'back') {
    if (hasRun) await orFault($, ask, awaySteps.sendDue, () => sendDue($, run))
    return []
  }
  const look = operation === 'estimate' && hasRun ? await orFault($, ask, estimateSteps.look, () => noteEstimateTyped($, run)) : null
  // The state is asked before any file, so that a plain chat costs none.
  const isHeld = (await workToLose($)) !== null
  const away = isHeld ? await orFault($, ask, awaySteps.read, async () => readAway($, await makeScope($, run))) : null
  return [...(look === null ? [] : [look]), ...(away === null ? [] : [awayTexts.stillAway(away.since)])]
}
