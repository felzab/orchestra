// Holds the words of the program's sentences, the guide pages and the command pages, and keeps every sentence a person
// reads where these rules see it.
//
// Run from the repository's root: node --test "checks/**/*.check.ts"

import assert from 'node:assert/strict'
import { globSync, readFileSync } from 'node:fs'
import { test } from 'node:test'
import ts from 'typescript'

const root = new URL('../', import.meta.url)

/** Orchestra 0.5.3's names for what 1.0 calls otherwise or has no more. */
const droppedWords = ['auditor', 'driver', 'verifier', 'programme', 'handoff', 'starter', 'lens']
const dropped = new RegExp(`\\b(${droppedWords.join('|')})(s|es)?\\b`, 'i')

interface Text {
  /** The file and the line, as `mod/index.ts:4`. */
  readonly place: string
  readonly text: string
}

const find = (pattern: string) =>
  globSync(pattern, { cwd: root })
    .map((path) => path.replaceAll('\\', '/'))
    .sort()
const read = (path: string) => readFileSync(new URL(path, root), 'utf8')

/**
 * Whether a field holds sentences that stay beside what they describe: `summary` and `byHand` of an operation, and the
 * `title` and `description` of a schema. Its neighbours tell it from a field of the same name, as an option of a dialog
 * has one. A schema may take its type from another by a spread.
 */
function isSentenceField(node: ts.Node): boolean {
  if (!ts.isPropertyAssignment(node)) return false
  const name = node.name.getText()
  const neighbours = node.parent.properties
  const has = (...fields: string[]) => neighbours.some((other) => fields.includes(other.name?.getText() ?? ''))
  if (['summary', 'byHand'].includes(name)) return has('handler')
  if (!['title', 'description'].includes(name)) return false
  return has('type', 'enum', 'anyOf') || neighbours.some(ts.isSpreadAssignment)
}

/** A fault's text, which nobody is shown. An error of the mod's own may be a refusal, so its text counts. */
const isFault = (node: ts.Node) =>
  ts.isNewExpression(node) && ['Error', 'TypeError', 'RangeError'].includes(node.expression.getText())

const sentences: Text[] = []
const others: Text[] = []

for (const path of find('mod/**/*.ts')) {
  const source = ts.createSourceFile(path, read(path), ts.ScriptTarget.Latest, true)
  const visit = (node: ts.Node, isSentence: boolean) => {
    if (isFault(node)) return
    const place = `${path}:${String(source.getLineAndCharacterOfPosition(node.getStart()).line + 1)}`
    const list = isSentence ? sentences : others
    if (ts.isStringLiteralLike(node)) list.push({ place, text: node.text })
    if (ts.isTemplateExpression(node)) {
      // Each value put in reads as `$`.
      const parts = [node.head, ...node.templateSpans.map((span) => span.literal)]
      list.push({ place, text: parts.map((part) => part.text).join('$') })
    }
    ts.forEachChild(node, (child) => {
      visit(child, isSentence || isSentenceField(node))
    })
  }
  visit(source, path.startsWith('mod/text/'))
}

const pageLines = find('{guide,skills}/**/*.md').flatMap((path) =>
  read(path)
    .split('\n')
    .map((text, index): Text => ({ place: `${path}:${String(index + 1)}`, text })),
)

test('no page and no sentence of the program has a word that 1.0 dropped', () => {
  const faults = [...sentences, ...pageLines].flatMap(({ place, text }) => {
    const word = dropped.exec(text)?.[0]
    return word === undefined ? [] : [`${place} says "${word}": use 1.0's word for it`]
  })
  assert.deepEqual(faults, [])
})

test('no page and no sentence of the program has an emoji', () => {
  const faults = [...sentences, ...pageLines]
    .filter(({ text }) => /\p{Extended_Pictographic}/u.test(text))
    .map(({ place }) => `${place} has an emoji: take it out`)
  assert.deepEqual(faults, [])
})

test('no sentence of the program has an exclamation mark', () => {
  const faults = sentences
    .filter(({ text }) => text.includes('!'))
    .map(({ place }) => `${place} has an exclamation mark: end the sentence with a full stop`)
  assert.deepEqual(faults, [])
})

test('each sentence a person reads stands in mod/text/', () => {
  // A word opens with a letter or a digit or is a value put in, so that no option or format of a command line counts.
  const faults = others
    .filter(({ text }) => (text.match(/(?<!\S)["'`(]*[\p{L}\p{N}$]/gu) ?? []).length >= 4)
    .map(({ place, text }) => `${place} holds a text of four words or more: move it to a file in mod/text/: ${text}`)
  assert.deepEqual(faults, [])
})
