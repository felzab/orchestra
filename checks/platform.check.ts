// Holds that each link of `docs/platform.md` within the page and into the repository leads somewhere, since nobody sees a
// dead one by reading.

import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { test } from 'node:test'

const page = readFileSync(new URL('../docs/platform.md', import.meta.url), 'utf8')

test('each link within the page and into the tree leads somewhere', () => {
  // GitHub's own way from a heading to its anchor.
  const anchor = (heading: string) =>
    '#' +
    heading
      .trim()
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s_-]/gu, '')
      .replace(/\s/g, '-')
  const anchors = new Set([...page.matchAll(/^#+ (.*)$/gm)].map(([, heading = '']) => anchor(heading)))
  const targets = [...page.matchAll(/\]\((?!https?:)([^)]+)\)/g)].map(([, target = '']) => target)
  const lost = targets.filter((target) =>
    target.startsWith('#') ? !anchors.has(target) : !existsSync(new URL(target, new URL('../docs/', import.meta.url))),
  )
  assert.deepEqual(lost, [])
})
