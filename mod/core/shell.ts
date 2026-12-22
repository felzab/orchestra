// A shell command taken apart, for whoever has to judge what it would do. Bash is read by its manual and PowerShell by
// its language specification. Each is read once from left to right, so the time grows with the length, and first into
// nodes: which folder a command runs in depends on what stands behind it too, as in `cd shop || exit 1`.
import { shellTexts } from '../text/shell.ts'

/** One simple command of the whole, such as each side of a pipe. */
interface ShellPart {
  /**
   * The program and its arguments, their quotes taken off. What the shell would put in stands as it is written: a
   * variable such as `$f`, a `$(...)`, a pattern such as `*.md` or `{a,b}`. Empty where a redirect stands without a
   * program, which one of a loop or a group does too.
   */
  readonly words: readonly string[]
  /**
   * Each with its operator as it is written, its number included, such as `2>`. For `2>&1` that is `2>&` with the target
   * `1`. A heredoc is `<<` with its text as the target, empty where it has none.
   */
  readonly redirects: readonly Redirect[]
  /**
   * The folder it runs in, or `null` where the command does not tell. It is written in full, with `/` between its parts
   * and every `..` resolved; it opens with `~` in the home folder, and on Windows with the drive for `/c/shop` too. A
   * `cd` is taken to succeed.
   */
  readonly folder: string | null
  /** The variables set for it alone, as in `LC_ALL=C sort`. */
  readonly variables: Readonly<Record<string, string>>
  /** Whether a pipe hands it its input, or a redirect of the loop or group it stands in. */
  readonly isAfterPipe: boolean
}

interface Redirect {
  readonly operator: string
  readonly target: string
}

export interface ShellCommand {
  /** A command within a `$(...)`, backticks or a `<(...)` is a part of its own, before the one that uses it. */
  readonly parts: readonly ShellPart[]
  /**
   * In Bash, each operator, opening bracket and opening keyword outside quotes, as they follow: `&&`, `|`, `;`, `\n` for a
   * line break between two commands, `(` or `for`. A `$(` or a backtick is one wherever the shell runs what follows it,
   * within double quotes and in a heredoc too, and none in single quotes, behind a backslash or in a heredoc whose
   * delimiter is quoted. One command alone has none.
   */
  readonly joints: readonly string[]
  /**
   * Each variable set anywhere in the command, a loop's and one set for a part alone included, with the values that are
   * written out: a loop gives several, and one the shell computes gives none.
   */
  readonly variables: Readonly<Record<string, readonly string[]>>
  /**
   * In Bash, whether a backtick stands inside a double-quoted string, or inside a heredoc whose delimiter is not quoted,
   * where the shell runs what follows it. One behind a backslash is text and does not count.
   */
  readonly hasQuotedBacktick: boolean
  /** Why the rest could not be taken apart. Whoever judges a command with one judges it as unknown. */
  readonly faults: readonly string[]
}

/** The command as its shell would take it apart, `folder` being where it starts. */
export function readShell(command: string, tool: 'Bash' | 'PowerShell', folder: string): ShellCommand {
  const notes: Notes = { joints: [], hasQuotedBacktick: false, moves: 0, depth: 0 }
  const nodes: Node[] = []
  const faults: string[] = []
  try {
    const reader = tool === 'Bash' ? new BashReader(command, notes) : new PowerShellReader(command, notes)
    reader.list([], nodes)
  } catch (error) {
    if (!(error instanceof Unreadable)) throw error
    faults.push(error.message)
  }
  const walk = new Walk(tool, /^[A-Za-z]:[\\/]/.test(folder))
  walk.run({ kind: 'list', nodes }, walk.placeOf(folder, null), false)
  const { parts, variables } = walk
  const { joints, hasQuotedBacktick } = notes
  return { parts, joints, variables: Object.fromEntries(variables), hasQuotedBacktick, faults }
}

/** What stops the reading. It never leaves this file. */
class Unreadable extends Error {}

/** How deep brackets and quotes may stand in one another, so that no command can exhaust the stack. */
const deepest = 100

/** The longest folder or value that is worked out, so that `b=$a$a` repeated cannot double it for ever. */
const longest = 1024

/** What both readers write down beside the nodes. */
interface Notes {
  readonly joints: string[]
  hasQuotedBacktick: boolean
  /** How many changes of folder were read that reach what follows them. */
  moves: number
  depth: number
}

/** A word while it is read and after. */
interface Word {
  /** As `ShellPart.words` gives it. */
  text: string
  /** Whether a quote or a backslash stands in it. */
  isQuoted: boolean
  /** Each variable by its place in `text`, its name `null` where the shell makes more of it than its value. */
  names: { readonly at: number; readonly length: number; readonly name: string | null }[]
  /** Whether what a command prints, or a sum, stands in it. */
  isComputed: boolean
  /** Whether the shell may put the names of files in its place. */
  isPattern: boolean
  /** Whether it opens with a `~` that the shell reads as the home folder. */
  isHome: boolean
  /** Whether an `=` was met outside quotes. Only the first can stand behind a name. */
  hasEquals: boolean
  /** Where the `=` of `name=value` stands in `text`, or `null`. */
  equalsAt: number | null
  /** The elements of `name=(...)`. */
  elements: Word[] | null
  /** The commands that run within it. */
  readonly inner: Node[]
}

const newWord = (inner: Node[] = [], text = ''): Word => ({
  text,
  isQuoted: false,
  names: [],
  isComputed: false,
  isPattern: false,
  isHome: false,
  hasEquals: false,
  equalsAt: null,
  elements: null,
  inner,
})

interface Setting {
  readonly name: string
  /** `null` where the shell computes them. */
  readonly values: readonly Word[] | null
}

type Node =
  | {
      readonly kind: 'command'
      readonly words: readonly Word[]
      readonly redirects: readonly Redirect[]
      /** For the command alone where it has words. */
      readonly settings: readonly Setting[]
      /** What it sets for those behind it though it has words, as `export` and `read` do. */
      readonly declared: readonly Setting[]
      readonly inner: readonly Node[]
    }
  | { readonly kind: 'list' | 'pipe'; readonly nodes: readonly Node[] }
  | {
      readonly kind: 'chain'
      readonly first: Node
      readonly rest: readonly { readonly isOr: boolean; readonly node: Node }[]
    }
  | { readonly kind: 'not'; readonly node: Node }
  /** What runs in a shell of its own, so that its `cd` ends with it. */
  | { readonly kind: 'apart'; readonly node: Node }
  | {
      readonly kind: 'choice'
      readonly clauses: readonly { readonly test: Node | null; readonly body: Node }[]
      readonly otherwise: Node | null
    }
  | { readonly kind: 'loop'; readonly body: Node; readonly hasMoves: boolean }
  /** A function's body, which runs where the function is called. */
  | { readonly kind: 'function'; readonly body: Node; readonly hasMoves: boolean }
  /** A loop or a group with redirects of its own. */
  | {
      readonly kind: 'fed'
      readonly node: Node
      readonly redirects: readonly Redirect[]
      readonly inner: readonly Node[]
    }

abstract class Reader {
  protected at = 0
  protected readonly text: string
  protected readonly notes: Notes

  constructor(text: string, notes: Notes) {
    this.text = text
    this.notes = notes
  }

  /** The commands up to one of the ends, or to the end of the text where there is none, put into `nodes`. */
  abstract list(ends: readonly string[], nodes?: Node[]): Node

  protected get char(): string | undefined {
    return this.text[this.at]
  }

  protected get next(): string | undefined {
    return this.text[this.at + 1]
  }

  protected has(expected: string): boolean {
    return this.text.startsWith(expected, this.at)
  }

  /** What the pattern matches here, and the place moves behind it. The pattern is a sticky one. */
  protected take(pattern: RegExp): RegExpExecArray | null {
    pattern.lastIndex = this.at
    const match = pattern.exec(this.text)
    if (match !== null) this.at += match[0].length
    return match
  }

  protected takeIf(expected: string): boolean {
    if (!this.has(expected)) return false
    this.at += expected.length
    return true
  }

  protected expect(expected: string): void {
    if (!this.takeIf(expected)) this.refuse()
  }

  protected refuse(): never {
    const found = this.char
    throw new Unreadable(found === undefined ? shellTexts.unfinished : shellTexts.unexpected(JSON.stringify(found)))
  }

  protected nested<T>(work: () => T): T {
    this.notes.depth += 1
    if (this.notes.depth > deepest) throw new Unreadable(shellTexts.tooDeep)
    const made = work()
    this.notes.depth -= 1
    return made
  }

  /** The commands from here to `end`, and the place moves behind it. */
  protected within(opener: string, end: string): Node {
    return this.nested(() => {
      const node = this.list([end])
      if (this.char === undefined) throw new Unreadable(shellTexts.unclosed(opener))
      this.at += end.length
      return node
    })
  }

  /** Reads what runs in a shell of its own, or may not run at all, so that its `cd` does not reach what follows. */
  protected apart(work: () => Node): Node {
    const { moves } = this.notes
    const node = work()
    this.notes.moves = moves
    return { kind: 'apart', node }
  }

  protected loop(work: () => Node): Node {
    const { moves } = this.notes
    const body = work()
    return { kind: 'loop', body, hasMoves: this.notes.moves > moves }
  }

  protected ofFunction(work: () => Node): Node {
    const { moves } = this.notes
    const body = work()
    return { kind: 'function', body, hasMoves: this.notes.moves > moves }
  }
}

/** What sets variables or runs commands within it and is no program itself, but for the words it is given. */
const settingNode = (settings: readonly Setting[], inner: readonly Node[], words: readonly Word[] = []): Node => ({
  kind: 'command',
  words,
  redirects: [],
  settings,
  declared: [],
  inner,
})

/** A heredoc whose text begins behind the line it is named in. */
interface Heredoc {
  readonly redirect: { readonly operator: string; target: string }
  readonly delimiter: string
  readonly isQuoted: boolean
  readonly hasTabs: boolean
  readonly inner: Node[]
}

const bashMoves: readonly string[] = ['cd', 'pushd', 'popd']
const declaring: readonly string[] = ['export', 'declare', 'typeset', 'local', 'readonly']

const escapes: Readonly<Record<string, string>> = {
  a: '\u0007',
  b: '\b',
  e: '\u001b',
  E: '\u001b',
  f: '\f',
  n: '\n',
  r: '\r',
  t: '\t',
  v: '\v',
}

class BashReader extends Reader {
  private waiting: Heredoc[] = []
  /** Whether what is read stands in a `$(...)`. */
  private isSubstituted = false

  list(ends: readonly string[], nodes: Node[] = []): Node {
    let isJoined = true
    for (;;) {
      const isNewLine = this.lineBreaks()
      if (this.char === undefined || this.endAt(ends) !== undefined) return { kind: 'list', nodes }
      if (isNewLine && nodes.length > 0 && !isJoined) this.notes.joints.push('\n')
      else if (!isJoined) this.refuse()
      const { moves } = this.notes
      const node = this.chain()
      this.blank()
      isJoined = false
      if (this.char === '&') {
        this.at += 1
        this.notes.joints.push('&')
        this.notes.moves = moves
        nodes.push({ kind: 'apart', node })
        isJoined = true
        continue
      }
      nodes.push(node)
      if (this.char === ';' && this.next !== ';' && this.next !== '&') {
        this.at += 1
        this.notes.joints.push(';')
        isJoined = true
      }
    }
  }

  /** The end that stands here. A keyword is one only as a whole word. */
  private endAt(ends: readonly string[]): string | undefined {
    return ends.find((end) => this.has(end) && (/^[;)]/.test(end) || this.isWordEnd(this.at + end.length)))
  }

  private isWordEnd(at: number): boolean {
    const char = this.text[at]
    return char === undefined || ' \t\n;&|()<>'.includes(char)
  }

  private takeWord(word: string): boolean {
    return this.isWordEnd(this.at + word.length) && this.takeIf(word)
  }

  /** Passes over blanks, continued lines and a comment. */
  private blank(): void {
    this.take(/(?:[ \t]|\\\n)*(?:#[^\n]*)?/y)
  }

  private lineBreaks(): boolean {
    let isNewLine = false
    for (;;) {
      this.blank()
      if (this.char !== '\n') return isNewLine
      this.at += 1
      this.readHeredocs()
      isNewLine = true
    }
  }

  private chain(): Node {
    const first = this.pipe()
    const rest: { isOr: boolean; node: Node }[] = []
    for (;;) {
      this.blank()
      const operator = this.take(/&&|\|\|/y)?.[0]
      if (operator === undefined) return rest.length === 0 ? first : { kind: 'chain', first, rest }
      this.notes.joints.push(operator)
      this.lineBreaks()
      rest.push({ isOr: operator === '||', node: this.pipe() })
    }
  }

  private pipe(): Node {
    let isNot = false
    for (;;) {
      this.blank()
      const word = ['!', 'time'].find((each) => this.takeWord(each))
      if (word === undefined) break
      if (word === '!') isNot = !isNot
      else this.take(/(?:[ \t]+-p(?![^\s;&|()<>]))?/y)
      this.notes.joints.push(word)
    }
    const { moves } = this.notes
    const nodes = [this.command()]
    for (;;) {
      this.blank()
      const operator = this.take(/\|&|\|(?!\|)/y)?.[0]
      if (operator === undefined) break
      this.notes.joints.push(operator)
      this.lineBreaks()
      nodes.push(this.command())
    }
    let [node] = nodes
    if (node === undefined || nodes.length > 1) {
      this.notes.moves = moves
      node = { kind: 'pipe', nodes: nodes.map((each): Node => ({ kind: 'apart', node: each })) }
    }
    return isNot ? { kind: 'not', node } : node
  }

  private command(): Node {
    this.blank()
    if (this.has('((')) return this.redirected(this.sum('(('))
    if (this.char === '(') {
      this.open('(')
      return this.redirected(this.apart(() => this.within('(', ')')))
    }
    const keyword = this.take(
      /(?:\{|\}|\[\[|if|then|elif|else|fi|for|select|while|until|do|done|case|esac|function|coproc)(?=[\s;&|()<>]|$)/y,
    )?.[0]
    if (keyword === undefined) return this.simple()
    this.notes.joints.push(keyword)
    return this.redirected(this.nested(() => this.compound(keyword)))
  }

  private open(opener: string): void {
    this.at += opener.length
    this.notes.joints.push(opener)
  }

  private compound(keyword: string): Node {
    switch (keyword) {
      case '{':
        return this.within('{', '}')
      case '[[':
        return this.condition()
      case 'if':
        return this.choice()
      case 'while':
      case 'until':
        return this.loop(() => {
          const test = this.upTo('do')
          return { kind: 'list', nodes: [test, this.upTo('done')] }
        })
      case 'for':
      case 'select':
        return this.forEach()
      case 'case':
        return this.cases()
      case 'function': {
        this.blank()
        this.word(newWord())
        this.blank()
        this.take(/\([ \t]*\)/y)
        this.lineBreaks()
        return this.ofFunction(() => this.command())
      }
      default:
        throw new Unreadable(shellTexts.unexpected(JSON.stringify(keyword)))
    }
  }

  /** The commands up to the first of the keywords, which is passed over. */
  private upTo(...ends: string[]): Node {
    const node = this.list(ends)
    if (this.endAt(ends) === undefined) throw new Unreadable(shellTexts.unfinished)
    this.ended = this.endAt(ends) ?? ''
    this.at += this.ended.length
    return node
  }

  /** The keyword that ended the last `upTo`. */
  private ended = ''

  private choice(): Node {
    const clauses: { test: Node; body: Node }[] = []
    do {
      const test = this.upTo('then')
      clauses.push({ test, body: this.upTo('elif', 'else', 'fi') })
    } while (this.ended === 'elif')
    return { kind: 'choice', clauses, otherwise: this.ended === 'else' ? this.upTo('fi') : null }
  }

  private forEach(): Node {
    this.blank()
    const inner: Node[] = []
    const settings: Setting[] = []
    if (this.has('((')) inner.push(this.sum('(('))
    else {
      const name = this.take(/[A-Za-z_]\w*/y)?.[0] ?? this.refuse()
      this.lineBreaks()
      const values: Word[] = []
      if (this.takeWord('in')) {
        for (;;) {
          this.blank()
          if (this.char === undefined || ';\n'.includes(this.char)) break
          values.push(this.wordHere(inner))
        }
      }
      settings.push({ name, values })
    }
    this.blank()
    if (this.char === ';') this.at += 1
    this.lineBreaks()
    const body = this.loop(() => {
      if (this.takeWord('{')) return this.within('{', '}')
      if (!this.takeWord('do')) this.refuse()
      return this.upTo('done')
    })
    return { kind: 'list', nodes: [settingNode(settings, inner), body] }
  }

  private cases(): Node {
    this.blank()
    const inner: Node[] = []
    this.wordHere(inner)
    this.lineBreaks()
    if (!this.takeWord('in')) this.refuse()
    const clauses: { test: null; body: Node }[] = []
    for (;;) {
      this.lineBreaks()
      if (this.takeWord('esac')) break
      if (this.char === '(') this.at += 1
      do {
        this.blank()
        this.wordHere(inner)
        this.blank()
      } while (this.takeIf('|'))
      this.expect(')')
      clauses.push({ test: null, body: this.upTo(';;&', ';;', ';&', 'esac') })
      if (this.ended === 'esac') break
    }
    return { kind: 'list', nodes: [settingNode([], inner), { kind: 'choice', clauses, otherwise: null }] }
  }

  /** A `[[ ... ]]`, in which `<`, `>` and brackets compare and group. */
  private condition(): Node {
    const inner: Node[] = []
    for (;;) {
      this.take(/(?:[ \t\n]|\\\n)*/y)
      if (this.char === undefined) throw new Unreadable(shellTexts.unclosed('[['))
      if (this.takeWord(']]')) return settingNode([], inner)
      if (this.take(/[()|&]|[<>](?!\()/y) === null) this.wordHere(inner)
    }
  }

  /** A sum in `((...))`, of which only the commands within it are kept. */
  private sum(opener: string): Node {
    this.open(opener)
    const word = newWord()
    this.nested(() => {
      let depth = 0
      for (;;) {
        const { char } = this
        if (char === undefined) throw new Unreadable(shellTexts.unclosed(opener))
        if (char === ')' && depth === 0) {
          this.expect('))')
          return
        }
        if (char === '(') depth += 1
        if (char === ')') depth -= 1
        if (!this.isExpanded(word, false)) this.at += char === '\\' ? 2 : 1
      }
    })
    return settingNode([], word.inner)
  }

  /** A loop or a group with the redirects behind it. */
  private redirected(node: Node): Node {
    const redirects: Redirect[] = []
    const inner: Node[] = []
    for (;;) {
      this.blank()
      if (!this.isRedirect(redirects, inner)) break
    }
    return redirects.length === 0 ? node : { kind: 'fed', node, redirects, inner }
  }

  private isRedirect(redirects: Redirect[], inner: Node[]): boolean {
    if (/[<>]/.test(this.char ?? '') && this.next === '(') return false
    const operator = this.take(/\d*(?:<<<|<<-?|<>|<&|<|>>|>&|>\||>)|&>>?/y)?.[0]
    if (operator === undefined) return false
    this.blank()
    if (!/<<-?$/.test(operator) || operator.endsWith('<<<')) {
      redirects.push({ operator, target: this.wordHere(inner).text })
      return true
    }
    const redirect = { operator: '<<', target: '' }
    const { text: delimiter, isQuoted } = this.wordHere([])
    redirects.push(redirect)
    this.waiting.push({ redirect, delimiter, isQuoted, hasTabs: operator.endsWith('-'), inner })
    return true
  }

  /** The texts of the heredocs named in the line that ended here. One without its delimiter goes on to the end. */
  private readHeredocs(): void {
    const { waiting } = this
    this.waiting = []
    for (const { redirect, delimiter, isQuoted, hasTabs, inner } of waiting) {
      const lines: string[] = []
      let isContinued = false
      while (this.at < this.text.length) {
        if (hasTabs) this.take(/\t+/y)
        const from = this.at
        const line = this.take(/[^\n]*/y)?.[0] ?? ''
        // Within a `$(...)` Bash also takes a delimiter with the closing bracket straight behind it, as in `EOF)`.
        if (this.isSubstituted && !isContinued && line.startsWith(delimiter) && line.includes(')', delimiter.length)) {
          this.at = from + delimiter.length
          break
        }
        const isLast = !isContinued && line === delimiter
        if (isLast && this.char === undefined) break
        this.at += 1
        if (isLast) break
        lines.push(`${line}\n`)
        let slashes = 0
        while (line[line.length - 1 - slashes] === '\\') slashes += 1
        isContinued = !isQuoted && slashes % 2 === 1
      }
      redirect.target = lines.join('')
      if (isQuoted) continue
      this.nested(() => {
        new BashReader(redirect.target, this.notes).expandAll(inner)
      })
    }
  }

  /** The commands the shell runs in the text of a heredoc. */
  private expandAll(inner: Node[]): void {
    const word = newWord(inner)
    while (this.char !== undefined) {
      if (this.char === '\\') this.at += 2
      else if (this.take(/[^\\$`]+/y) === null) this.isExpanded(word, true)
    }
  }

  private simple(): Node {
    const words: Word[] = []
    const settings: Setting[] = []
    const redirects: Redirect[] = []
    const inner: Node[] = []
    for (;;) {
      this.blank()
      if (this.isRedirect(redirects, inner)) continue
      const { char } = this
      if (char === undefined || '\n;|)&'.includes(char)) break
      if (char === '(') {
        const [name] = words
        const isFunction = name !== undefined && words.length + settings.length + redirects.length === 1
        if (!isFunction || name.isQuoted || this.take(/\([ \t]*\)/y) === null) this.refuse()
        this.lineBreaks()
        return this.nested(() => this.ofFunction(() => this.command()))
      }
      const word = this.wordHere(inner)
      const setting = words.length === 0 ? settingOf(word) : null
      if (setting === null) words.push(word)
      else settings.push(setting)
    }
    if (words.length + settings.length + redirects.length === 0) this.refuse()
    const name = words[0]?.text ?? ''
    if (bashMoves.includes(name)) this.notes.moves += 1
    const declared = declaring.includes(name)
      ? words.flatMap((word) => settingOf(word) ?? [])
      : name === 'read'
        ? words.slice(1).flatMap(({ text }) => (/^[A-Za-z_]\w*$/.test(text) ? [{ name: text, values: null }] : []))
        : []
    return { kind: 'command', words, redirects, settings, declared, inner }
  }

  /** The word that has to stand here. */
  private wordHere(inner: Node[]): Word {
    const from = this.at
    const word = this.word(newWord(inner))
    if (this.at === from) this.refuse()
    return word
  }

  private word(word: Word): Word {
    word.isHome = this.char === '~'
    for (;;) {
      word.text += this.take(/[^\s;&|()<>\\'"`$*?[{=]+/y)?.[0] ?? ''
      const { char } = this
      if (char === undefined || ' \t\n;&|)'.includes(char)) return word
      if (char === '(') {
        if (word.equalsAt !== word.text.length - 1 || word.elements !== null) return word
        this.array(word)
      } else if (char === '<' || char === '>') {
        if (this.next !== '(') return word
        this.substitution(word, `${char}(`)
      } else if (char === '\\') {
        if (this.next !== '\n') {
          word.text += this.next ?? '\\'
          word.isQuoted = true
        }
        this.at += 2
      } else if (char === "'") {
        const end = this.text.indexOf("'", this.at + 1)
        if (end < 0) throw new Unreadable(shellTexts.unclosed(char))
        word.text += this.text.slice(this.at + 1, end)
        word.isQuoted = true
        this.at = end + 1
      } else if (char === '"') this.doubleQuoted(word)
      else if (char === '$' && this.next === "'") this.ansiQuoted(word)
      else if (char === '$' && this.next === '"') {
        this.at += 1
        this.doubleQuoted(word)
      } else if (!this.isExpanded(word, false)) {
        if (char === '=' && !word.hasEquals) {
          word.hasEquals = true
          if (isSettable(word)) {
            word.equalsAt = word.text.length
            word.isHome = this.next === '~'
          }
        }
        if ('*?['.includes(char) || (char === '{' && this.next !== '}')) word.isPattern = true
        word.text += char
        this.at += 1
      }
    }
  }

  /** The `(...)` of `name=(...)`. */
  private array(word: Word): void {
    const from = this.at
    const elements: Word[] = []
    this.at += 1
    for (this.lineBreaks(); this.char !== ')'; this.lineBreaks()) {
      if (this.char === undefined) throw new Unreadable(shellTexts.unclosed('('))
      elements.push(this.nested(() => this.wordHere(word.inner)))
    }
    this.at += 1
    word.elements = elements
    word.text += this.text.slice(from, this.at)
  }

  private doubleQuoted(word: Word): void {
    this.at += 1
    word.isQuoted = true
    for (;;) {
      word.text += this.take(/[^"\\$`]+/y)?.[0] ?? ''
      const { char, next } = this
      if (char === undefined) throw new Unreadable(shellTexts.unclosed('"'))
      if (char === '"') break
      if (char === '\\') {
        if (next !== '\n') word.text += next !== undefined && '$`"\\'.includes(next) ? next : `\\${next ?? ''}`
        this.at += 2
      } else this.isExpanded(word, true)
    }
    this.at += 1
  }

  /** A `$'...'`, whose escapes are those of C. */
  private ansiQuoted(word: Word): void {
    this.at += 2
    word.isQuoted = true
    for (;;) {
      word.text += this.take(/[^'\\]+/y)?.[0] ?? ''
      if (this.char === undefined) throw new Unreadable(shellTexts.unclosed("$'"))
      if (this.takeIf("'")) return
      const code = this.take(/\\(?:([0-7]{1,3})|x([\da-fA-F]{1,2})|u([\da-fA-F]{1,4})|U([\da-fA-F]{1,8}))/y)
      if (code !== null) {
        const [, octal, ...hex] = code
        const point = octal === undefined ? parseInt(hex.find(Boolean) ?? '0', 16) : parseInt(octal, 8) % 256
        word.text += point <= 0x10ffff ? String.fromCodePoint(point) : ''
        continue
      }
      const control = this.take(/\\c([\s\S])/y)?.[1]
      if (control !== undefined) {
        word.text += String.fromCharCode(control.charCodeAt(0) % 32)
        continue
      }
      const next = this.next ?? ''
      word.text += escapes[next] ?? ('\\\'"?'.includes(next) ? next : `\\${next}`)
      this.at += 2
    }
  }

  /** Reads a `$` or a backtick with what belongs to it, or answers that none stands here. */
  private isExpanded(word: Word, isInQuotes: boolean): boolean {
    if (this.char === '`') {
      this.backticks(word, isInQuotes)
      return true
    }
    if (this.char !== '$') return false
    const from = this.at
    if (this.has('$((')) {
      const node = this.sum('$((')
      word.inner.push(node)
      word.isComputed = true
      word.text += this.text.slice(from, this.at)
      return true
    }
    if (this.next === '(') {
      this.substitution(word, '$(')
      return true
    }
    const name = this.take(/\$(?:([A-Za-z_]\w*)|\{([A-Za-z_]\w*)\}|[0-9@*#?$!-])/y)
    if (name !== null) {
      const [written, plain, braced] = name
      word.names.push({ at: word.text.length, length: written.length, name: plain ?? braced ?? null })
      word.text += written
    } else if (this.next === '{') {
      const at = word.text.length
      this.nested(() => {
        this.parameter(word.inner, isInQuotes)
      })
      word.text += this.text.slice(from, this.at)
      word.names.push({ at, length: this.at - from, name: null })
    } else {
      word.text += '$'
      this.at += 1
    }
    return true
  }

  /** A `${...}` that is more than a name. */
  private parameter(inner: Node[], isInQuotes: boolean): void {
    this.at += 2
    if (/[\s|]/.test(this.char ?? '')) this.refuse()
    this.take(/[!#]?(?:\w+|[@*?$!#-])?/y)
    const word = newWord(inner)
    for (;;) {
      const { char } = this
      if (char === undefined) throw new Unreadable(shellTexts.unclosed('${'))
      if (char === '}') break
      if (char === '\\') this.at += 2
      else if (char === '"') this.doubleQuoted(word)
      else if (char === "'") {
        // Bash pairs these within a double-quoted string too, though it leaves them in the value there.
        const end = this.text.indexOf("'", this.at + 1)
        if (end < 0) throw new Unreadable(shellTexts.unclosed(char))
        this.at = end + 1
      } else if (!this.isExpanded(word, isInQuotes)) this.at += 1
    }
    this.at += 1
  }

  private substitution(word: Word, opener: string): void {
    const from = this.at
    const { waiting, isSubstituted } = this
    this.waiting = []
    this.isSubstituted = true
    this.open(opener)
    const node = this.apart(() => this.within(opener, ')'))
    // What stands in a `>(...)` reads what is written into it.
    word.inner.push(opener === '>(' ? { kind: 'pipe', nodes: [settingNode([], []), node] } : node)
    this.waiting = waiting
    this.isSubstituted = isSubstituted
    word.isComputed = true
    word.text += this.text.slice(from, this.at)
  }

  private backticks(word: Word, isInQuotes: boolean): void {
    const from = this.at
    this.open('`')
    if (isInQuotes) this.notes.hasQuotedBacktick = true
    let command = ''
    for (;;) {
      command += this.take(/[^`\\]+/y)?.[0] ?? ''
      const { char, next } = this
      if (char === undefined) throw new Unreadable(shellTexts.unclosed('`'))
      if (char === '`') break
      const isEscaped = next !== undefined && (isInQuotes ? '$`\\"' : '$`\\').includes(next)
      command += isEscaped ? next : `\\${next ?? ''}`
      this.at += 2
    }
    this.at += 1
    word.inner.push(this.apart(() => this.nested(() => new BashReader(command, this.notes).list([]))))
    word.isComputed = true
    word.text += this.text.slice(from, this.at)
  }
}

/** Whether an `=` behind the word so far makes it the name of a variable. */
const isSettable = ({ text, isQuoted }: Word): boolean =>
  /^[A-Za-z_]\w*(?:\[.*\])?\+?$/.test(text) && (!isQuoted || text.includes('['))

/** What a word of the form `name=value` sets, or `null` for any other. */
function settingOf(word: Word): Setting | null {
  const { equalsAt, elements, text } = word
  if (equalsAt === null) return null
  const name = /^\w+/.exec(text)?.[0] ?? ''
  if (elements !== null) return { name, values: elements }
  if (text[equalsAt - 1] === '+') return { name, values: null }
  const from = equalsAt + 1
  const names = word.names.filter(({ at }) => at >= from).map((each) => ({ ...each, at: each.at - from }))
  return { name, values: [{ ...word, text: text.slice(from), names, equalsAt: null }] }
}

/** The blocks a function can be split into. */
const blockNames: readonly string[] = ['begin', 'process', 'end', 'dynamicparam']

const powerShellMoves: readonly string[] = [
  'set-location',
  'cd',
  'chdir',
  'sl',
  'push-location',
  'pushd',
  'pop-location',
  'popd',
]

/** What a backtick makes of the letter behind it. Before any other character it takes away its meaning. */
const powerShellEscapes: Readonly<Record<string, string>> = {
  '0': '\0',
  a: '\u0007',
  b: '\b',
  f: '\f',
  n: '\n',
  r: '\r',
  t: '\t',
  v: '\v',
}

/** A statement with its literal values, `null` where it is more than those. */
interface Statement {
  readonly node: Node
  readonly values: readonly Word[] | null
}

class PowerShellReader extends Reader {
  list(ends: readonly string[], nodes: Node[] = []): Node {
    for (;;) {
      this.separators()
      if (this.char === undefined || ends.some((end) => this.has(end))) return { kind: 'list', nodes }
      const from = this.at
      nodes.push(this.statement().node)
      if (this.at === from) this.refuse()
    }
  }

  /** Passes over blanks, continued lines and comments. */
  private blank(): void {
    for (;;) {
      this.take(/(?:[^\S\n]|`\r?\n)*/y)
      if (this.has('<#')) {
        const end = this.text.indexOf('#>', this.at + 2)
        if (end < 0) throw new Unreadable(shellTexts.unclosed('<#'))
        this.at = end + 2
      } else {
        this.take(/#[^\n]*/y)
        return
      }
    }
  }

  private lineBreaks(): void {
    this.blank()
    while (this.takeIf('\n')) this.blank()
  }

  private separators(): void {
    this.blank()
    while (this.take(/[\n;]/y) !== null) this.blank()
  }

  private statement(): Statement {
    const from = this.at
    const keyword = this.take(/[A-Za-z]+(?![^\s;|&(){}'"$@])/y)?.[0]
    const node = keyword === undefined ? null : this.nested(() => this.compound(keyword.toLowerCase()))
    if (node !== null) return { node, values: null }
    this.at = from
    return this.nested(() => this.chain())
  }

  /**
   * What a keyword opens, or `null` where the word is no keyword. The brackets that follow it are read one after the
   * other: conditions, then blocks, each of which may be left out.
   */
  private compound(keyword: string): Node | null {
    if (['return', 'throw', 'exit'].includes(keyword)) {
      this.blank()
      const leave = settingNode([], [], [newWord([], 'exit')])
      if (this.char === undefined || '\n;})'.includes(this.char)) return leave
      return { kind: 'list', nodes: [this.statement().node, leave] }
    }
    if (['break', 'continue'].includes(keyword)) return settingNode([], [])
    if (['class', 'enum', 'configuration'].includes(keyword)) {
      throw new Unreadable(shellTexts.unexpected(JSON.stringify(keyword)))
    }
    if (['while', 'for', 'foreach', 'do'].includes(keyword)) {
      return this.loop(() => ({ kind: 'list', nodes: this.brackets(keyword) }))
    }
    if (['function', 'filter', 'trap'].includes(keyword)) {
      return this.ofFunction(() => ({ kind: 'list', nodes: this.brackets(keyword) }))
    }
    if (blockNames.includes(keyword)) this.lineBreaks()
    else if (!['if', 'switch', 'try', 'param'].includes(keyword)) return null
    return this.char === '{' || !blockNames.includes(keyword) ? { kind: 'list', nodes: this.brackets(keyword) } : null
  }

  private brackets(keyword: string): Node[] {
    const nodes: Node[] = []
    for (;;) {
      this.lineBreaks()
      if (this.char === '{') {
        const body = keyword === 'switch' ? this.cases() : this.group('{')
        const isSure = ['do', 'function', 'filter', ...blockNames].includes(keyword)
        nodes.push(isSure ? body : { kind: 'choice', clauses: [{ test: null, body }], otherwise: null })
        if (keyword === 'do') {
          if (!this.isFollowedBy(/(?:while|until)(?![\w-])/iy)) this.refuse()
          nodes.push(this.group('('))
          return nodes
        }
        if (!this.isFollowedBy(/(?:elseif|else|catch|finally)(?![\w-])/iy)) return nodes
      } else if (this.char === '(') {
        // What a function takes is a list of names with values and holds no command of its own.
        if (keyword === 'param' || keyword === 'function' || keyword === 'filter') this.pieces(nodes)
        else if (keyword === 'foreach') nodes.push(...this.eachOf())
        else nodes.push(this.group('('))
        if (keyword === 'param') return nodes
      }
      // An option, the type of an error or the name of a function.
      else if (this.take(/\[[^\]]*\],?|[\w:.-]+/y) === null) this.refuse()
    }
  }

  /** Whether the word follows, on a later line too; the place moves behind it. */
  private isFollowedBy(word: RegExp): boolean {
    const from = this.at
    this.lineBreaks()
    if (this.take(word) !== null) return true
    this.at = from
    return false
  }

  /** The commands in the bracket that has to follow. */
  private group(opener: '(' | '{'): Node {
    this.lineBreaks()
    this.expect(opener)
    return this.within(opener, opener === '(' ? ')' : '}')
  }

  /** The patterns of a `switch`, each with its block. */
  private cases(): Node {
    this.expect('{')
    return this.nested(() => {
      const nodes: Node[] = []
      for (;;) {
        this.separators()
        if (this.takeIf('}')) return { kind: 'list', nodes }
        if (this.char === '{') nodes.push(this.group('{'))
        else this.argumentHere(nodes)
        nodes.push({ kind: 'choice', clauses: [{ test: null, body: this.group('{') }], otherwise: null })
      }
    })
  }

  /** The `($name in values)` of a loop. */
  private eachOf(): Node[] {
    this.expect('(')
    this.lineBreaks()
    const name = this.take(/\$(?:\w+:)?(\w+)/y)?.[1]
    this.lineBreaks()
    if (name === undefined || this.take(/in(?![\w-])/iy) === null) return this.refuse()
    this.lineBreaks()
    const { node, values } = this.statement()
    this.lineBreaks()
    this.expect(')')
    return [node, settingNode([{ name, values }], [])]
  }

  private chain(): Statement {
    const first = this.pipe()
    const rest: { isOr: boolean; node: Node }[] = []
    for (;;) {
      this.blank()
      const operator = this.take(/&&|\|\|/y)?.[0]
      if (operator === undefined) break
      this.lineBreaks()
      rest.push({ isOr: operator === '||', node: this.pipe().node })
    }
    // A single `&` behind a statement sends it to the background.
    this.take(/&/y)
    return rest.length === 0 ? first : { node: { kind: 'chain', first: first.node, rest }, values: null }
  }

  private pipe(): Statement {
    const first = this.element()
    const nodes = [first.node]
    for (;;) {
      this.blank()
      if (this.take(/\|(?!\|)/y) === null && !this.isFollowedBy(/\|(?!\|)/y)) break
      this.lineBreaks()
      nodes.push(this.element().node)
    }
    return nodes.length === 1 ? first : { node: { kind: 'pipe', nodes }, values: null }
  }

  private element(): Statement {
    this.blank()
    if (this.take(/&(?!&)|\.(?=[\s'"$({])/y) !== null) {
      this.blank()
      if (this.char === '{') return { node: this.group('{'), values: null }
      return { node: this.command(), values: null }
    }
    const isExpression =
      /[$@([{+\-!,'"\u2018-\u201e]/.test(this.char ?? '') || this.peeks(/\d[\w.]*(?=\s*(?:[-+*/%.,;|)}\]>]|$))/my)
    return isExpression ? this.expression() : { node: this.command(), values: null }
  }

  private peeks(pattern: RegExp): boolean {
    pattern.lastIndex = this.at
    return pattern.test(this.text)
  }

  /** Values, variables and operators, of which only the commands within them and the literal values are kept. */
  private expression(): Statement {
    const from = this.at
    const inner: Node[] = []
    const values: Word[] = []
    const redirects: Redirect[] = []
    let isLiteral = true
    for (;;) {
      this.blank()
      const { char } = this
      if (char === undefined || '\n;|&)}'.includes(char)) break
      if (this.isRedirect(redirects, inner)) continue
      if (char === '=') {
        const name = /^(?:\[[^=]*\]\s*)?\$\{?([\w:]+)\}?\s*([-+*/%]?)$/.exec(this.text.slice(from, this.at))
        this.at += 1
        this.lineBreaks()
        const right = this.statement()
        const settings =
          name?.[1] === undefined ? [] : [{ name: name[1], values: name[2] === '' ? right.values : null }]
        // The right side runs first and is what may change the folder.
        return { node: { kind: 'list', nodes: [...inner, right.node, settingNode(settings, [])] }, values: null }
      }
      if (this.isQuote()) values.push(this.string(newWord(inner)))
      else if (char === ',') {
        this.at += 1
        this.lineBreaks()
      } else if (char === '$' && this.next !== '(') {
        const word = newWord(inner)
        this.variable(word)
        values.push(word)
      } else {
        isLiteral = false
        this.piece(inner)
      }
    }
    if (this.at === from) this.refuse()
    const node: Node = { kind: 'command', words: [], redirects, settings: [], declared: [], inner }
    return { node, values: isLiteral ? values : null }
  }

  /** One piece of an expression that is neither a string nor a plain variable. */
  private piece(inner: Node[]): void {
    if (this.has('@{')) this.table(inner)
    else if (this.take(/[$@]?\(/y) !== null) inner.push(this.within('(', ')'))
    else if (this.char === '{') inner.push(this.loop(() => this.group('{')))
    else if (this.take(/\[[\w.]+\s*(?=\()/y) !== null) this.pieces(inner)
    // The brackets straight behind a name hold values and no commands.
    else if (this.take(/(?:\.|::)?[\w.]+/y) !== null) {
      if (this.char === '(') this.pieces(inner)
    } else this.at += this.char === '`' ? 2 : 1
  }

  /** The values of a table `@{ name = value }`, each of which can be a command. */
  private table(inner: Node[]): void {
    this.expect('@{')
    this.nested(() => {
      for (;;) {
        this.separators()
        if (this.takeIf('}')) return
        if (this.isQuote()) this.string(newWord(inner))
        else if (this.char === '$') this.variable(newWord(inner))
        else if (this.char === '(') inner.push(this.group('('))
        this.take(/[^\s=]*/y)
        this.blank()
        this.expect('=')
        this.lineBreaks()
        inner.push(this.statement().node)
      }
    })
  }

  /** The values in the bracket a method or a function takes. A command among them stands in brackets of its own. */
  private pieces(inner: Node[]): void {
    this.expect('(')
    this.nested(() => {
      for (;;) {
        this.lineBreaks()
        if (this.char === undefined) throw new Unreadable(shellTexts.unclosed('('))
        if (this.takeIf(')')) return
        if (this.isQuote()) this.string(newWord(inner))
        else if (this.char === '$' && this.next !== '(') this.variable(newWord(inner))
        else this.piece(inner)
      }
    })
  }

  private isRedirect(redirects: Redirect[], inner: Node[]): boolean {
    const merged = this.take(/([1-6*]?>&)([12])/y)
    if (merged !== null) {
      redirects.push({ operator: merged[1] ?? '', target: merged[2] ?? '' })
      return true
    }
    const operator = this.take(/[1-6*]?>>?/y)?.[0]
    if (operator === undefined) {
      if (this.char === '<') this.refuse()
      return false
    }
    this.blank()
    redirects.push({ operator, target: this.argumentHere(inner).text })
    return true
  }

  private command(): Node {
    const words: Word[] = []
    const redirects: Redirect[] = []
    const inner: Node[] = []
    for (;;) {
      this.blank()
      const { char } = this
      if (char === undefined || '\n;|&)}'.includes(char)) break
      if (this.isRedirect(redirects, inner)) continue
      if (this.take(/--%(?=\s|$)/y) !== null) {
        const rest = this.take(/[^\n|]*/y)?.[0] ?? ''
        words.push(...(rest.match(/(?:"[^"]*"|[^\s"])+/g) ?? []).map((text) => newWord([], text.replaceAll('"', ''))))
      } else words.push(this.argumentHere(inner))
    }
    if (words.length === 0) this.refuse()
    if (powerShellMoves.includes(words[0]?.text.toLowerCase() ?? '')) this.notes.moves += 1
    return { kind: 'command', words, redirects, settings: [], declared: [], inner }
  }

  private argumentHere(inner: Node[]): Word {
    const from = this.at
    const word = this.argument(newWord(inner))
    if (this.at === from) this.refuse()
    return word
  }

  /** One argument of a command, where a word needs no quotes. */
  private argument(word: Word): Word {
    word.isHome = this.char === '~'
    // Behind the end of a quoted word a new one begins, but for a list such as `'a','b'`.
    if (this.isQuote()) {
      do this.string(word)
      while (this.char === ',' && this.isCommaBeforeQuote(word))
      return word
    }
    if (this.isBracket(word)) return word
    for (;;) {
      word.text += this.take(/[^\s;&|(){}<>'"`$\u2018-\u201e]+/y)?.[0] ?? ''
      const { char } = this
      if (this.isQuote()) this.string(word)
      else if (char === '$') {
        if (this.next === '(') this.subexpression(word)
        else this.variable(word)
      } else if (char === '`' && this.next !== undefined && !/[\r\n]/.test(this.next)) this.escape(word)
      else if ((char === '<' || char === '>') && word.text !== '') {
        // Only at the start of a word are these a redirect.
        word.text += char
        this.at += 1
      } else {
        word.isPattern ||= /[*?[]/.test(word.text)
        return word
      }
    }
  }

  private isCommaBeforeQuote(word: Word): boolean {
    if (this.next === undefined || !/['"\u2018-\u201e]/.test(this.next)) return false
    word.text += ','
    this.at += 1
    return true
  }

  /** An argument that is a bracket with commands in it, which stands in the words as it is written. */
  private isBracket(word: Word): boolean {
    const from = this.at
    if (this.char === '{') word.inner.push(this.loop(() => this.group('{')))
    else if (this.char === '(' || this.has('@(')) {
      if (this.char === '@') this.at += 1
      word.inner.push(this.group('('))
    } else if (this.has('@{')) this.table(word.inner)
    else return false
    word.isComputed = true
    // What is taken of its value, such as `.Path`, belongs to it.
    this.take(/(?:\.\w+)*/y)
    word.text += this.text.slice(from, this.at)
    return true
  }

  private subexpression(word: Word): void {
    const from = this.at
    this.at += 2
    word.inner.push(this.within('$(', ')'))
    word.isComputed = true
    word.text += this.text.slice(from, this.at)
  }

  /** A `$name`, or the `$` alone where no name follows. */
  private variable(word: Word): void {
    const match = this.take(/\$(?:\{([^{}]*)\}|((?:\w+:)?\w+)|[$?^])/y)
    if (match === null) {
      this.expect('$')
      word.text += '$'
      return
    }
    const [written, braced, plain] = match
    word.names.push({ at: word.text.length, length: written.length, name: braced ?? plain ?? null })
    word.text += written
  }

  private escape(word: Word): void {
    const { next } = this
    // A text can end in a backtick, which then stands for nothing.
    if (next !== undefined) word.text += powerShellEscapes[next] ?? next
    this.at += 2
    word.isQuoted = true
  }

  /** Whether a string begins here. PowerShell takes the curly quotes of a text program for its own. */
  private isQuote(): boolean {
    return this.peeks(/@?['"\u2018-\u201e]/y)
  }

  private string(word: Word): Word {
    word.isQuoted = true
    if (this.char === '@') return this.hereString(word)
    const opener = this.char ?? ''
    const isDouble = /["\u201c-\u201e]/.test(opener)
    this.at += 1
    for (;;) {
      word.text += this.take(isDouble ? /[^"\u201c-\u201e`$]+/y : /[^'\u2018-\u201b]+/y)?.[0] ?? ''
      const { char, next } = this
      if (char === undefined) throw new Unreadable(shellTexts.unclosed(opener))
      if (isDouble && (char === '`' || char === '$')) this.expand(word)
      else if ((isDouble ? /["\u201c-\u201e]/ : /['\u2018-\u201b]/).test(next ?? '')) {
        word.text += char
        this.at += 2
      } else {
        this.at += 1
        return word
      }
    }
  }

  /** A backtick or a `$` within a double-quoted string. */
  private expand(word: Word): void {
    if (this.char === '`') this.escape(word)
    else if (this.next === '(') this.subexpression(word)
    else this.variable(word)
  }

  /** A string from `@'` or `@"` at the end of a line to `'@` or `"@` at the start of one. */
  private hereString(word: Word): Word {
    const opener = this.take(/@['"\u2018-\u201e][^\S\n]*\n/y)?.[0].trim() ?? this.refuse()
    const isDouble = /["\u201c-\u201e]/.test(opener)
    const end = isDouble ? /\r?\n["\u201c-\u201e]@/y : /\r?\n['\u2018-\u201b]@/y
    // With no line in it, the line that opens it is the one its end stands behind.
    this.at -= 1
    if (this.take(end) !== null) return word
    this.at += 1
    for (;;) {
      word.text += this.take(isDouble ? /[^\r\n`$]+/y : /[^\r\n]+/y)?.[0] ?? ''
      const { char } = this
      if (char === undefined) throw new Unreadable(shellTexts.unclosed(opener))
      if (this.take(end) !== null) return word
      if (char === '\r' || char === '\n') {
        word.text += char
        this.at += 1
      } else this.expand(word)
    }
  }
}

/** A folder, `null` for one the command does not tell, and `undefined` where nothing runs any more. */
type Folder = string | null | undefined

/** The folder behind a command that succeeded and behind one that failed. */
interface Outcome {
  readonly done: Folder
  readonly failed: Folder
}

const either = (one: Folder, other: Folder): Folder => {
  if (one === undefined || one === other) return other
  return other === undefined ? one : null
}

/** Where the next command runs: a command is taken to succeed. */
const behind = ({ done, failed }: Outcome): Folder => (done === undefined ? failed : done)

/** Goes through the nodes in the order they run and writes down the parts, the variables and the folders. */
class Walk {
  readonly parts: ShellPart[] = []
  readonly variables = new Map<string, string[]>()
  /** The one value of each variable by which a folder can be told, `null` where it is not known. */
  private readonly known = new Map<string, string | null>()
  private readonly isBash: boolean
  private readonly isWindows: boolean

  constructor(tool: 'Bash' | 'PowerShell', isWindows: boolean) {
    this.isBash = tool === 'Bash'
    this.isWindows = isWindows
  }

  run(node: Node, from: Folder, isFed: boolean): Outcome {
    switch (node.kind) {
      case 'command':
        return this.command(node, from, isFed)
      case 'list': {
        let outcome: Outcome = { done: from, failed: from }
        for (const each of node.nodes) outcome = this.run(each, behind(outcome), isFed)
        return outcome
      }
      case 'pipe': {
        const folder = node.nodes.reduce((at, each, index) => behind(this.run(each, at, isFed || index > 0)), from)
        return { done: folder, failed: from }
      }
      case 'chain':
        return this.chain(node, from, isFed)
      case 'not': {
        const { done, failed } = this.run(node.node, from, isFed)
        return { done: failed, failed: done }
      }
      case 'apart':
        this.run(node.node, from, isFed)
        return { done: from, failed: from }
      case 'choice': {
        let last = from
        let end: Folder
        for (const { test, body } of node.clauses) {
          const tested = test === null ? { done: last, failed: last } : this.run(test, last, isFed)
          end = either(end, behind(this.run(body, tested.done, isFed)))
          last = tested.failed
        }
        end = either(end, node.otherwise === null ? last : behind(this.run(node.otherwise, last, isFed)))
        return { done: end, failed: end }
      }
      case 'loop': {
        // From the second round on it starts where the round before ended.
        const end = behind(this.run(node.body, node.hasMoves ? null : from, isFed))
        const folder = node.hasMoves ? either(from, end) : from
        return { done: folder, failed: folder }
      }
      case 'function': {
        this.run(node.body, null, false)
        const folder = node.hasMoves ? null : from
        return { done: folder, failed: folder }
      }
      case 'fed': {
        for (const each of node.inner) this.run(each, from, isFed)
        const outcome = this.run(node.node, from, isFed || node.redirects.some(({ operator }) => /^0?</.test(operator)))
        this.parts.push({
          words: [],
          redirects: node.redirects,
          folder: from ?? null,
          variables: {},
          isAfterPipe: isFed,
        })
        return outcome
      }
    }
  }

  private chain(node: Extract<Node, { kind: 'chain' }>, from: Folder, isFed: boolean): Outcome {
    let { done, failed } = this.run(node.first, from, isFed)
    for (const { isOr, node: each } of node.rest) {
      if (isOr) {
        const right = this.run(each, failed, isFed)
        // Where the left side changed the folder it is taken to have succeeded, and the right side did not run.
        if (done === failed || done === undefined) done = either(done, right.done)
        failed = right.failed
      } else {
        const right = this.run(each, done, isFed)
        done = right.done
        failed = either(failed, right.failed)
      }
    }
    return { done, failed }
  }

  private command(node: Extract<Node, { kind: 'command' }>, from: Folder, isFed: boolean): Outcome {
    let folder = from
    for (const each of node.inner) folder = behind(this.run(each, folder, isFed))
    for (const setting of [...node.settings, ...node.declared]) this.note(setting)
    if (node.words.length === 0) {
      for (const setting of node.settings) this.learn(setting)
    }
    for (const setting of node.declared) this.learn(setting)
    if (node.words.length + node.redirects.length > 0) {
      this.parts.push({
        words: node.words.map(({ text }) => text),
        redirects: node.redirects,
        folder: folder ?? null,
        variables:
          node.words.length === 0
            ? {}
            : Object.fromEntries(node.settings.map(({ name, values }) => [name, values?.[0]?.text ?? ''])),
        isAfterPipe: isFed,
      })
    }
    const name = node.words[0]?.text ?? ''
    if (name === 'exit' || name === 'return') return { done: undefined, failed: undefined }
    const target = this.targetOf(name, node.words.slice(1), folder)
    return { done: target, failed: folder }
  }

  /** Where the command leads, which for most is where it runs. */
  private targetOf(name: string, args: readonly Word[], from: Folder): Folder {
    const moves = this.isBash ? bashMoves : powerShellMoves
    if (from === undefined || !moves.includes(this.isBash ? name : name.toLowerCase())) return from
    if (/^pop/i.test(name)) return null
    const isOption = ({ text }: Word): boolean =>
      this.isBash ? /^-(?:[PLe@]+|-)$/.test(text) : /^-(?:Path|LiteralPath|PassThru)$/i.test(text)
    const isOfOption = (at: number): boolean => !this.isBash && /^-(?:ErrorAction|EA)$/i.test(args[at]?.text ?? '')
    const operands = args.filter((word, at) => !isOption(word) && !isOfOption(at) && !isOfOption(at - 1))
    const [operand] = operands
    if (operand === undefined) return this.isBash && name === 'cd' ? '~' : null
    if (operands.length > 1 || /^[-+]\d*$/.test(operand.text)) return null
    const value = operand.isPattern ? null : this.valueOf(operand)
    return value === null ? null : this.placeOf(value, from)
  }

  /** Writes down the values of a variable for whoever judges the command. */
  private note({ name, values }: Setting): void {
    const written = this.variables.get(name) ?? []
    for (const { isComputed, text } of values ?? []) if (!isComputed) written.push(text)
    this.variables.set(name, written)
  }

  private learn({ name, values }: Setting): void {
    const [value] = values ?? []
    const isOne = values?.length === 1 && value !== undefined && !value.isPattern && value.elements === null
    const worth = isOne ? this.valueOf(value) : null
    // One that is set twice can hold either at a place, since not every command runs.
    this.known.set(name, this.known.has(name) && this.known.get(name) !== worth ? null : worth)
  }

  /** A word with the values of its variables put in, or `null` where one is not known. */
  private valueOf({ text, names, isComputed, isHome }: Word): string | null {
    if (isComputed || (isHome && !(this.isBash ? /^~(?:\/|$)/ : /^~(?:[\\/]|$)/).test(text))) return null
    // A quoted `~` is a name like any other, which the rest of the path must not hide.
    let value = this.isBash && !isHome && text.startsWith('~') ? './' : ''
    let end = 0
    for (const { at, length, name } of names) {
      const known = name === null ? null : (this.known.get(name) ?? null)
      if (known === null) return null
      value += text.slice(end, at) + known
      end = at + length
    }
    value += text.slice(end)
    return value.length > longest ? null : value
  }

  /** The path written in full, seen from a folder. */
  placeOf(written: string, from: string | null): string | null {
    let path = this.isWindows || !this.isBash ? written.replaceAll('\\', '/') : written
    if (this.isWindows && this.isBash) path = path.replace(/^\/([A-Za-z])(?=\/|$)/, '$1:')
    if (path.length > longest || (this.isWindows && /^[A-Za-z]:[^/]/.test(path))) return null
    // Another store of PowerShell's than the files, such as `env:`.
    if (!this.isBash && /^[^/]*:/.test(path) && !/^[A-Za-z]:/.test(path)) return null
    if (this.isWindows && !this.isBash && /^\/(?!\/)/.test(path)) {
      const drive = /^[A-Za-z]:/.exec(from ?? '')?.[0]
      if (drive === undefined) return null
      path = drive + path
    }
    const full = this.isWindows ? /^(?:~(?=\/|$)|[A-Za-z]:(?=\/|$)|\/(?=\/[^/])|(?=\/))/ : /^(?:~(?=\/|$)|(?=\/))/
    if (!full.test(path)) {
      if (from === null) return null
      path = `${from}/${path}`
      if (path.length > longest) return null
    }
    const root = full.exec(path)?.[0] ?? ''
    const segments: string[] = []
    for (const segment of path.slice(root.length).split('/')) {
      if (segment === '' || segment === '.') continue
      if (segment !== '..') segments.push(segment)
      else if (segments.pop() === undefined && root === '~') return null
    }
    if (root === '~' && segments.length === 0) return root
    return `${root.toUpperCase()}/${segments.join('/')}`
  }
}
