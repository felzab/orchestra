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
  // OpenAI: a key of a project, of a service account and of an administrator, and the older one of a person
  String.raw`sk-(?:proj|svcacct|admin)-[\w-]{20,}`,
  String.raw`sk-[A-Za-z0-9]{40,}`,
  // Hugging Face: a token of a person, the older one of an organisation, and one a sign-in gives
  String.raw`(?:hf|api_org)_[A-Za-z0-9]{30,}`,
  String.raw`hf_oauth_[\w.-]{40,}[\w-]`,
  // GitLab, whose newer tokens end in two parts behind dots
  String.raw`gl(?:pat|oas|dt|rt|rtr|cbt|jsrt|ptt|ft|imt|agent|wt|soat|ffct)-[\w-]{20,}(?:\.[\w-]{2,})*`,
  // npm and SendGrid
  String.raw`npm_[A-Za-z0-9]{36,}`,
  String.raw`SG\.[\w-]{16,}\.[\w-]{32,}`,
]

// A key begins where no word runs on into it. The `n` of a line end written out as `\n` is no word.
const prefixShape = new RegExp(String.raw`(?:(?<![A-Za-z0-9])|(?<=\\[nrt]))(?:${prefixed.join('|')})`, 'g')

/** `eyJ` is how `{"` begins in the writing of a signed token (RFC 7515). */
const signedShape = /(?:(?<![\w-])|(?<=\\[nrt]))eyJ[\w-]{10,}\.[\w-]{4,}\.[\w-]{16,}/g

const headerShape = /-----BEGIN [A-Z0-9 ]{0,40}PRIVATE KEY(?: BLOCK)?-----/g
const footerShape = /-----END [A-Z0-9 ]{0,40}PRIVATE KEY(?: BLOCK)?-----/
const keyPart = /[A-Za-z0-9+/=]{16}/
/** What follows a header whose last line is missing: its fields, the long lines, and a shorter one that ends them. */
const bodyShape =
  /^(?:[A-Za-z0-9+/=]{16,})?(?:(?:(?:\s|\\[nr])+(?:(?:Proc-Type|DEK-Info|Version|Comment|Hash|Charset): [^\n]*|[A-Za-z0-9+/=]{16,}))+(?:(?:\s|\\[nr])+(?=[A-Za-z]*[0-9+/=])[A-Za-z0-9+/=]+)?)?/

/** The most of a value that is looked at before it counts as one, so that a long text without a space costs no more. */
const longestLook = 512

/** What may stand before a value: spaces, and the signs of a list, of a quotation, of bold type and of a block of code. */
const beforeValue = String.raw`(?:\s|[>-]\s|\*{1,2}(?=[\s\x60])|\\(?=["'\x60])){0,20}(?:\x60{3}[\w-]*\s{1,4}|\x60{3})?`

/**
 * A quoted value ends at its own quote, another at a space, at a line end written out or where the next name of a list
 * begins. An address is left to what stands inside it.
 */
const valueItself = [
  String.raw`(?:(?<quote>["'\x60])(?<quoted>(?:\\.|(?!\k<quote>)[^\s\\]){8,${String(longestLook)}})`,
  String.raw`|(?<bare>(?!["'\x60]|https?://)(?:(?![,}\]]+["'{[]|(?:[,;&}\])]+[A-Za-z_-]{2}|\\[nr]\w)[\w-]{0,40}["']?[:=]|\\[nr](?:[\\"'\x60]|\s|$))\S){8,${String(longestLook)}}))`,
].join('')

/**
 * A name that says key, secret, token or password, in English or German, what assigns, with a type before it or not, and
 * a value.
 */
const assignedShape = new RegExp(
  [
    String.raw`(?<word>[Kk]ey|[Ss]ecret|[Tt]oken|[Pp]ass[Ww]or[dt]|[Kk]ennwort|[Ss]chl(?:ü|u\u0308|ue)ssel`,
    String.raw`|KEY|SECRET|TOKEN|PASSWOR[DT]|KENNWORT|SCHL(?:Ü|U\u0308|UE)SSEL)`,
    String.raw`(?<more>[sS]?(?:(?<=[a-z])[A-Z]\w{0,40})?(?:[\d_-][\w-]{0,40})?)`,
    String.raw`[\\"'\x60*\]]{0,3}\s{0,4}(?::\s?\w{1,20}\s?(?==))?`,
    // Two or three equals signs compare, so that only a text in quotes behind them is a value.
    String.raw`(?<assigns>=>|={2,3}(?=\s?["'\x60])|=(?!=)|:=|:|\b(?:is|was|ist|lautet|to|auf)\b:?)`,
    beforeValue,
    valueItself,
  ].join(''),
  'dg',
)

const passwordName = String.raw`(?:[Pp]ass[Ww]or[dt]|[Kk]ennwort|PASSWOR[DT]|KENNWORT)[sS]?`
/** A word of a sentence, such as `it`, `shop.example.com` or `https://example.com`, or some in brackets. */
const oneWord = String.raw`(?:\([^()\n]{1,40}\)|(?:[^\s:=;!?.,(){}[\]<>|&]|[.,](?=[^\s.,])|:(?=\S)){1,60})`
const betweenWords = String.raw`,?\s{1,4}`

/**
 * What may follow the name of a password and leave it the password itself. Another noun there makes it another thing,
 * such as a password field, a password reset or a password policy.
 */
const goesOn = [
  'for|of|on|at|in|to|from|with|by|behind|under|that|which|we|you|I|they|he|she|everyone|everybody|someone',
  'here|there|now|currently|again',
  'für|fu\u0308r|fuer|fürs|von|vom|zu|zum|zur|im|in|am|an|auf|bei|beim|des|der|das|den|unserer|unseres|meiner|meines',
  'ich|wir|man|hier|dort|jetzt|aktuell|derzeit',
].join('|')

/**
 * A password told in a sentence: up to five words between its name and "is" or a colon, such as what it is for, or any
 * one word and a colon.
 */
const toldShape = new RegExp(
  [
    passwordName,
    String.raw`${betweenWords}(?:(?=(?:${goesOn})[\s,]|[A-ZÄÖÜ(])${oneWord}(?:${betweenWords}${oneWord}){0,4}`,
    String.raw`(?:${betweenWords}(?<verb>is|was|ist|lautet)\b:?|\s?:)|(?<any>${oneWord})\s?:)(?=\s)`,
    beforeValue,
    valueItself,
  ].join(''),
  'dg',
)

/** A password right behind its name on one line. */
const besideShape = new RegExp(String.raw`${passwordName}[ \t]{1,4}${valueItself}`, 'dg')

/** The value of the header that RFC 6750 describes, in a request, a command or a program. A manual cuts one short by dots. */
const bearerShape =
  /\bauthorization\\?["'`]?\]?\s{0,4}[:=,]\s{0,4}\\?["'`]?bearer\s{1,4}(?<bare>(?![\w.~+/-]*\.\.)[\w.~+/-]{16,}=*)/dgi

/** What stands there in a manual: words, as `your-access-token-1`. */
const noBearerShape = /^[A-Za-z]+(?:[-_.][A-Za-z]+)+[-_]?\d{0,2}$/

/** What stands where a value would and is none. */
const references = [
  // A variable: $NAME, ${NAME}, $env:NAME, process.env.NAME
  String.raw`\$\{?[A-Z_][A-Z0-9_]*\}?`,
  String.raw`\$env:\w+`,
  String.raw`(?:process|import\.meta)\.env\.\w+`,
  // A name that says itself what it is the name of: secrets.DB_PASSWORD_2, confirmPassword, reset_token, NPM_TOKEN_2
  String.raw`(?:[A-Za-z_]\w*\.)+\w*(?:[Pp]assword|PASSWORD)\w{0,2}`,
  String.raw`(?=.*(?:[Kk]ey|[Ss]ecret|[Tt]oken|[Pp]ass))(?:[a-z]+(?:[A-Z][a-z]+)+|[a-z]+(?:_[a-z]+)+)`,
  String.raw`(?:[A-Z][A-Z0-9]*_)+(?:KEY|SECRET|TOKEN|PASSWORD|ID|URL|NAME)(?:_[A-Z0-9]+)*`,
  // A call or a look-up, whose end may lie behind a space where its name has dots; a type of a database
  String.raw`[A-Za-z_$][\w$]*(?:\.[\w$]+)+(?:<.*>)?[([](?:["'\x60A-Za-z_$)\]].*)?`,
  String.raw`[A-Za-z_$][\w$]*(?:<.*>)?[([](?:["'\x60A-Za-z_$].*)?[)\]]`,
  String.raw`(?:n?varchar2?|N?VARCHAR2?|char|CHAR|(?:[A-Za-z_]\w*\.)+[A-Za-z]+)\(\d+\)`,
  // An expression in braces, a placeholder, a list of rules for a field
  String.raw`\$?\{.*\}[/>]*`,
  String.raw`<\D*>`,
  String.raw`(?:required|nullable|sometimes|string|confirmed)\|.*`,
  // A pattern a password has to match
  String.raw`/?\^.*\$(?:/[a-z]*)?`,
  // A path, and a time
  String.raw`(?:~|\.{1,2}|[A-Za-z]:)[/\\].*`,
  String.raw`[\w.@/-]*/[\w.@-]+\.[a-z]{2,4}`,
  String.raw`(?:/[a-z][a-z0-9_-]*){2,}`,
  String.raw`\d{4}-\d\d-\d\dT[\d:.]+(?:Z|[+-][\d:]+)?`,
  // A way to hash or to write down: SHA-256, base64-encoded; and the key of Stripe that may be public
  String.raw`(?:sha|SHA|md|MD|base|Base|argon|Argon|pbkdf|PBKDF|aes|AES|oauth|OAuth)-?\d{1,3}[a-z]*(?:\.\d)?(?:[-_/][A-Za-zÄÖÜäöüß]+\d{0,3})*`,
  String.raw`pk_(?:live|test)_\w+`,
]
const referenceShape = new RegExp(`^(?:${references.join('|')})$`)

/** The same after a word other than password, which somebody makes up and may build in any of these ways. */
const notForPasswords = [
  String.raw`[A-Za-z_]+\d{0,2}(?:\.[A-Za-z_]+\d{0,2})+`,
  String.raw`<.*>`,
  // Keys to press
  String.raw`(?:Ctrl|Strg|Shift|Umschalt|Alt|Option|Cmd|Command|Meta|Win)(?:\+[\w↑↓←→]+)+`,
]
const otherReferenceShape = new RegExp(`^(?:${notForPasswords.join('|')})$`)

/** Where a password is sent to, and how long it is to be, as "12-stellig": what "to" and "auf" may have behind them. */
const notSetTo = [String.raw`[\w.+-]+@[\w-]+(?:\.[\w-]+)*\.[a-z]{2,}`, String.raw`\d+(?:-[A-Za-zÄÖÜäöüß]+)+`]
const notSetToShape = new RegExp(`^(?:${notSetTo.join('|')})$`)

/** What a sentence has behind the name of a password and is none, though it holds a digit and a sign or a capital. */
const notInSentences = [
  ...notSetTo,
  // A number, a date; "Schritt-2", and the name of an issue, as SHOP-1234 or #1234567
  String.raw`\d[\d.,:/%-]*`,
  String.raw`[A-ZÄÖÜ]?[a-zäöüß]+-\d{1,2}(?:-[A-Za-zÄÖÜäöüß]+)*`,
  String.raw`[A-Z]{2,10}-\d+|#\d+`,
  // The name of a part of a program, such as resetPassword2 or PasswordForm2; the start of an element or of an aside
  String.raw`[a-z]\w*Password\w*|\w*[Pp]assword[A-Z]\w*`,
  String.raw`[<([{/].*`,
]
const notInSentenceShape = new RegExp(`^(?:${notInSentences.join('|')})$`)

/** The password in an address, between the name and the last `@`. */
const addressShape = /(?<=:\/\/[^\s:@/]{0,100}:)[^\s/]{1,512}(?=@)/g
const placeholderShape = /^(?:pass|password|passwort|secret|[*.x]+|%\w|\[.*\]|:\w+)$/i

/** Where a text holds a secret by its shape: in order, none touching another. */
export function findSecrets(text: string): readonly Span[] {
  const spans: Span[] = []
  for (const shape of [prefixShape, signedShape])
    for (const match of text.matchAll(shape)) spans.push({ start: match.index, end: match.index + match[0].length })
  return merge([
    ...spans,
    ...findPrivateKeys(text),
    ...findValues(text, assignedShape, isSecretValue),
    ...findValues(text, toldShape, isToldPassword),
    ...findValues(text, besideShape, isPasswordBeside),
    ...findValues(text, bearerShape, (value) => /\d/.test(value) && !noBearerShape.test(value)),
    ...findInAddresses(text),
  ])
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

type Groups = Partial<Record<string, string>>

/** Where the values of a shape stand that `isSecret` takes for one. A shape has the groups of `valueItself`. */
function findValues(
  text: string,
  shape: RegExp,
  isSecret: (value: string, groups: Groups) => boolean,
): readonly Span[] {
  const spans: Span[] = []
  shape.lastIndex = 0
  for (let match = shape.exec(text); match; match = shape.exec(text)) {
    const [start, stop] = match.indices?.groups?.quoted ?? match.indices?.groups?.bare ?? [match.index, match.index]
    const value = withoutClose(text.slice(start, stop))
    if (value.length >= 8 && !referenceShape.test(value) && isSecret(value, match.groups ?? {})) {
      const rest = stop - start < longestLook ? '' : (/^[^\s"'`]+/.exec(text.slice(stop))?.[0] ?? '')
      spans.push({ start, end: start + withoutClose(text.slice(start, stop) + rest).length })
    } else {
      // A value that is none may hold a name and a value of its own.
      shape.lastIndex = start
    }
  }
  return spans
}

/** The end of a sentence, or a quote that was opened before the name, is no part of a value. */
const withoutClose = (value: string): string => value.replace(/[.,;]?["'`*]*[.,;]?$/, '')

/**
 * A password somebody made up is short, so one with a digit counts from 8 characters on and everything else from 16. A
 * key or a token of that length holds a digit, and a long word after "key:" is mostly a word. A password may be words
 * alone, though not where a sentence says what it is, nor behind a name that runs on, as `passwordRef`.
 */
function isSecretValue(value: string, { word = '', more = '', assigns = '' }: Groups): boolean {
  const isPassword = /^(?:password|passwort|kennwort)$/i.test(word)
  if (/^(?:to|auf)/.test(assigns) && (!isPassword || notSetToShape.test(value))) return false
  if (!isPassword && otherReferenceShape.test(value)) return false
  const isWhole = /^s?[_-]?\d*$/i.test(more)
  const hasDigit = /\d/.test(value)
  if (value.length < (isPassword && isWhole && hasDigit ? 8 : 16)) return false
  return hasDigit || (isWhole && (isPassword || /^secret$/i.test(word)) && !/^\w+$/.test(assigns))
}

/** Behind a colon a sentence may have a date or a number of signs; behind "is" that would be the password. */
const isToldPassword = (value: string, { verb, any }: Groups): boolean =>
  any === undefined
    ? /\d/.test(value) && (verb !== undefined || !notInSentenceShape.test(value))
    : isPasswordBeside(value)

/** With nothing that says so, only a sign or a capital beside the digit tells a password from a word of the sentence. */
const isPasswordBeside = (value: string): boolean =>
  /\d/.test(value) && /[A-ZÄÖÜ]|[^\wäöüß./-]/.test(value) && !notInSentenceShape.test(value)

function findInAddresses(text: string): readonly Span[] {
  return [...text.matchAll(addressShape)]
    .filter(([value]) => !referenceShape.test(value) && !placeholderShape.test(value))
    .map(({ index, 0: value }) => ({ start: index, end: index + value.length }))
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
