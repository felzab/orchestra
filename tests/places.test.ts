import { expect, test } from 'claude-code/testing'
import { admittedPlaces } from '../mod/core/places.ts'

const temporary = 'C:/Users/ada/AppData/Local/Temp'
const scratchpadDir = `${temporary}/claude/s/1234/scratchpad`
const sessionFolder = 'C:/Users/ada/.cache/orchestra/shop/shop-1'
const scratch = `${sessionFolder}/scratch/S1-BUILD`
const otherScratch = `${sessionFolder}/scratch/S1-REVIEW-CODE`
const tree = 'C:/code/shop/.claude/worktrees/agent-a1'
const workspace = 'C:/code/shop'

const pathsOf = (places: ReturnType<typeof admittedPlaces>) => places.map(({ path }) => path)

test("a writer's list holds its tree, its scratch folder and the session's scratchpad, and nothing above them", () => {
  const places = admittedPlaces({ type: 'writer', tree: { path: tree }, scratch, session: { scratchpadDir } })
  expect(places).toEqual([
    { kind: 'tree', path: tree },
    { kind: 'scratch', path: scratch },
    { kind: 'scratchpad', path: scratchpadDir },
  ])
  expect(pathsOf(places)).not.toContain(temporary)
  expect(pathsOf(places)).not.toContain(otherScratch)
  expect(pathsOf(places)).not.toContain(`${sessionFolder}/scratch`)
})

test('where the session has no scratchpad, the list holds the tree and the scratch folder alone', () => {
  const places = admittedPlaces({ type: 'runner', tree: { path: tree }, scratch, session: {} })
  expect(places).toEqual([
    { kind: 'tree', path: tree },
    { kind: 'scratch', path: scratch },
  ])
})

test('a writer without a tree has its scratch folder and the scratchpad, and not the folder it works in', () => {
  const places = admittedPlaces({ type: 'writer', tree: null, scratch, session: { scratchpadDir } })
  expect(places).toEqual([
    { kind: 'scratch', path: scratch },
    { kind: 'scratchpad', path: scratchpadDir },
  ])
  expect(pathsOf(places)).not.toContain(workspace)
})

test('a reviewer, which holds no tool that writes, has no place', () => {
  expect(admittedPlaces({ type: 'reviewer', tree: null, scratch, session: { scratchpadDir } })).toEqual([])
})
