// Fetches Claude Code's own type declarations, which the type check and the linter read, for the release that
// scripts/claude.ts runs, or for the lowest one the plugin runs on where that finds none. The file goes where Claude Code
// writes its own copy, with its tag beside it, so that a second run fetches nothing.

import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { setTimeout } from 'node:timers/promises'

const folder = new URL('../.claude-plugin/types/claude-code/', import.meta.url)
const declarations = new URL('index.d.ts', folder)
const tagFile = new URL('tag.txt', folder)

function release(): string {
  try {
    const argv = [join(import.meta.dirname, 'claude.ts'), '--version']
    return version(execFileSync(process.execPath, argv, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }))
  } catch {
    const manifest = readFileSync(new URL('../.claude-plugin/plugin.json', import.meta.url), 'utf8')
    const lowest = version((JSON.parse(manifest) as { engines: { 'claude-code': string } }).engines['claude-code'])
    console.error(`scripts/declarations.ts: no Claude Code runs here, so the types are those of ${lowest}, the lowest release orchestra runs on`)
    return lowest
  }
}

function version(text: string): string {
  const found = /\d+\.\d+\.\d+/.exec(text)
  if (!found) throw new Error(`No version in "${text}"`)
  return found[0]
}

async function ask(address: string): Promise<{ readonly status: number; readonly text: string }> {
  const response = await fetch(address)
  return { status: response.status, text: await response.text() }
}

/** Asks again after so many seconds where the server or the line failed, which mostly passes. */
async function askPatiently(address: string): ReturnType<typeof ask> {
  for (const seconds of [1, 2, 4, 8]) {
    const answer = await ask(address).catch(() => null)
    if (answer !== null && answer.status !== 429 && answer.status < 500) return answer
    await setTimeout(seconds * 1000)
  }
  return ask(address)
}

const tag = `v${release()}`
const isThere = existsSync(declarations) && existsSync(tagFile) && readFileSync(tagFile, 'utf8') === tag
if (!isThere) {
  const address = `https://raw.githubusercontent.com/anthropics/claude-code/${tag}/mods/types/claude-code.d.ts`
  const { status, text } = await askPatiently(address)
  if (status === 404) {
    throw new Error(`GitHub does not have Claude Code ${tag} yet, which npm can have some hours before it: run this again later (${address} answered 404)`)
  }
  if (status !== 200) throw new Error(`${address} answered ${String(status)}`)
  mkdirSync(folder, { recursive: true })
  writeFileSync(declarations, text)
  // Last, so that a run cut short is made again.
  writeFileSync(tagFile, tag)
}
