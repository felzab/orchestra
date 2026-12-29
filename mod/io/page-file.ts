// The file of a page: the pictures that go into it, the template it is made of, and its writing.
import type { EngineInterface } from 'claude-code'
import { isAbsoluteOn, pagesFolder } from '../core/paths.ts'
import { digestOf, randomHex } from '../core/time.ts'
import type { Call, JsonObject, Scope, Written } from '../core/types.ts'
import { pictureTexts } from '../text/page-file.ts'
import { verdictOnRead } from './file-rules.ts'
import { reach, writeText } from './store.ts'

const mebibyte = 1024 * 1024
/** The most Claude Code writes in one call. */
const mostWritten = 4 * mebibyte
/** What one call reads: a multiple of three, so that the pieces in Base64 join without a sign between them. */
const pieceRead = 3 * mebibyte

export interface Picture {
  readonly kind: 'picture'
  /** The SHA-256 of the file in hex, under which the page holds it once. */
  readonly digest: string
  /** The file as a `data:` address. */
  readonly address: string
}

/**
 * Reads a picture by its path, or says in a clause why it cannot stand on a page. A file that Claude Code would not let
 * Claude read without a question is not opened: a mod's own reading passes that by.
 */
export async function readPicture(
  $: EngineInterface,
  call: Call,
  path: string,
): Promise<Picture | { readonly kind: 'fault'; readonly why: string }> {
  const fault = (why: string) => ({ kind: 'fault', why }) as const
  const verdict = await verdictOnRead($, call, path)
  if (verdict !== 'allow') return fault(verdict === 'deny' ? pictureTexts.denied(path) : pictureTexts.asks(path))
  let data = ''
  for (let offset = 0; ; offset += pieceRead) {
    const piece = await reach($, path, $.fs.read(path, { as: 'bytes', offset, length: pieceRead }))
    if (piece.kind === 'missing') return fault(pictureTexts.missing(path))
    if (piece.kind === 'unreadable') return fault(pictureTexts.unread(path, piece.file.reason))
    data += piece.value.base64
    if (piece.value.base64.length < (pieceRead / 3) * 4) break
  }
  const signs = atob(data)
  const type = typeOf(signs)
  if (type === null) return fault(pictureTexts.noPicture(path))
  const bytes = Uint8Array.from(signs, (sign) => sign.charCodeAt(0))
  const digest = await digestOf(bytes)
  return { kind: 'picture', digest, address: `data:${type};base64,${data}` }
}

/** The type of a picture by its first bytes (https://mimesniff.spec.whatwg.org/#matching-an-image-type-pattern). */
function typeOf(signs: string): string | null {
  if (signs.startsWith('\x89PNG\r\n\x1a\n')) return 'image/png'
  if (signs.startsWith('\xff\xd8\xff')) return 'image/jpeg'
  return /^RIFF[^]{4}WEBPVP/.test(signs) ? 'image/webp' : null
}

const slot = '<script type="application/json" id="data">'

/**
 * The page with this data in it. As each `<` is escaped, no text in it can end the script or begin an element, and as it
 * goes in through a function, `replace` reads no `$&` in it. Claude Code publishes no file with the sign U+FFFD in it.
 */
export async function buildPage($: EngineInterface, data: JsonObject): Promise<string> {
  const template = await $.fs.read(`${$.plugin.root}/pages/decide.html`)
  const json = JSON.stringify(data).replaceAll('<', '\\u003c').replaceAll('\uFFFD', '\\ufffd')
  return template.replace(slot, () => slot + json)
}

/**
 * The folder of the session's pages: in the scratchpad Claude Code names, since the page tools publish a file from a
 * folder of the session's own alone (docs/platform.md, D44), and where it names none in the session's cache folder.
 */
export async function findPagesFolder($: EngineInterface, sessionFolder: string): Promise<string> {
  const { scratchpadDir, platform } = await $.session.info()
  if (scratchpadDir === undefined || !isAbsoluteOn(platform, scratchpadDir)) return pagesFolder(sessionFolder)
  return pagesFolder(platform === 'windows' ? scratchpadDir.replaceAll('\\', '/') : scratchpadDir)
}

/**
 * Writes a page, so that all of it stands under its name or nothing. `$.fs` writes no more than 4 MiB in one call and adds
 * to no file, so a longer one goes into parts that a program of the system joins.
 */
export async function writePage(
  $: EngineInterface,
  scope: Scope,
  folder: string,
  name: string,
  text: string,
): Promise<Written> {
  const bytes = new TextEncoder().encode(text)
  if (bytes.length <= mostWritten) return writeText($, scope, `${folder}/${name}`, text)
  const whole = `${name}.tmp-${randomHex()}`
  const parts = cut(bytes).map((part, index) => ({ part, name: `${whole}.${String(index + 1)}` }))
  try {
    for (const { part, name: its } of parts) {
      const outcome = await writeText($, scope, `${folder}/${its}`, part)
      if (outcome.kind !== 'written') return outcome
    }
    await join(
      $,
      folder,
      whole,
      parts.map((part) => part.name),
    )
    const path = `${folder}/${name}`
    // What refuses the new name is a program that holds a file, such as a virus scanner.
    return await $.fs.rename(`${folder}/${whole}`, path).then(
      () => ({ kind: 'written' }) as const,
      () => ({ kind: 'held', path }) as const,
    )
  } finally {
    // One that was never made, or bears its right name by now, is gone already.
    for (const left of [whole, ...parts.map((part) => part.name)]) {
      await $.fs.remove(`${folder}/${left}`).catch(() => undefined)
    }
  }
}

/** The text in parts of at most 4 MiB. Each ends with a whole character: a byte that goes on with one is `10xxxxxx`. */
function cut(bytes: Uint8Array): readonly string[] {
  const parts: string[] = []
  let start = 0
  while (start < bytes.length) {
    let end = start + mostWritten
    while (((bytes[end] ?? 0) & 0xc0) === 0x80) end -= 1
    parts.push(new TextDecoder().decode(bytes.subarray(start, end)))
    start = end
  }
  return parts
}

/** By names alone in the folder itself, so that `cmd` meets no space and no slash of a path. */
async function join($: EngineInterface, folder: string, whole: string, parts: readonly string[]): Promise<void> {
  const { platform } = await $.session.info()
  const program =
    platform === 'windows'
      ? ['cmd.exe', '/d', '/c', 'copy', '/b', parts.join('+'), whole]
      : ['sh', '-c', 'whole=$1; shift; cat "$@" > "$whole"', 'sh', whole, ...parts]
  const { exitCode, stdout, stderr } = await $.process.run(program, { cwd: folder })
  // `copy` tells its reason on the standard output.
  if (exitCode !== 0) throw new Error(`${stderr}${stdout}`.trim())
}
