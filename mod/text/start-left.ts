// What `begin` says of what earlier sessions and works left behind.
import { asOneLine } from '../core/order.ts'
import { type Left, unlandedTexts } from './unlanded-section.ts'

/** An agent's work that nobody landed or discarded, as the person is asked about it. */
export interface Asked extends Left {
  /** The work of the agent where that one has ended, or `null` for the work that is gone on with. */
  readonly endedWork: string | null
  readonly mayLand: boolean
}

export const startLeftTexts = {
  waits: 'Still open in this project, left by works that have ended:',

  /** For the model, before the lines of `asked`. */
  ask:
    'Nobody merged or discarded what these agents left in sessions that have ended. Ask the person once through ' +
    'the ask tool what is to become of each, the oldest first as they stand here, and about four at most: the ' +
    'next start asks about the rest. Right after "open", which each call needs, carry every answer out by the call that ' +
    'stands beside it:',
  /** Where a work waits whose session has not ended, and none was taken yet. */
  notBesideOpen: 'If this start goes on with a session that has not ended, ask about none of them.',
  asked: ({ endedWork, mayLand, ...left }: Asked): string => {
    const agent = `agent=${asOneLine(left.agent)}${endedWork === null ? '' : ` work=${asOneLine(endedWork)}`}`
    const ways = [
      ...(mayLand ? [`merge it (land ${agent})`] : []),
      `discard it (discard ${agent} reason=<why>)`,
      `keep it as it is (discard ${agent} keep=true)`,
    ]
    const of = endedWork === null ? '' : `Of the work "${asOneLine(endedWork)}", which has ended. `
    return `${unlandedTexts.line(left)}\n  ${of}Answers: ${ways.join(', ')}`
  },
}
