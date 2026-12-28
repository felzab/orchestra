// What `begin` says of what earlier sessions and works left behind.
import { asOneLine } from '../core/one-line.ts'
import { type Left, unlandedTexts } from './unlanded-section.ts'

/** An agent's work that nobody landed or discarded, as the person is asked about it. */
export interface Asked extends Left {
  /** The work of the agent where that one has ended, or `null` for the work that is gone on with. */
  readonly endedWork: string | null
  readonly mayLand: boolean
}

export const startLeftTexts = {
  waits:
    'Still open in this project, left by works that have ended. Once one is done or answered, close it with `settle` by ' +
    'its name:',

  /** For the model, before what ended works left as it is. No program knows by then what the new wish is about. */
  letStand:
    'Ended works left these as they are, so nobody has to do anything about them. Say nothing of them to the person, but for one ' +
    'that names a file the new wish is about. "You" in these lines is the person:',
  manyLetStand: (count: number): string =>
    `Ended works left ${String(count)} things as they are, so nobody has to do anything about them. Say nothing of them to the person, but for one ` +
    'that names a file the new wish is about: `status` lists them all.',

  /** For the model, before the lines of `asked`. */
  ask:
    'Nobody merged or discarded what these agents left in sessions that have ended. Ask the person once through ' +
    'the ask tool what is to become of each, the oldest first as they stand here, and about four at most: the ' +
    'next start asks about the rest. Say in each question in plain words what the agent was to make, which its order in ' +
    "briefs/ in the folder of its work says, that discarded work stays in Git for some days and is then deleted, and that " +
    'a kept copy stays on the computer until somebody removes it. Right after "open", which each call needs, carry every ' +
    'answer out by the call that stands beside it:',
  /** Where works wait and none was taken yet: the call that takes one lists what is to be asked then. */
  onceTaken:
    'If the person takes up one of the unfinished works named above, ask about none of these now: the answer to that ' +
    'call of "begin" says which to ask about.',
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
