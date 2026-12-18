// Which parts of a text have the shape of a secret, and how they are taken out. The shapes are a closed list: one more is
// a change of the specification.

/** A part of a text, from `start` up to and without `end`. */
export interface Span {
  readonly start: number
  readonly end: number
}

/** What each service publishes as the beginning of its keys and tokens. A key that may be public, as `pk_`, is none. */
const prefixed = [
  // Anthropic
  String.raw`sk-ant-[\w-]{20,}`,
  // GitHub. An app's token is `ghs_<app>_<signed token>` since 2026.
  String.raw`github_pat_\w{20,}`,
  String.raw`ghs_\d+_eyJ[\w-]+\.[\w-]+\.[\w-]+`,
  String.raw`gh[opusr]_[A-Za-z0-9]{20,}`,
  // AWS: an access key, a temporary one, a bearer token and a credential for one context
  String.raw`(?:AKIA|ASIA|ABIA|ACCA)[A-Z0-9]{16}(?![A-Za-z0-9])`,
  // Google: the two kinds of API key, a client's secret, an access token and a refresh token
  String.raw`AIza[\w-]{35,}`,
  String.raw`AQ\.[\w-]{30,}`,
  String.raw`GOCSPX-[\w-]{20,}`,
  String.raw`ya29\.[\w.-]{20,}[\w-]`,
  String.raw`1//[\w-]{30,}`,
  // Slack
  String.raw`(?:xoxe\.)?(?:xox[a-z]|xapp|xwfp)-[\w%+/=-]{10,}`,
  // Stripe, with the secret that signs its webhooks
  String.raw`[rs]k_(?:org_)?(?:live|test)_[A-Za-z0-9]{16,}`,
  String.raw`whsec_[A-Za-z0-9+/=]{16,}`,
]

// A key begins where no word runs on into it. The `n` of a line end written out as `\n` is no word.
const prefixShape = new RegExp(String.raw`(?:(?<![A-Za-z0-9])|(?<=\\[nrt]))(?:${prefixed.join('|')})`, 'g')

/** `eyJ` is how `{"` begins in the writing of a signed token (RFC 7515). */
const signedShape = /(?:(?<![\w-])|(?<=\\[nrt]))eyJ[\w-]{10,}\.[\w-]{4,}\.[\w-]{16,}/g

const headerShape = /-----BEGIN [A-Z0-9 ]{0,40}PRIVATE KEY(?: BLOCK)?-----/g
const footerShape = /-----END [A-Z0-9 ]{0,40}PRIVATE KEY(?: BLOCK)?-----/
/** What follows a header whose last line is missing: its fields, the long lines, and a shorter one that ends them. */
const bodyShape =
  /^(?:[A-Za-z0-9+/=]{16,})?(?:(?:(?:\s|\\[nr])+(?:(?:Proc-Type|DEK-Info|Version|Comment|Hash|Charset): [^\n]*|[A-Za-z0-9+/=]{16,}))+(?:(?:\s|\\[nr])+(?=[A-Za-z]*[0-9+/=])[A-Za-z0-9+/=]+)?)?/

/** The most of a value that is looked at before it counts as one, so that a long text without a space costs no more. */
const longestLook = 512

/**
 * A name that says key, secret, token or password, what assigns, with a type before it or not, and a value of 16
 * characters or more. A quoted value ends at its own quote, another at a space or where the next name of a list begins.
 * An address is left to what stands inside it.
 */
const assignedShape = new RegExp(
  [
    String.raw`(?<name>(?:[Kk]ey|[Ss]ecret|[Tt]oken|[Pp]ass[Ww]ord)s?(?:[A-Z]\w{0,40})?|(?:KEY|SECRET|TOKEN|PASSWORD)S?)`,
    String.raw`(?:[\d_-][\w-]{0,40})?`,
    String.raw`[\\"'\x60*\]]{0,3}\s{0,4}(?::\s?\w{1,20}\s?(?==))?(?<assigns>=>|={1,3}|:=|:|\bis\b:?)[\s\\*]{0,4}`,
    String.raw`(?:(?<quote>["'\x60])(?<quoted>(?:\\.|(?!\k<quote>)[^\s\\]){16,${String(longestLook)}})`,
    String.raw`|(?<bare>(?!["'\x60]|https?://)(?:(?![,}\]]+["'{[]|[,;&}\])]+[\w-]{1,40}["']?[:=])\S){16,${String(longestLook)}}))`,
  ].join(''),
  'dg',
)

/** What stands where a value would and is none. */
const references = [
  // A variable: $NAME, ${NAME}, $env:NAME, process.env.NAME
  String.raw`\$\{?[A-Z_][A-Z0-9_]*\}?`,
  String.raw`\$env:\w+`,
  String.raw`(?:process|import\.meta)\.env\.\w+`,
  // A name with dots, a call or a look-up, an expression in braces, a placeholder
  String.raw`[A-Za-z_]+(?:\.[A-Za-z_]+)+`,
  String.raw`[\w$.]+[([](?:.*[)\]])?`,
  String.raw`\$?\{.*\}[/>]*`,
  String.raw`<.*>`,
  // A path
  String.raw`(?:~|\.{1,2}|[A-Za-z]:)[/\\].*`,
  String.raw`[\w.@/-]*/[\w.@-]+\.[a-z]{2,4}`,
]
const referenceShape = new RegExp(`^(?:${references.join('|')})$`)

/** Where a text holds a secret by its shape: in order, none touching another. */
export function findSecrets(text: string): readonly Span[] {
  const spans: Span[] = []
  for (const shape of [prefixShape, signedShape])
    for (const match of text.matchAll(shape)) spans.push({ start: match.index, end: match.index + match[0].length })
  return merge([...spans, ...findPrivateKeys(text), ...findAssigned(text)])
}

function findPrivateKeys(text: string): readonly Span[] {
  const headers = [...text.matchAll(headerShape)]
  return headers.map((header, index) => {
    const bodyStart = header.index + header[0].length
    const body = text.slice(bodyStart, headers[index + 1]?.index)
    const footer = footerShape.exec(body)
    const length = footer ? footer.index + footer[0].length : (bodyShape.exec(body)?.[0].length ?? 0)
    return { start: header.index, end: bodyStart + length }
  })
}

function findAssigned(text: string): readonly Span[] {
  const spans: Span[] = []
  assignedShape.lastIndex = 0
  for (let match = assignedShape.exec(text); match; match = assignedShape.exec(text)) {
    const [start, stop] = match.indices?.groups?.quoted ?? match.indices?.groups?.bare ?? [match.index, match.index]
    const value = withoutClose(text.slice(start, stop))
    if (isSecretValue(value, match.groups?.name ?? '', match.groups?.assigns ?? '')) {
      const rest = stop - start < longestLook ? '' : (/^[^\s"'`]+/.exec(text.slice(stop))?.[0] ?? '')
      spans.push({ start, end: start + withoutClose(text.slice(start, stop) + rest).length })
    } else {
      // A value that is none may hold a name and a value of its own.
      assignedShape.lastIndex = start
    }
  }
  return spans
}

/** The end of a sentence, or a quote that was opened before the name, is no part of a value. */
const withoutClose = (value: string): string => value.replace(/[.,;]?["'`*]*[.,;]?$/, '')

/**
 * A key or a token of this length holds a digit, and a long word after "key:" is mostly a word. A password may be words
 * alone, though not where a sentence says what it "is".
 */
function isSecretValue(value: string, name: string, assigns: string): boolean {
  if (value.length < 16 || referenceShape.test(value)) return false
  return /\d/.test(value) || (/^(?:secret|password)/i.test(name) && !assigns.startsWith('is'))
}

/** Puts spans in order and makes one of those that overlap or touch. */
function merge(spans: readonly Span[]): readonly Span[] {
  const merged: Span[] = []
  for (const span of spans.filter(({ start, end }) => end > start).sort((a, b) => a.start - b.start)) {
    const last = merged.at(-1)
    if (last && span.start <= last.end) {
      merged[merged.length - 1] = { start: last.start, end: Math.max(last.end, span.end) }
    } else merged.push(span)
  }
  return merged
}

/** Puts `instead` in the place of each span; spans that overlap or touch get it once. */
export function takeOut(text: string, spans: readonly Span[], instead: string): string {
  let kept = ''
  let from = 0
  for (const { start, end } of merge(spans)) {
    kept += text.slice(from, start) + instead
    from = end
  }
  return kept + text.slice(from)
}

// What goes through `$.session.redact`

const longestPiece = 100_000
/** More than the longest private key in use, so that a secret at a cut stands whole in one of the two pieces. */
const overlap = 10_000

export interface Piece {
  readonly start: number
  readonly text: string
}

/** Cuts a text into pieces `$.session.redact` takes, each of which begins before the last one ended. */
export function cutPieces(text: string): readonly Piece[] {
  const pieces: Piece[] = []
  let start = 0
  for (;;) {
    const end = wholeCharacter(text, start + longestPiece)
    pieces.push({ start, text: text.slice(start, end) })
    if (end >= text.length) return pieces
    start = wholeCharacter(text, end - overlap)
  }
}

/** The place itself, or the one before where it would part the two halves of one character. */
function wholeCharacter(text: string, at: number): number {
  return /^[\uD800-\uDBFF][\uDC00-\uDFFF]/.test(text.slice(at - 1, at + 1)) ? at - 1 : at
}

const marker = '[REDACTED]'

/**
 * Where a text was masked, read from what `$.session.redact` made of it. What stands between two markers is looked up in
 * the text. Where that fails, as with a marker that reads otherwise, one span covers all that changed.
 */
export function findMasked(text: string, masked: string): readonly Span[] {
  if (masked === text) return []
  return betweenMarkers(text, masked) ?? [whatChanged(text, masked)]
}

function betweenMarkers(text: string, masked: string): readonly Span[] | null {
  const [first = '', ...rest] = masked.split(marker)
  const last = rest.pop()
  if (last === undefined || !text.startsWith(first) || !text.endsWith(last)) return null
  const spans: Span[] = []
  let start = first.length
  const close = (end: number): void => {
    // The person may have written the marker.
    if (text.slice(start, end) !== marker) spans.push({ start, end })
  }
  for (const kept of rest) {
    const at = text.indexOf(kept, start + 1)
    if (at < 0) return null
    close(at)
    start = at + kept.length
  }
  const end = text.length - last.length
  if (end < start) return null
  close(end)
  return spans
}

function whatChanged(text: string, masked: string): Span {
  const most = Math.min(text.length, masked.length)
  let start = 0
  while (start < most && text[start] === masked[start]) start += 1
  let after = 0
  while (after < most - start && text[text.length - 1 - after] === masked[masked.length - 1 - after]) after += 1
  return { start, end: text.length - after }
}
