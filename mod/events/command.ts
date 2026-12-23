// The command pages a person types. Most are answered by the program itself, without calling a model.
import type { CommandRunInput, EngineInterface } from 'claude-code'
import type { Answer } from '../core/types.ts'
import { countsAsTyped, noteStart } from '../io/holder.ts'
import { answerTyped, type Run } from '../ops/do.ts'
import { exitCodes, findOperation, makeRegistry } from '../ops/registry.ts'
import { stopTexts } from '../text/stop.ts'
import { setOffered } from './offer.ts'

interface Page {
  /** The prefixed name, which Claude Code gives however the command was typed. */
  readonly command: string
  /** The words of `/orchestra:do` the page stands for, before what is typed; `null` for one a model reads and acts on. */
  readonly words: string | null
  /** For a page that is typed alone, what ends the answer where words typed after it could not be read. */
  readonly alone?: string
}

/** Every command page. */
const pages: readonly Page[] = [
  { command: 'orchestra:do', words: '' },
  { command: 'orchestra:status', words: 'status ' },
  { command: 'orchestra:stop', words: 'stop ', alone: stopTexts.typeStopAlone },
  { command: 'orchestra:switch', words: 'stop finish=true ', alone: stopTexts.typeSwitchAlone },
  { command: 'orchestra:remove', words: 'remove ' },
  { command: 'orchestra:start', words: null },
  { command: 'orchestra:setup', words: null },
  { command: 'orchestra:away', words: null },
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
  const { command, words, alone } = page
  if (words !== null) {
    const answer = await answerTyped($, makeRegistry($), e.args, e.origin.kind, run, { command, words })
    const isMisread = alone !== undefined && answer.exitCode === exitCodes.malformed
    return isMisread ? { ...answer, text: `${answer.text} ${alone}` } : answer
  }

  await setOffered($, true)
  const name = e.command.slice('orchestra:'.length)
  if (name === 'start') await $.state.set({ plugin: 'orchestra', key: 'startOrigin' }, e.origin.kind)
  if ((name === 'start' || name === 'setup') && (await countsAsTyped($, e.origin.kind, name))) {
    await noteStart($, name)
  }
  return null
}
