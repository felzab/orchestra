import { expect, test } from 'claude-code/testing'
import { reportFile, reportPage, workFile, workFolder } from '../mod/core/paths.ts'
import type { Scope } from '../mod/core/types.ts'
import { renderReport } from '../mod/core/report.ts'
import { findUnreadable } from '../mod/io/health.ts'
import { reportTexts } from '../mod/text/report.ts'
import { makeEngine } from './engine.ts'

const answer = { name: 'CHECK', round: 3, at: '2026-01-02T05:06:07+00:00' }
/** The page of an answer, without the lines above it. */
const pageOf = (unstructured: string): string => {
  const head = `${reportTexts.title('CHECK', 3)}\n\n${reportTexts.filed(answer.at)}\n\n`
  const page = renderReport({ ...answer, unstructured })
  expect(page).toStartWith(head)
  return page.slice(head.length)
}

test('an answer of several lines stands as paragraphs, and no line of it opens a block', () => {
  const openers = ['# a', '- b', '+ c', '* d', '> e', '= f', '| g |', ': h', '[i]: /j', '___', '```k', '~~~l', '1. m', '2) n']
  const escaped = [...openers.slice(0, -2).map((line) => `\\${line}`), '1\\. m', '2\\) n']
  expect(pageOf(`Opening words.\n${openers.join('\n')}\n\n   A second paragraph.`)).toBe(
    ['Opening words.', ...escaped, '', 'A second paragraph.', ''].join('\n'),
  )
})

test('an answer holding raw HTML, and one of one line that could open a block, stand whole in a fence', () => {
  // A browser reads what follows such a tag as the tag's own text (CommonMark 0.31.2, section 6.6).
  const html = 'The banner works.\nIt injects a <style> block:\n```\n<style>\n```'
  expect(pageOf(html)).toBe(`\`\`\`\`\n${html}\n\`\`\`\`\n`)
  // Three backticks open a fence, and one or two a code span (section 4.5).
  expect(pageOf('```js is no code span')).toBe('````\n```js is no code span\n````\n')
  for (const text of ['`git worktree list` shows the tree', '``a ` b`` holds a backtick', 'It holds.']) expect(pageOf(text)).toBe(`${text}\n`)
})

test('Health names a damaged answer, and passes over a sound one and its page', async () => {
  const roots = { data: '/data/orchestra', cache: '/cache/orchestra' }
  const scope: Scope = {
    place: { conversation: 'this-conversation', workspace: '/home/me/shop', workspaceKey: '0123456789abcdef', roots },
    signal: new AbortController().signal,
    patience: { msLeft: 0 },
    whatBars: () => Promise.resolve(null),
  }
  const shop = workFolder(roots, 'shop')
  const work = {
    ...{ format: 1, name: 'shop', kind: 'build', workspace: '/home/me/shop', remote: null, pluginVersion: '1.0.0' },
    ...{ createdAt: '2026-01-02T03:04:05+00:00', confirmed: null, end: null },
    sessions: [{ number: 1, name: 'shop-1', branch: null, base: null, conversations: [], start: '2026-01-02T03:04:05+00:00', end: null, way: 'simple', wayReason: null, stoppedAt: null }],
  }
  const sound = { ...answer, unstructured: 'It holds.' }
  const damaged = reportFile(shop, 'CHECK-2', 1)
  const files = {
    [workFile(shop)]: JSON.stringify(work),
    [reportFile(shop, 'CHECK', 3)]: JSON.stringify(sound),
    [reportPage(shop, 'CHECK', 3)]: renderReport(sound),
    [damaged]: '{',
  }
  const unreadable = await findUnreadable(makeEngine({ files }).$, scope)
  expect(unreadable.map(({ path }) => path)).toEqual([damaged])
})
