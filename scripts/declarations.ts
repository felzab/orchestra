// Fetches Claude Code's own type declarations, which the type check and the linter read, for the release
// `claude --version` prints, or for the lowest one the plugin runs on where there is no `claude`. The file goes where
// Claude Code writes its own copy, with its tag beside it, so that a second run fetches nothing.

import { execSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'

const folder = new URL('../.claude-plugin/types/claude-code/', import.meta.url)
const declarations = new URL('index.d.ts', folder)
const tagFile = new URL('tag.txt', folder)

function release(): string {
  try {
    // Through a shell, since npm installs `claude` on Windows as a script, which only a shell finds.
    const printed = execSync('claude --version', {
      encoding: 'utf8',
      env: { ...process.env, DISABLE_AUTOUPDATER: '1' },
      stdio: ['ignore', 'pipe', 'ignore'],
    })
    return version(printed)
  } catch {
    const manifest = readFileSync(new URL('../.claude-plugin/plugin.json', import.meta.url), 'utf8')
    return version((JSON.parse(manifest) as { engines: { 'claude-code': string } }).engines['claude-code'])
  }
}

function version(text: string): string {
  const found = /\d+\.\d+\.\d+/.exec(text)
  if (!found) throw new Error(`No version in "${text}"`)
  return found[0]
}

const tag = `v${release()}`
const isThere = existsSync(declarations) && existsSync(tagFile) && readFileSync(tagFile, 'utf8') === tag
if (!isThere) {
  const address = `https://raw.githubusercontent.com/anthropics/claude-code/${tag}/mods/types/claude-code.d.ts`
  const response = await fetch(address)
  if (!response.ok) throw new Error(`${address} answered ${String(response.status)}`)
  const text = await response.text()
  mkdirSync(folder, { recursive: true })
  writeFileSync(declarations, text)
  // Last, so that a run cut short is made again.
  writeFileSync(tagFile, tag)
}
