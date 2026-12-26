// Sessions that nobody thought up beforehand: what keeps each from ending is done as it is said, until it ends.
import { expect, test } from 'claude-code/testing'
import { loadLimit } from './engine.ts'
import { firstFailure } from './walk.ts'

// Each of these seeds is the only thing that fails without a clause of who has to read what, named beside it. A walk that fails
// is printed with the fewest of its steps that do. A new seed is kept where no other test sees what it found.
const seeds = {
  'that builds': [
    4433, // A finding that a reading took off its item is asked about by the order that names it.
    4823, // Nobody waits for one who was sent back and has read a fix since.
    3882, // What an item was given behind its reading is read, though the same commit was read before.
  ],
  'that reviews': [
    14236, // A part that was cut anew can hold files that its reader was not given, and a closed stage waits for nobody.
    326675, // A part that its author changed since is read again, also where a reader of it fell out.
    153940, // Who read a part that takes in another has read that one, and what a reader left is given out again.
    102624, // A range cut anew as one part asks for no reading of its whole, and one goes whose parts are all read as those of another.
    308608, // Of two changes that begin at one commit, who reads the one has not read the other.
    2493428, // Of two ranges the one that holds the other is the newer, whichever was asked for last.
  ],
}
// No clause hangs on these alone. They play what the seeds above never come to, so that the walk still knows the answers there:
// what is small and is refused as a message, a result in no commit, and requirements that are read first.
const small = { 'that builds': [2812], 'whose result is in no commit': [1902] }
const both = { 'that builds after its requirements were read': [5159] }
// One reader answers for what others found in a repair too, and nothing is closed without an answer.
const many = { 'whose repairs mend what several found': [9] }
// Of a short repair that nobody has to read the handback says so.
// Whoever reads the whole reads what a reading that was sent back held.
const alone = { 'that builds one part': [4, 7001165] }
// A new agent reads each repair in place of whoever found something in it, one who read it and one who tried it out. Without the reports of these two the landing is refused.
const long = { 'whose repairs new agents read': [67] }
for (const [all, hasSmall, hasReading, hasMany, isAlone, isLong] of [
  [seeds, false, false, false, false, false],
  [small, true, false, false, false, false],
  [both, true, true, false, false, false],
  [many, true, false, true, false, false],
  [alone, true, false, false, true, false],
  [long, true, false, true, false, true],
] as const) {
  for (const [name, own] of Object.entries(all)) {
    // One test for each, so that each has its own time. Some take a second alone, and more on a busy computer.
    for (const seed of own) {
      test(`a session ${name} ends by the calls its answers name, and none hides what nobody read, by the seed ${String(seed)}${hasSmall ? ', with small findings' : ''}`, { timeoutMs: loadLimit }, async () => {
        expect(await firstFailure([seed], hasSmall, hasReading, hasMany, isAlone, isLong)).toBeNull()
      })
    }
  }
}
