import { expect, test } from 'claude-code/testing'
import { admittedPlaces, type PlacesFor } from '../mod/core/places.ts'

const pad = 'C:/Users/ada/AppData/Local/Temp/claude/s/1234/scratchpad'
const slashed = String.raw`C:\Users\ada\AppData\Local\Temp\claude\s\1234\scratchpad`
const inWsl = '/tmp/claude/s/1234/scratchpad'
const scratch = 'C:/Users/ada/.cache/orchestra/shop/shop-1/scratch/S1-BUILD'
const tree = 'C:/code/shop/.claude/worktrees/agent-a1'

const placesOf = (type: PlacesFor['type'], path: string | null, session: PlacesFor['session']) =>
  admittedPlaces({ type, tree: path === null ? null : { path }, scratch, session })

test("an agent may write in its tree, its scratch folder and the session's scratchpad, and in nothing above them", () => {
  expect(placesOf('writer', tree, { scratchpadDir: pad, platform: 'windows' })).toEqual([
    { kind: 'tree', path: tree },
    { kind: 'scratch', path: scratch },
    { kind: 'scratchpad', path: pad },
  ])
  expect(placesOf('runner', null, { platform: 'windows' })).toEqual([{ kind: 'scratch', path: scratch }])
})

test('a reviewer, which holds no tool that writes, has no place', () => {
  expect(placesOf('reviewer', null, { scratchpadDir: pad, platform: 'windows' })).toEqual([])
})

test('a scratchpad is on the list only where its path is absolute on the system, since any other names no folder', () => {
  const given = [
    ['windows', slashed, true],
    ['windows', '', false],
    ['windows', 'claude/s/1234/scratchpad', false],
    ['windows', inWsl, false],
    ['wsl', inWsl, true],
    ['wsl', '', false],
  ] as const
  for (const [platform, scratchpadDir, isListed] of given) {
    const paths = placesOf('writer', null, { scratchpadDir, platform }).map((place) => place.path)
    expect(paths).toEqual(isListed ? [scratch, scratchpadDir] : [scratch])
  }
})
