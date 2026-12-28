// What `begin` says of what earlier works left behind.
import { type Left, unlandedTexts } from './unlanded-section.ts'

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

  /** For the model, before the lines of `copy`. */
  copies:
    'Agents of works that have ended left something in their copies of the project that nobody brought in. Tell the person in one ' +
    'sentence which there are and how old. Each stays until they say that you delete it; then remove the copy, where one is ' +
    'named, and its Git branch with Git:',
  copy: (work: string, left: Left): string => `${unlandedTexts.line(left)}, left by the work ${JSON.stringify(work)}`,
}
