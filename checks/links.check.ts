// Holds that each link of a document into the repository leads somewhere, to a heading too, and that each file a page sends
// Claude to is there. Of the documents for whoever works on orchestra it holds each path in backticks as well, since they
// name most files so. Nobody sees a dead one by reading.

import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { test } from 'node:test'

const root = new URL('../', import.meta.url)
const pages = execFileSync('git', ['ls-files', '-z', '*.md'], { cwd: root, encoding: 'utf8' }).split('\0').slice(0, -1)
const forContributors = /^(CONTRIBUTING\.md|\.claude\/|evals\/README\.md)/
/** This page names besides what lies in a person's project, so only a path into a folder of code counts there. */
const onClaudeCode = 'docs/platform.md'

const found = (text: string, pattern: RegExp) => [...text.matchAll(pattern)].map(([, target = '']) => target)

/** The anchors of a page, by GitHub's own way from a heading to one. */
const anchorsOf = (page: URL) =>
  found(readFileSync(page, 'utf8'), /^#+ (.*)$/gm).map((heading) =>
    heading
      .trim()
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s_-]/gu, '')
      .replace(/\s/g, '-'),
  )

function leadsSomewhere(target: string, from: URL): boolean {
  const [path = '', heading] = target.split('#')
  const page = path === '' ? from : new URL(path, from)
  return existsSync(page) && (heading === undefined || anchorsOf(page).includes(heading))
}

test('each link and each path in the documents leads somewhere', () => {
  const lost = pages.flatMap((path) => {
    const page = new URL(path, root)
    const text = readFileSync(page, 'utf8')
    const links = found(text, /\]\((?!https?:)([^)]+)\)/g).filter((target) => !leadsSomewhere(target, page))
    const sent = found(text, /\$\{CLAUDE_PLUGIN_ROOT\}\/([\w./-]*\w)/g)
    // Git ignores the folder of the types, so a fresh clone has none.
    const named = forContributors.test(path) ? found(text, /`(?!\.claude-plugin\/types\/)([\w.-]+\/[\w./-]*)(?=[` ])/g) : []
    if (path === onClaudeCode) named.push(...found(text, /`((?:mod|types|tests|checks|scripts)\/[\w./-]*)`/g))
    const dead = [...sent, ...named].filter((target) => !leadsSomewhere(target, root))
    return [...links, ...dead].map((target) => `${path}: ${target}`)
  })
  assert.deepEqual(lost, [])
})
