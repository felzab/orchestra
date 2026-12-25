// The command pages a person types. Most are answered by the program itself, without calling a model.
import type { CommandRunInput, EngineInterface } from 'claude-code'
import { isFromPerson } from '../core/holder.ts'
import type { Answer } from '../core/types.ts'
import { countsAsTyped, noteStart } from '../io/holder.ts'
import { answerTyped, type Run } from '../ops/do.ts'
import { exitCodes, findOperation, makeRegistry } from '../ops/registry.ts'
import { awaySteps } from '../text/away.ts'
import { savingsSteps } from '../text/savings.ts'
import { stopTexts } from '../text/stop.ts'
import { endAway } from './away.ts'
import { workToLose } from './holder.ts'
import { setOffered } from './offer.ts'
import { makeScope } from './session.ts'
import { noteEstimateTyped } from './turn-end.ts'
import { askPart } from './turn.ts'

interface Page {
  /** The prefixed name, which Claude Code gives however the command was typed. */
  readonly command: string
  /** The words of `/orchestra:do` the page stands for, before what is typed; `null` for one a model reads and acts on. */
  readonly words: string | null
  /** For a page that is typed alone, what ends the answer where words typed after it could not be read. */
  readonly alone?: string
  /** What a word stands for that is typed behind the page and nothing else. */
  readonly short?: Readonly<Record<string, string>>
}

/** Every command page. */
const pages: readonly Page[] = [
  { command: 'orchestra:do', words: '' },
  { command: 'orchestra:status', words: 'status ', short: { full: 'full=true' } },
  { command: 'orchestra:stop', words: 'stop ', alone: stopTexts.typeStopAlone },
  { command: 'orchestra:switch', words: 'stop finish=true ', alone: stopTexts.typeSwitchAlone },
  { command: 'orchestra:estimate', words: 'estimate ' },
  { command: 'orchestra:remove', words: 'remove ' },
  { command: 'orchestra:start', words: null },
  { command: 'orchestra:setup', words: null },
  { command: 'orchestra:away', words: null },
  { command: 'orchestra:gaps', words: null },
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

/**
 * The program's answer, or `null` for a page that goes on to a model, which then finds orchestra's tools. A person who
 * was away is back by a command they typed, but for `away` itself. Claude Code raises no `prompt.submit` for one that is
 * answered here (docs/platform.md, "A line beside a prompt"), so being away ends here, before the command can put a dialog. A page for a model
 * raises it next.
 */
export async function answerCommand($: EngineInterface, e: CommandRunInput, run: Run): Promise<Answer | null> {
  const page = findPage(e.command)
  if (page === undefined) return null
  const { command, words, alone, short = {} } = page
  if (words !== null) {
    const isBack = isFromPerson(e.origin.kind) && operationTyped($, e) !== 'away'
    const back = isBack ? await comeBack($, run) : null
    const answer = await answerTyped($, makeRegistry($), short[e.args.trim()] ?? e.args, e.origin.kind, run, { command, words })
    const isLooked = answer.exitCode === exitCodes.ran && isFromPerson(e.origin.kind) && operationTyped($, e) === 'estimate'
    const look = isLooked
      ? await askPart($, { event: 'command.run', signal: run.signal }, savingsSteps.noteTyped, () => noteEstimateTyped($, run))
      : null
    const isMisread = alone !== undefined && answer.exitCode === exitCodes.malformed
    const said = look === null ? answer.text : `${answer.text}\n\n${look}`
    const text = isMisread ? `${answer.text} ${alone}` : said
    // Claude Code writes "orchestra: " in front of the answer, in whose line a heading would be none.
    const opening = back ?? (/^#+ /.test(text) ? '' : null)
    return { ...answer, text: opening === null ? text : `${opening}\n\n${text}` }
  }

  await setOffered($, true)
  const name = e.command.slice('orchestra:'.length)
  if (name === 'start') {
    await $.state.set({ plugin: 'orchestra', key: 'startOrigin' }, e.origin.kind)
    await $.state.set({ plugin: 'orchestra', key: 'hasReplied' }, false)
  }
  if ((name === 'start' || name === 'setup') && (await countsAsTyped($, e.origin.kind, name))) {
    await noteStart($, name)
  }
  return null
}

/** What waited for a person who was away, or `null`. Where it breaks, that is one fault and the command runs all the same. */
async function comeBack($: EngineInterface, run: Run): Promise<string | null> {
  // The state is asked before any file, so that a plain chat costs none.
  if ((await workToLose($)) === null) return null
  return askPart($, { event: 'command.run', signal: run.signal }, awaySteps.endAway, async () => {
    const scope = await makeScope($, run)
    run.know(scope)
    return endAway($, scope, true)
  })
}
