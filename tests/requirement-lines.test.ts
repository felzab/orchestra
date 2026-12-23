import { expect, test } from 'claude-code/testing'
import { readRequirementLine, writeRequirementLine } from '../mod/core/requirement-lines.ts'

test('a line gives its parts and is written as it stood, and one without a source and a proof is no requirement', () => {
  const tea = {
    id: 'REQ-4',
    statement: 'The shop sells tea.',
    source: 'sentence 1, derived: R4, part 2',
    kind: 'test',
    proof: 'a cup is sold · at 2',
    needs: ['REQ-1', 'REQ-12'],
  }
  const plain = '- The shop sells tea. · source: sentence 1 · proof: look: no command can tell'
  const half = { ...tea, id: null, statement: 'Half a line', needs: [] }
  const cases: readonly (readonly [string, object | null])[] = [
    [
      '- REQ-4 · The shop sells tea. · source: sentence 1, derived: R4, part 2 · proof: test: a cup is sold · at 2 · needs: REQ-1, REQ-12',
      tea,
    ],
    [plain, { ...tea, id: null, source: 'sentence 1', kind: 'look', proof: 'no command can tell', needs: [] }],
    // The words of a part within the statement, and a proof that names no kind.
    [
      '- Say · source: and · proof: aloud, proof: none · source: ruling 2 · proof: by hand',
      {
        ...{ id: null, statement: 'Say · source: and · proof: aloud, proof: none', source: 'ruling 2' },
        ...{ kind: null, proof: 'by hand', needs: [] },
      },
    ],
    ['- Half a line · source: ruling 2', { ...half, source: 'ruling 2', kind: null, proof: null }],
    ['- Half a line · proof: command: exit 0', { ...half, source: null, kind: 'command', proof: 'exit 0' }],
    ['- REQ-4 · Tea grows in the hills.', null],
    ['  - Tea · source: ruling 2 · proof: test: it is', null],
    ['## Tea · source: ruling 2', null],
  ]
  for (const [line, parts] of cases) {
    const read = readRequirementLine(line)
    expect([line, read]).toEqual([line, parts])
    if (read !== null) expect(writeRequirementLine(read)).toBe(line)
  }
})
