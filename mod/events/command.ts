// The command pages a person types. The program answers `status`, `stop`, `away` and `back`; the others go to Claude.
import type { CommandRunInput, EngineInterface } from 'claude-code'
import type { Answer } from '../core/types.ts'
import { orFault } from '../io/fault.ts'
import { setOffered } from '../io/offered.ts'
import { comeBack, leave } from '../ops/away.ts'
import { status } from '../ops/status.ts'
import { stop } from '../ops/stop.ts'
import { commandTexts } from '../text/command.ts'
import { noteWords } from './answers.ts'

/** As a program at a shell ends: 1 where it could not do it, and 2 where it was called wrongly. */
export interface Ended {
  readonly text: string
  readonly exitCode: 0 | 1 | 2
}

/** Whether the program answers a command itself, so that nothing stands beneath the hook. */
export const isAnswered = (command: string): boolean => /^orchestra:(?:status|stop|away|back)$/.test(command)

/** What a start changes in its conversation, before Claude reads it. */
export async function noteStart($: EngineInterface, { kind }: CommandRunInput['origin']): Promise<void> {
  await setOffered($, true)
  await $.state.set({ plugin: 'orchestra', key: 'isScripted' }, kind !== 'composer' && kind !== 'bridge')
  // `begin` says by itself which other conversation goes on with the work.
  await $.state.set({ plugin: 'orchestra', key: 'isReplaced' }, true)
}

/** The program's answer, or `null` for a page that goes on to Claude, which then finds orchestra's tools. */
export async function answerCommand($: EngineInterface, { command, args, origin }: CommandRunInput): Promise<Ended | null> {
  if (!isAnswered(command)) {
    if (command === 'orchestra:start') await noteStart($, origin)
    else if (/^orchestra:(?:setup|issue)$/.test(command)) await setOffered($, true)
    return null
  }
  const word = args.trim()
  if (command === 'orchestra:stop') {
    if (word !== '' && word !== 'finish') return { text: commandTexts.finishAlone, exitCode: 2 }
    return endedBy(await stop($, word === 'finish'))
  }
  if (command === 'orchestra:status') return endedBy(await status($))
  // Such a command raises no `prompt.submit`, at which the person's words are written down.
  if (word !== '') await orFault($, { event: 'command.run' }, () => noteWords($, { text: word, origin, wait: false }))
  return endedBy(await (command === 'orchestra:away' ? leave($, undefined, word) : comeBack($, undefined, word)))
}

const endedBy = ({ isDone, text }: Answer): Ended => ({ text, exitCode: isDone ? 0 : 1 })
