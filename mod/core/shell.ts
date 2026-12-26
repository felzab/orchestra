// A shell command taken apart, for whoever has to judge what it would do. Bash is read by its manual, once from left to
// right and first into nodes: which folder a command runs in depends on what stands behind it too, as in
// `cd shop || exit 1`. PowerShell is only split into its commands, with the variables set to a text in quotes, since three
// guards alone ask for its words.

/** One simple command of the whole, such as each side of a pipe. */
interface ShellPart {
  /**
   * The program and its arguments, their quotes taken off. What the shell would put in stands as it is written: a
   * variable such as `$f`, a `$(...)`, a pattern such as `*.md` or `{a,b}`, a rare escape such as `$'\x41'`. Empty where
   * a redirect stands without a program, which one of a loop or a group does too.
   */
  readonly words: readonly string[]
  /**
   * The words once more, with a NUL in front of the `$` of each variable that the shell puts in, and in PowerShell of
   * each `$(...)` in a string too: a `$` in single quotes has none. One of Bash's own, such as `$1` or `$?`, has none
   * either.
   */
  readonly filled: readonly string[]
  /** In PowerShell, whether an opening bracket ended it in its middle, so that more of it stands behind that bracket. */
  readonly isParted: boolean
  /**
   * In Bash, each with its operator as it is written, its number included, such as `2>`. For `2>&1` that is `2>&` with
   * the target `1`. A heredoc is `<<` with its text as the target, empty where it has none. PowerShell has none here: its
   * `>` stands among the words.
   */
  readonly redirects: readonly Redirect[]
  /**
   * The folder it runs in, or `null` where the command does not tell. It is written in full, with `/` between its parts
   * and every `..` resolved; it opens with `~` in the home folder, and on Windows with the drive for `/c/shop` too. A
   * `cd` is taken to succeed. In PowerShell the command does not tell it behind a change of folder that stands in a
   * bracket or names none, nor behind one whose target holds a pattern, a variable without one written value or, on
   * Windows, opens with `/`.
   */
  readonly folder: string | null
  /** In Bash, whether a pipe hands it its input, or a redirect of the loop or group it stands in. */
  readonly isAfterPipe: boolean
  /**
   * In Bash, `captured` where what it prints becomes part of a word, as in `$(...)`, and `alone` where it is neither that nor
   * part of a pipe, a loop, a choice, a function, a group with a redirect or a shell of its own, nor stands behind `||`: what
   * it prints then comes in its turn, and it runs unless one before it failed. PowerShell's are all `within`.
   */
  readonly stands: 'alone' | 'within' | 'captured'
}

interface Redirect {
  readonly operator: string
  readonly target: string
  /** The target as `ShellPart.filled` gives a word. */
  readonly filled: string
}

export interface ShellCommand {
  /**
   * In Bash a command within a `$(...)`, backticks, a `<(...)` or a `>(...)` is a part of its own, before the one that uses it. In
   * PowerShell each bracket ends a part, so what stands behind one is another, and a double-quoted string is one word
   * with any `$(...)` in it.
   */
  readonly parts: readonly ShellPart[]
  /**
   * In Bash, each operator, opening bracket and opening keyword outside quotes, as they follow: `&&`, `|`, `;`, `\n` for a
   * line break between two commands, `(` or `for`. A `$(` or a backtick is one wherever the shell runs what follows it,
   * within double quotes and in a heredoc too, and none in single quotes, behind a backslash or in a heredoc whose
   * delimiter is quoted. One command alone has none.
   */
  readonly joints: readonly string[]
  /**
   * In Bash, each variable set anywhere in the command, a loop's and one set for a part alone included, with the values
   * that are written out: a loop gives several, and one the command works out gives none. In PowerShell, each plain
   * `$name = ...`, its name in small letters since case tells none apart, with the values that are one text in quotes.
   */
  readonly variables: Readonly<Record<string, readonly string[]>>
  /**
   * In Bash, the values of the same variables that the command works out, each as it is written, such as `$(date)`, and
   * empty for a `+=`. PowerShell has none here.
   */
  readonly computed: Readonly<Record<string, readonly string[]>>
  /**
   * In Bash, whether a backtick stands inside a double-quoted string, or inside a heredoc whose delimiter is not quoted,
   * where the shell runs what follows it. One behind a backslash is text and does not count.
   */
  readonly hasQuotedBacktick: boolean
  /** Whether it could be read to its end. Otherwise the parts are those before the place where the reading stopped. */
  readonly isWhole: boolean
  /**
   * In Bash, where a form that the reader does not know stopped it: what stands behind that place, and the command it lies
   * in, split at each blank, joint and bracket and with its quotes taken off, which is enough to see what it names and not
   * how it runs. None has a folder. There is none where a quote or a loop has no end, nor in PowerShell: both shells run
   * nothing of that.
   */
  readonly unread: readonly ShellPart[]
}

/** The command as its shell would take it apart, `folder` being where it starts. */
export function readShell(command: string, tool: 'Bash' | 'PowerShell', folder: string): ShellCommand {
  const isWindows = /^[A-Za-z]:[\\/]/.test(folder)
  const start = placeOf(folder, null, isWindows)
  if (tool === 'PowerShell') return readPowerShell(command, start, isWindows)
  const notes: Notes = { read: [], joints: [], hasQuotedBacktick: false, moves: 0 }
  const reader = new BashReader(command, notes)
  let isWhole = true
  let unread: readonly ShellPart[] = []
  try {
    reader.list([])
  } catch (error) {
    if (!(error instanceof Unreadable)) throw error
    isWhole = false
    if (error instanceof UnknownForm) unread = splitUnread(command.slice(reader.began))
  }
  const walk = new Walk(isWindows)
  walk.run({ kind: 'list', nodes: notes.read }, start, false)
  const { parts, variables, computed } = walk
  const { joints, hasQuotedBacktick } = notes
  return { parts, joints, variables: Object.fromEntries(variables), computed: Object.fromEntries(computed), hasQuotedBacktick, isWhole, unread }
}

/** What opens or joins a command and is no program itself. */
const leading = /^(?:!|time|if|then|elif|else|while|until|do|coproc|function)$/

/** A text of Bash that cannot be read, as `ShellCommand.unread` gives it. */
function splitUnread(text: string): readonly ShellPart[] {
  const plain = text.replace(/\\\n/g, ' ').replace(/\d*[<>]&[\d-]+/g, ' ').replace(/&>|>\|/g, '>').replace(/["'\\]/g, '')
  return plain.split(/[\n;|&(){}`]+/).flatMap((piece) => {
    const redirects = [...piece.matchAll(/>>?\s*([^\s<>]+)/g)].map(([, target = '']) => ({ operator: '>', target, filled: target }))
    const given = piece.replace(/\d*[<>]+\s*[^\s<>]*/g, ' ').split(/\s+/).filter((word) => word !== '')
    const from = given.findIndex((word) => !leading.test(word))
    const words = from < 0 ? [] : given.slice(from)
    if (words.length + redirects.length === 0) return []
    return [{ words, filled: words, isParted: false, redirects, folder: null, isAfterPipe: false, stands: 'within' }]
  })
}

/** What stops the reading, as a quote or a loop without its end, behind which Bash runs nothing. It never leaves this file. */
class Unreadable extends Error {}

/** Something the reader does not know, which Bash may well run. */
class UnknownForm extends Unreadable {}

/** What a reader, and each one it starts for a text within, writes down beside the nodes. */
interface Notes {
  /**
   * What was read to its end and is part of nothing larger that was. Where the reading stopped these are the commands
   * before that.
   */
  readonly read: Node[]
  readonly joints: string[]
  hasQuotedBacktick: boolean
  /** How many changes of folder were read that reach what follows them. */
  moves: number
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

/** The word as `ShellPart.filled` gives it. */
const filledOf = ({ text, names }: Word): string =>
  names
    .filter(({ at, name }) => name !== null || text[at + 1] === '{')
    .reduceRight((filled, { at }) => `${filled.slice(0, at)}\0${filled.slice(at)}`, text)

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
      /** What it sets for those behind it though it has words, as `export` does. */
      readonly declared: readonly Setting[]
      readonly inner: readonly Node[]
    }
  /** Each side of a pipe runs in a shell of its own, so that its `cd` ends with it. */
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
  /** A function's body runs where the function is called. */
  | { readonly kind: 'loop' | 'function'; readonly body: Node; readonly hasMoves: boolean }
  /** A loop or a group with redirects of its own. */
  | {
      readonly kind: 'fed'
      readonly node: Node
      readonly redirects: readonly Redirect[]
      readonly inner: readonly Node[]
    }

/** What sets variables or runs commands within it and is no program itself. */
const settingNode = (settings: readonly Setting[], inner: readonly Node[]): Node => ({
  kind: 'command',
  words: [],
  redirects: [],
  settings,
  declared: [],
  inner,
})

/** A heredoc whose text begins behind the line it is named in. */
interface Heredoc {
  readonly redirect: { readonly operator: string; target: string; filled: string }
  readonly delimiter: string
  readonly isQuoted: boolean
  readonly hasTabs: boolean
  readonly inner: Node[]
}

const bashMoves: readonly string[] = ['cd', 'pushd', 'popd']
const declaring: readonly string[] = ['export', 'declare', 'typeset', 'local', 'readonly']

class BashReader {
  private at = 0
  private readonly text: string
  private readonly notes: Notes
  private waiting: Heredoc[] = []
  /** Where the last command began that stands in no other. */
  began = 0

  constructor(text: string, notes: Notes) {
    this.text = text
    this.notes = notes
  }

  private get char(): string | undefined {
    return this.text[this.at]
  }

  private get next(): string | undefined {
    return this.text[this.at + 1]
  }

  private has(expected: string): boolean {
    return this.text.startsWith(expected, this.at)
  }

  /** What the pattern matches here, and the place moves behind it. The pattern is a sticky one. */
  private take(pattern: RegExp): RegExpExecArray | null {
    pattern.lastIndex = this.at
    const match = pattern.exec(this.text)
    if (match !== null) this.at += match[0].length
    return match
  }

  private takeIf(expected: string): boolean {
    if (!this.has(expected)) return false
    this.at += expected.length
    return true
  }

  private expect(expected: string): void {
    if (!this.takeIf(expected)) this.refuse()
  }

  private refuse(): never {
    throw new UnknownForm()
  }

  /** The commands from here to `end`, and the place moves behind it. */
  private within(end: string): Node {
    const node = this.list([end])
    if (this.char === undefined) throw new Unreadable()
    this.at += end.length
    return node
  }

  /** Reads a node, which then stands in the notes in place of those read within it. */
  private kept(work: () => Node): Node {
    const { read } = this.notes
    const from = read.length
    const node = work()
    read.splice(from, read.length, node)
    return node
  }

  /** Reads what runs in a shell of its own, so that its `cd` does not reach what follows. */
  private apart(work: () => Node): Node {
    const { moves } = this.notes
    const node = work()
    this.notes.moves = moves
    return { kind: 'apart', node }
  }

  /** Reads what does not run once and here, with whether it changes the folder. */
  private elsewhere(kind: 'loop' | 'function', work: () => Node): Node {
    const { moves } = this.notes
    const body = work()
    return { kind, body, hasMoves: this.notes.moves > moves }
  }

  /** The commands up to one of the ends, or to the end of the text where there is none. */
  list(ends: readonly string[]): Node {
    const nodes: Node[] = []
    let isJoined = true
    for (;;) {
      const isNewLine = this.lineBreaks()
      if (ends.length === 0) this.began = this.at
      if (this.char === undefined || this.endAt(ends) !== undefined) return { kind: 'list', nodes }
      if (isNewLine && nodes.length > 0 && !isJoined) this.notes.joints.push('\n')
      else if (!isJoined) this.refuse()
      const { moves } = this.notes
      nodes.push(
        this.kept(() => {
          const node = this.chain()
          this.blank()
          return this.char === '&' ? { kind: 'apart', node } : node
        }),
      )
      const joint = this.take(/&|;(?!;)/y)?.[0]
      isJoined = joint !== undefined
      if (joint !== undefined) this.notes.joints.push(joint)
      if (joint === '&') this.notes.moves = moves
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
    const nodes = [this.kept(() => this.command())]
    for (;;) {
      this.blank()
      const operator = this.take(/\|&|\|(?!\|)/y)?.[0]
      if (operator === undefined) break
      this.notes.joints.push(operator)
      this.lineBreaks()
      nodes.push(this.kept(() => this.command()))
    }
    let [node] = nodes
    if (node === undefined || nodes.length > 1) {
      this.notes.moves = moves
      node = { kind: 'pipe', nodes }
    }
    return isNot ? { kind: 'not', node } : node
  }

  private command(): Node {
    this.blank()
    if (this.has('((')) return this.redirected(this.sum('(('))
    if (this.char === '(') {
      this.open('(')
      return this.redirected(this.apart(() => this.within(')')))
    }
    const keyword = this.take(
      /(?:\{|\}|\[\[|if|then|elif|else|fi|for|while|until|do|done|case|esac|function|select|coproc)(?=[\s;&|()<>]|$)/y,
    )?.[0]
    if (keyword === undefined) return this.simple()
    this.notes.joints.push(keyword)
    return this.redirected(this.compound(keyword))
  }

  private open(opener: string): void {
    this.at += opener.length
    this.notes.joints.push(opener)
  }

  private compound(keyword: string): Node {
    switch (keyword) {
      case '{':
        return this.within('}')
      case '[[':
        return this.condition()
      case 'if':
        return this.choice()
      case 'while':
      case 'until':
        return this.elsewhere('loop', () => {
          const test = this.upTo('do')
          return { kind: 'list', nodes: [test, this.upTo('done')] }
        })
      case 'for':
        return this.forEach()
      case 'case':
        return this.cases()
      case 'function':
        return this.named()
      default:
        return this.refuse()
    }
  }

  /** The commands up to the first of the keywords, which is passed over. */
  private upTo(...ends: string[]): Node {
    const node = this.list(ends)
    if (this.endAt(ends) === undefined) throw new Unreadable()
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
    const body = this.elsewhere('loop', () => {
      if (!this.takeWord('do')) this.refuse()
      return this.upTo('done')
    })
    return { kind: 'list', nodes: [settingNode(settings, inner), body] }
  }

  /** A function behind the word `function`, whose name brackets may follow. */
  private named(): Node {
    this.blank()
    this.wordHere([])
    this.take(/[ \t]*\([ \t]*\)/y)
    this.lineBreaks()
    return this.elsewhere('function', () => this.command())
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
      clauses.push({ test: null, body: this.upTo(';;', 'esac') })
      if (this.ended === 'esac') break
    }
    return { kind: 'list', nodes: [settingNode([], inner), { kind: 'choice', clauses, otherwise: null }] }
  }

  /** A `[[ ... ]]`, in which `<`, `>` and brackets compare and group. */
  private condition(): Node {
    const inner: Node[] = []
    for (;;) {
      this.take(/(?:[ \t\n]|\\\n)*/y)
      if (this.char === undefined) throw new Unreadable()
      if (this.takeWord(']]')) return settingNode([], inner)
      if (this.take(/[()|&]|[<>](?!\()/y) === null) this.wordHere(inner)
    }
  }

  /** A sum in `((...))`, of which only the commands within it are kept. */
  private sum(opener: string): Node {
    this.open(opener)
    const word = newWord()
    let depth = 0
    for (;;) {
      const { char } = this
      if (char === undefined) throw new Unreadable()
      if (char === ')' && depth === 0) {
        this.expect('))')
        return settingNode([], word.inner)
      }
      if (char === '(') depth += 1
      if (char === ')') depth -= 1
      if (!this.isExpanded(word, false)) this.at += char === '\\' ? 2 : 1
    }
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
    if (this.has('<(') || this.has('>(')) return false
    const operator = this.take(/\d*(?:<<<|<<-?|<|>>|>&|>\||>)|&>>?/y)?.[0]
    if (operator === undefined) return false
    this.blank()
    if (!/<<-?$/.test(operator) || operator.endsWith('<<<')) {
      const word = this.wordHere(inner)
      redirects.push({ operator, target: word.text, filled: filledOf(word) })
      return true
    }
    const redirect = { operator: '<<', target: '', filled: '' }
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
        const line = this.take(/[^\n]*/y)?.[0] ?? ''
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
      redirect.filled = redirect.target
      if (isQuoted) continue
      const { read } = this.notes
      const from = read.length
      redirect.filled = filledOf(new BashReader(redirect.target, this.notes).expandAll(inner))
      // They stand in `inner`, which the command with the heredoc holds.
      read.length = from
    }
  }

  /** The text of a heredoc as it is written, with what the shell puts into it. */
  private expandAll(inner: Node[]): Word {
    const word = newWord(inner)
    while (this.char !== undefined) {
      const plain = this.take(/\\[^]?|[^\\$`]+/y)
      if (plain === null) this.isExpanded(word, true)
      else word.text += plain[0]
    }
    return word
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
        return this.elsewhere('function', () => this.command())
      }
      const word = this.wordHere(inner)
      const setting = words.length === 0 ? settingOf(word) : null
      if (setting === null) words.push(word)
      else settings.push(setting)
    }
    if (words.length + settings.length + redirects.length === 0) this.refuse()
    const name = words[0]?.text ?? ''
    if (bashMoves.includes(name)) this.notes.moves += 1
    const declared = declaring.includes(name) ? words.flatMap((word) => settingOf(word) ?? []) : []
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
        if (!this.has(`${char}(`)) return word
        this.substitution(word, `${char}(`)
      } else if (char === '\\') {
        if (this.next !== '\n') {
          word.text += this.next ?? '\\'
          word.isQuoted = true
        }
        this.at += 2
      } else if (char === "'") {
        const end = this.text.indexOf("'", this.at + 1)
        if (end < 0) throw new Unreadable()
        word.text += this.text.slice(this.at + 1, end)
        word.isQuoted = true
        this.at = end + 1
      } else if (char === '"') this.doubleQuoted(word)
      else if (char === '$' && this.next === "'") this.ansiQuoted(word)
      else if (!this.isExpanded(word, false)) {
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
      if (this.char === undefined) throw new Unreadable()
      elements.push(this.wordHere(word.inner))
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
      if (char === undefined) throw new Unreadable()
      if (char === '"') break
      if (char === '\\') {
        if (next !== '\n') word.text += next !== undefined && '$`"\\'.includes(next) ? next : `\\${next ?? ''}`
        this.at += 2
      } else this.isExpanded(word, true)
    }
    this.at += 1
  }

  /** A `$'...'` with the common escapes put in. Any other stays as it is written. */
  private ansiQuoted(word: Word): void {
    const [, text] = this.take(/\$'([^'\\]*(?:\\[\s\S][^'\\]*)*)'/y) ?? []
    if (text === undefined) throw new Unreadable()
    word.isQuoted = true
    word.text += text.replace(/\\([ntr'"\\])|\\[\s\S]/g, (written, common?: string) =>
      common === undefined ? written : ({ n: '\n', t: '\t', r: '\r' }[common] ?? common),
    )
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
      this.parameter(word.inner, isInQuotes)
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
      if (char === undefined) throw new Unreadable()
      if (char === '}') break
      if (char === '\\') this.at += 2
      else if (char === '"') this.doubleQuoted(word)
      else if (char === "'") {
        // Bash pairs these within a double-quoted string too, though it leaves them in the value there.
        const end = this.text.indexOf("'", this.at + 1)
        if (end < 0) throw new Unreadable()
        this.at = end + 1
      } else if (!this.isExpanded(word, isInQuotes)) this.at += 1
    }
    this.at += 1
  }

  private substitution(word: Word, opener: string): void {
    const from = this.at
    const { waiting } = this
    this.waiting = []
    this.open(opener)
    const node = this.apart(() => this.within(')'))
    // What is written into a `>(...)` is its input, as behind a pipe.
    word.inner.push(opener === '>(' ? { kind: 'pipe', nodes: [{ kind: 'list', nodes: [] }, node] } : node)
    this.waiting = waiting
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
      if (char === undefined) throw new Unreadable()
      if (char === '`') break
      const isEscaped = next !== undefined && (isInQuotes ? '$`\\"' : '$`\\').includes(next)
      command += isEscaped ? next : `\\${next ?? ''}`
      this.at += 2
    }
    this.at += 1
    word.inner.push(this.apart(() => new BashReader(command, this.notes).list([])))
    word.isComputed = true
    word.text += this.text.slice(from, this.at)
  }
}

/** Whether an `=` behind the word so far makes it the name of a variable. */
const isSettable = ({ text, isQuoted }: Word): boolean => !isQuoted && /^[A-Za-z_]\w*\+?$/.test(text)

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

const powerShellString = /'([^']*(?:''[^']*)*)'|"([^"`]*(?:(?:""|`[\s\S])[^"`]*)*)"/y
const powerShellMove = /^(?:(?:set|push|pop)-location|cd|chdir|sl|pushd|popd)$/i

/** A text of PowerShell outside single quotes, with a NUL where `ShellPart.filled` has one. */
const withFilled = (text: string): string => text.replace(/\$(?=[A-Za-z_{(])/g, '\0$')

/**
 * What PowerShell makes of the letter behind a backtick, in double quotes, in a `@"..."@` and outside both, by its page
 * `about_Special_Characters`. Any other stands for itself. The null of `` `0 `` is a space here, since a NUL marks a variable.
 */
const powerShellSigns: Readonly<Record<string, string>> = {
  ...{ '0': ' ', a: '\x07', b: '\b', e: '\x1b', f: '\f', n: '\n', r: '\r', t: '\t', v: '\v' },
}
const signOf = (letter: string): string => powerShellSigns[letter] ?? letter
/** A text of PowerShell with `withFilled` applied, with each sign for its backtick and letter. */
const withSigns = (text: string): string => text.replace(/`\0?([\s\S])/g, (_, letter: string) => signOf(letter))

/** The commands of PowerShell, told apart by what ends one, with no knowledge of its keywords. */
function readPowerShell(text: string, start: string | null, isWindows: boolean): ShellCommand {
  const commands: { filled: string[]; isInner: boolean; isParted: boolean }[] = []
  let [at, depth] = [0, 0]
  /** The words of the command that is read, as `ShellPart.filled` gives them. */
  let filled: string[] = []
  /** The pieces of the word that is read. */
  let pieces: string[] = []
  /** What each plain variable is set to, `null` for a value the command works out. */
  const settings = new Map<string, (string | null)[]>()
  const take = (pattern: RegExp): RegExpExecArray | null => {
    pattern.lastIndex = at
    const match = pattern.exec(text)
    if (match !== null) at += match[0].length
    return match
  }
  const takeString = (): string | null => {
    const quoted = take(powerShellString)
    if (quoted === null) return null
    const [, single, double = ''] = quoted
    return (
      single?.replaceAll("''", "'") ??
      withFilled(double).replace(/(["`])\0?([\s\S])/g, (_, before: string, letter: string) => (before === '`' ? signOf(letter) : letter))
    )
  }
  const endWord = (): void => {
    if (pieces.length > 0) filled.push(pieces.join(''))
    pieces = []
  }
  const endCommand = (isParted: boolean): void => {
    endWord()
    if (filled.length > 0) commands.push({ filled, isInner: depth > 0, isParted })
    filled = []
  }
  /** Reads one thing and answers whether it could. */
  const step = (): boolean => {
    const isStart = pieces.length === 0
    // A stream sent into another, such as `2>&1`, holds a `&` that ends nothing.
    if (take(/[^\S\n]+|`\r?\n|<#[\s\S]*?#>/y) !== null || (isStart && take(/#.*|[\d*]?>&\d/y) !== null)) {
      endWord()
      return true
    }
    // What a variable is set to can be a command.
    const setting = isStart && filled.length === 0 ? take(/\$(?:(\w+)|[\w:]+)\s*=\s*/y) : null
    if (setting !== null) {
      const from = at
      const value = takeString()?.replaceAll('\0', '') ?? null
      const isAlone = take(/[^\S\n]*(?=[;\n})#]|$)/y) !== null
      at = from
      const name = setting[1]?.toLowerCase()
      if (name !== undefined) settings.set(name, [...(settings.get(name) ?? []), isAlone ? value : null])
      return true
    }
    const opener = isStart ? take(/@(['"])[^\S\n]*\n/y) : null
    if (opener !== null) {
      const [, quote = ''] = opener
      const end = text.indexOf(`\n${quote}@`, at - 1)
      if (end < 0) return false
      const written = text.slice(at, end)
      pieces.push(quote === '"' ? withSigns(withFilled(written)) : written)
      at = end + 3
      return true
    }
    const quoted = takeString()
    if (quoted !== null) {
      pieces.push(quoted)
      return true
    }
    const variable = take(/\$\{[^{}]*\}/y)
    const bracket = variable === null ? take(/[$@]?[({]|[)}\n;|&]/y)?.[0] : undefined
    if (bracket !== undefined) {
      endCommand(/[({]/.test(bracket))
      if (/[({]/.test(bracket)) depth += 1
      if (/[)}]/.test(bracket)) depth -= 1
      return depth >= 0
    }
    const plain = variable ?? take(/`([\s\S])|\$[A-Za-z_]?|[@#`]|<(?!#)|[^\s'"`$@#(){};|&<]+/y)
    if (plain === null) return false
    pieces.push(plain[1] === undefined ? withFilled(plain[0]) : signOf(plain[1]))
    return true
  }
  let isWhole = true
  while (at < text.length && isWhole) isWhole = step()
  if (isWhole) {
    endCommand(false)
    isWhole = depth === 0
  }
  /** The one value of a variable, or `null`. */
  const knownOf = (name = ''): string | null => {
    const values = settings.get(name.toLowerCase()) ?? []
    return values.length === 1 ? (values[0] ?? null) : null
  }
  let folder = start
  const parts = commands.map(({ filled: read, isInner, isParted }): ShellPart => {
    const words = read.map((word) => word.replaceAll('\0', ''))
    const part = { words, filled: read, isParted, redirects: [], folder, isAfterPipe: false, stands: 'within' } as const
    if (powerShellMove.test(words[0] ?? '')) {
      const [given = '', ...more] = words.slice(1).filter((word) => !/^-(?:Path|LiteralPath)$/i.test(word))
      const target = given.replace(
        /\$(?:(\w+)|\{(\w+)\})/g,
        (written, plain?: string, braced?: string) => knownOf(plain ?? braced) ?? written,
      )
      // `/shop` lies on the drive PowerShell stands on, and a `$`, a pattern and a second word are not worked out.
      // `cd -` and an option alone, as in `Pop-Location -PassThru`, name no folder.
      const isPlain = !isInner && more.length === 0 && !/^(?:$|[-+])|[$*?[]/.test(target)
      folder = isPlain && !(isWindows && /^[\\/]/.test(target)) ? placeOf(target, folder, isWindows) : null
    }
    return part
  })
  const variables = Object.fromEntries(
    [...settings].map(([name, values]) => [name, values.filter((value) => value !== null)]),
  )
  return { parts, joints: [], variables, computed: {}, hasQuotedBacktick: false, isWhole, unread: [] }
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
  readonly computed = new Map<string, string[]>()
  private stands: ShellPart['stands'] = 'alone'
  /** The one value of each variable by which a folder can be told, `null` where it is not known. */
  private readonly known = new Map<string, string | null>()
  private readonly isWindows: boolean

  constructor(isWindows: boolean) {
    this.isWindows = isWindows
  }

  run(node: Node, from: Folder, isFed: boolean): Outcome {
    // A list, a chain and a `!` leave each command to itself.
    if (['command', 'list', 'chain', 'not'].includes(node.kind)) return this.follow(node, from, isFed)
    return this.standing('within', () => this.follow(node, from, isFed))
  }

  /** What a command within a captured one prints is captured with it. */
  private standing<T>(stands: ShellPart['stands'], work: () => T): T {
    const before = this.stands
    if (before !== 'captured') this.stands = stands
    const done = work()
    this.stands = before
    return done
  }

  private follow(node: Node, from: Folder, isFed: boolean): Outcome {
    switch (node.kind) {
      case 'command':
        return this.command(node, from, isFed)
      case 'list': {
        let outcome: Outcome = { done: from, failed: from }
        for (const each of node.nodes) outcome = this.run(each, behind(outcome), isFed)
        return outcome
      }
      case 'pipe':
        for (const [index, each] of node.nodes.entries()) this.run(each, from, isFed || index > 0)
        return { done: from, failed: from }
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
        this.standing('captured', () => node.inner.map((each) => this.run(each, from, isFed)))
        const outcome = this.run(node.node, from, isFed || node.redirects.some(({ operator }) => /^0?</.test(operator)))
        this.parts.push({
          words: [],
          filled: [],
          isParted: false,
          redirects: node.redirects,
          folder: from ?? null,
          isAfterPipe: isFed,
          stands: this.stands,
        })
        return outcome
      }
    }
  }

  private chain(node: Extract<Node, { kind: 'chain' }>, from: Folder, isFed: boolean): Outcome {
    let { done, failed } = this.run(node.first, from, isFed)
    for (const { isOr, node: each } of node.rest) {
      if (isOr) {
        const right = this.standing('within', () => this.run(each, failed, isFed))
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
    this.standing('captured', () => node.inner.map((each) => this.run(each, from, isFed)))
    for (const setting of [...node.settings, ...node.declared]) this.note(setting)
    if (node.words.length === 0) {
      for (const setting of node.settings) this.learn(setting)
    }
    for (const setting of node.declared) this.learn(setting)
    if (node.words.length + node.redirects.length > 0) {
      this.parts.push({
        words: node.words.map(({ text }) => text),
        filled: node.words.map(filledOf),
        isParted: false,
        redirects: node.redirects,
        folder: from ?? null,
        isAfterPipe: isFed,
        stands: this.stands,
      })
    }
    const name = node.words[0]?.text ?? ''
    if (name === 'exit' || name === 'return') return { done: undefined, failed: undefined }
    return { done: this.targetOf(name, node.words.slice(1), from), failed: from }
  }

  /** Where the command leads, which for most is where it runs. */
  private targetOf(name: string, args: readonly Word[], from: Folder): Folder {
    if (from === undefined || !bashMoves.includes(name)) return from
    const [operand] = args
    if (operand === undefined) return name === 'cd' ? '~' : null
    // A `-`, and a `+1` of `pushd`, name a folder the shell remembers.
    if (name === 'popd' || args.length > 1 || /^[-+]\d*$/.test(operand.text) || operand.isPattern) return null
    const value = this.valueOf(operand)
    if (value === null) return null
    return placeOf(this.isWindows ? value.replace(/^\/([A-Za-z])(?=\/|$)/, '$1:') : value, from, this.isWindows)
  }

  /** Writes down the values of a variable for whoever judges the command. */
  private note({ name, values }: Setting): void {
    const [written, computed] = [this.variables.get(name) ?? [], this.computed.get(name) ?? []]
    for (const { isComputed, text } of values ?? []) (isComputed ? computed : written).push(text)
    if (values === null) computed.push('')
    this.variables.set(name, written)
    this.computed.set(name, computed)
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
    if (isComputed || (isHome && !/^~(?:\/|$)/.test(text))) return null
    // A quoted `~` is a name like any other, which the rest of the path must not hide.
    let value = !isHome && text.startsWith('~') ? './' : ''
    let end = 0
    for (const { at, length, name } of names) {
      const known = name === null ? null : (this.known.get(name) ?? null)
      if (known === null) return null
      value += text.slice(end, at) + known
      end = at + length
    }
    value += text.slice(end)
    return value
  }
}

/** The path written in full, seen from a folder, or `null` where it cannot be told. */
function placeOf(written: string, from: string | null, isWindows: boolean): string | null {
  let path = isWindows ? written.replaceAll('\\', '/') : written
  if (isWindows && /^[A-Za-z]:[^/]/.test(path)) return null
  const full = isWindows ? /^(?:~(?=\/|$)|[A-Za-z]:(?=\/|$)|\/(?=\/[^/])|(?=\/))/ : /^(?:~(?=\/|$)|(?=\/))/
  if (!full.test(path)) {
    if (from === null) return null
    path = `${from}/${path}`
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
