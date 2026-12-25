// Which parts of a text have the shape of a key or a token, and how they are taken out. The shapes are a closed list: one
// more is a change of the specification. A password has no shape, so none is looked for.

/** A part of a text, from `start` up to and without `end`. */
export interface Span {
  readonly start: number
  readonly end: number
}

/** A key holds a digit. What has none is a placeholder, such as `sk-ant-your-api-key-goes-here`. The limit keeps a long text quick. */
const withDigit = String.raw`(?=[\w-]{0,200}\d)`

/** What each service publishes as the beginning of its keys and tokens. A key that may be public, as `pk_`, is none. */
const prefixed: Readonly<Record<string, readonly string[]>> = {
  Anthropic: [String.raw`sk-ant-${withDigit}[\w-]{20,}`],
  // An app's token is `ghs_<app>_<signed token>` since 2026.
  GitHub: [
    String.raw`github_pat_\w{20,}`,
    String.raw`ghs_\d{1,20}_eyJ[\w-]{1,1000}\.[\w-]{1,1000}\.[\w-]+`,
    String.raw`gh[opusr]_[A-Za-z0-9]{20,}`,
  ],
  // An access key, a temporary one, a bearer token, a credential for one context, and the two kinds of Bedrock's
  AWS: [
    String.raw`(?:AKIA|ASIA|ABIA|ACCA)[A-Z0-9]{16}(?![A-Za-z0-9])`,
    String.raw`ABSK[A-Za-z0-9+/]{100,}={0,2}`,
    String.raw`bedrock-api-key-[A-Za-z0-9+/=]{40,}`,
  ],
  // The two kinds of API key, a client's secret, an access token and a refresh token
  Google: [
    String.raw`AIza[\w-]{35,}`,
    String.raw`AQ\.[\w-]{30,}`,
    String.raw`GOCSPX-[\w-]{20,}`,
    String.raw`ya29\.[\w.-]{20,}[\w-]`,
    String.raw`1//[\w-]{30,}`,
  ],
  Slack: [String.raw`(?:xoxe\.)?(?:xox[a-z]|xapp|xwfp)-(?=[\w%+/=-]{0,200}\d)[\w%+/=-]{10,}`],
  // With the secret that signs its webhooks
  Stripe: [
    String.raw`[rs]k_(?:org_)?(?:live|test)_[A-Za-z0-9]{16,}`,
    String.raw`whsec_[A-Za-z0-9+/=]{16,}`,
  ],
  // A key of a project, of a service account and of an administrator, and the older one of a person
  OpenAI: [
    String.raw`sk-(?:proj|svcacct|service|admin)-${withDigit}[\w-]{20,}`,
    String.raw`sk-[A-Za-z0-9]{40,}`,
  ],
  // A token of a person, the older one of an organisation, and one a sign-in gives
  'Hugging Face': [String.raw`(?:hf|api_org)_[A-Za-z0-9]{30,}`, String.raw`hf_oauth_[\w.-]{40,}[\w-]`],
  // The newer tokens end in two parts behind dots.
  GitLab: [
    String.raw`gl(?:pat|oas|dt|rt|rtr|cbt|jsrt|ptt|ft|imt|agent|wt|soat|ffct)-[\w-]{20,}(?:\.[\w-]{2,})*`,
  ],
  npm: [String.raw`npm_[A-Za-z0-9]{36,}`],
  SendGrid: [String.raw`SG\.[\w-]{16,}\.[\w-]{32,}`],
}
const services = Object.keys(prefixed)

// A key begins where no word runs on into it. The `n` of a line end written out as `\n` is no word, nor is a quote
// that JSON wrote as `\u0027`, nor a sign that an address wrote as `%3D`. Each service has a group of its own,
// in the order of `services`.
const prefixShape = new RegExp(
  String.raw`(?:(?<![A-Za-z0-9])|(?<=\\[nrt]|\\u[0-9a-fA-F]{4}|%[0-9a-fA-F]{2}))(?:${Object.values(prefixed)
    .map((shapes) => `(${shapes.join('|')})`)
    .join('|')})`,
  'g',
)

/** `eyJ` is how `{"` begins in the writing of a signed token (RFC 7515). */
const signedShape = /(?:(?<![\w-])|(?<=\\[nrt]|\\u[0-9a-fA-F]{4}|%[0-9a-fA-F]{2}))eyJ[\w-]{10,}\.[\w-]{4,}\.[\w-]{16,}/g

/**
 * The secret half of a key of AWS's has no beginning, and it is mostly given together with the id, behind it. A commit
 * has 40 signs too and no capital.
 */
const awsHalfShape =
  /A[KS]IA[A-Z0-9]{16}[^]{1,200}?(?<![A-Za-z0-9/+=])(?=[a-z0-9/+]{0,39}[A-Z])([A-Za-z0-9/+]{40})(?![A-Za-z0-9/+=])/dg

/** Whoever marks a key with the mouse may miss the first dashes. */
const headerShape = /-{0,5}BEGIN [A-Z0-9 ]{0,40}PRIVATE KEY(?: BLOCK)?-----/g
const footerShape = /-----END [A-Z0-9 ]{0,40}PRIVATE KEY(?: BLOCK)?-----/
const keyPart = /[A-Za-z0-9+/]{32}/
/**
 * What follows a header whose last line is missing: its fields, the long lines, and a shorter one that ends them. In a
 * quotation and in a program the lines stand behind `>`, or in quotes with a `+` between them.
 */
const bodyShape =
  /^(?:[A-Za-z0-9+/=]{16,})?(?:(?:(?:[\s"'`>]|\\[nr]|\+(?=\s))+(?:(?:Proc-Type|DEK-Info|Version|Comment|Hash|Charset): [^\n]*|[A-Za-z0-9+/=]{16,}))+(?:(?:[\s"'`>]|\\[nr]|\+(?=\s))+(?=[A-Za-z]*[0-9+/=])[A-Za-z0-9+/=]+)?)?/

/** Where a text holds a secret by its shape: in order, none touching another. */
export const findSecrets = (text: string): readonly Span[] => merge(findKeys(text))

/** A key or a token in a text, `kind` being the service it belongs to, or its shape where that is of no one service. */
export interface FoundKey extends Span {
  readonly kind: string
}

/** Each key and token a text holds by its shape, in order. One that lies within another, or is it, is left out. */
export function findKeys(text: string): readonly FoundKey[] {
  const found: FoundKey[] = []
  for (const match of text.matchAll(prefixShape)) {
    const kind = services[match.slice(1).findIndex((group) => (group as string | undefined) !== undefined)] ?? ''
    found.push({ start: match.index, end: match.index + match[0].length, kind })
  }
  for (const { indices } of text.matchAll(awsHalfShape)) {
    const [start, end] = indices?.[1] ?? [0, 0]
    found.push({ start, end, kind: 'AWS' })
  }
  for (const match of text.matchAll(signedShape)) {
    found.push({ start: match.index, end: match.index + match[0].length, kind: 'sign-in token' })
  }
  found.push(...findPrivateKeys(text).map((span) => ({ ...span, kind: 'private key' })))
  let end = 0
  return found
    .sort((one, other) => one.start - other.start || other.end - one.end)
    .filter((one) => {
      const isNew = one.end > end
      end = Math.max(end, one.end)
      return isNew
    })
}

/** A header that no part of a key follows stands in code that reads such a file, or in a sentence on one. */
function findPrivateKeys(text: string): readonly Span[] {
  const headers = [...text.matchAll(headerShape)]
  return headers.flatMap((header, index) => {
    const bodyStart = header.index + header[0].length
    const body = text.slice(bodyStart, headers[index + 1]?.index)
    const footer = footerShape.exec(body)
    const key = footer ? body.slice(0, footer.index + footer[0].length) : (bodyShape.exec(body)?.[0] ?? '')
    return keyPart.test(key) ? [{ start: header.index, end: bodyStart + key.length }] : []
  })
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
