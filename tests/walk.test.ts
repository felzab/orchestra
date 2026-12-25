// Sessions that nobody thought up beforehand: what keeps each from ending is done as it is said, until it ends.
import { expect, test } from 'claude-code/testing'
import { loadLimit } from './engine.ts'
import { firstFailure } from './walk.ts'

// Each of these seeds came into a state of its own where an answer once led in a circle or hid what nobody had read. A walk
// that fails is printed with the fewest of its steps that do, and a new state is kept here by its seed.
const seeds = {
  'that builds': [1427, 2247, 573, 31868, 12139, 5758, 2208, 4823, 4433],
  'that reviews': [897, 1158, 1329, 2069, 508, 2722, 568, 2928, 3775, 2014, 50395, 11972, 64117, 73892, 81826, 123109, 29713, 36044, 203507, 210490, 295901, 492032],
  'whose result is in no commit': [1304, 2896, 649],
}
// In these what is small is left on two parts, on the one part there is, where a part not yet begun builds on it, and in a
// result in no commit, and is mended together.
const small = { 'that builds': [1630, 74, 10078], 'whose result is in no commit': [1902], 'that reviews': [34] }
// In these the requirements are read first: by one who breaks off or is sent back, by nobody since the reading was left out,
// and with points that are settled, asked or given to a part.
const reading = { 'that builds after its requirements were read': [1, 2, 3, 4, 15, 19] }
// Here a landing is held by a small finding, since a part not yet begun changes the same file.
const both = { 'that builds after its requirements were read': [5159] }
for (const [all, hasSmall, hasReading] of [[seeds, false, false], [small, true, false], [reading, false, true], [both, true, true]] as const) {
  for (const [name, own] of Object.entries(all)) {
    // One test for each, so that each has its own time. Some take three seconds alone, and more on a busy computer.
    for (const seed of own) {
      test(`a session ${name} ends by the calls its answers name, and none hides what nobody read, by the seed ${String(seed)}${hasSmall ? ', with small findings' : ''}`, { timeoutMs: loadLimit }, async () => {
        expect(await firstFailure([seed], hasSmall, hasReading)).toBeNull()
      })
    }
  }
}
