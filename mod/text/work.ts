// What `begin` and `open` say.
import type { Level } from '../core/work.ts'

export const workTexts = {
  noneWaits: 'No work waits in this folder.',
  nothingFirst: 'Nothing has to be settled before a new work here.',
  waits: (name: string, workedAt: string): string =>
    `The work "${name}" waits here, last worked on at ${workedAt}. To go on with it, call open with "${name}" in work.`,
  leftToDo: (name: string, words: string): string => `The work "${name}" left something for the person to do, so say it once: ${words}`,
  nextStage: (name: string, stage: string): string => `The next stage of "${name}" builds this: ${stage} It begins with open and "${name}" in work.`,
  needsGit: 'This folder has no Git history. Ask the person for their yes to it, and open then sets it up.',

  opened: (name: string, level: Level): string =>
    `The work "${name}" is open${level === 'unchecked' ? ', and nobody checks it' : `, at the level ${level}`}.`,
  goesOn: (name: string): string => `The work "${name}" goes on in this conversation.`,
  wishTaken: (name: string): string => `The work "${name}" takes the wish in, and its check covers it.`,
  answers: (path: string): string => `What the person says is written down by itself in ${path}.`,
}
