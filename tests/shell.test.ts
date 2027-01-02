// A shell command taken apart. What each command holds is worked out by hand from Bash's manual and from PowerShell's
// own page about quoting, never from what the reader answers.
import { expect, test } from 'claude-code/testing'
import { type Command, gitCallOf, readShell, type Shell, startedBy, valuesOf } from '../mod/core/shell.ts'

const bash = (text: string, folder = '/shop'): Shell => readShell(text, false, folder)
const powerShell = (text: string): Shell => readShell(text, true, 'C:/shop')
/** The words of each command, with a dot between two and `^` for the sign that marks what the shell puts in. */
const wordsOf = ({ commands }: Shell) => commands.map(({ words }) => words.join('·').replaceAll('\0', '^'))
const lastFolder = ({ commands }: Shell) => commands.at(-1)?.folder

/** Each command beside what is expected of it, so that a failure names the command. */
function holds(read: (text: string) => unknown, cases: readonly (readonly [string, unknown])[]): void {
  expect(cases.map(([text]) => [text, read(text)])).toEqual(cases)
}

test('the quotes of Bash are taken off, and what the shell puts in is marked', () => {
  holds(
    (text) => wordsOf(bash(text)),
    [
      [`echo 'a b' "c d" e\\ f a'b'"c"d '' `, ['echo·a b·c d·e f·abcd·']],
      [`echo "say \\"hi\\"" 'a\\b' "a\\b" "a\\\\b" "it's"`, ['echo·say "hi"·a\\b·a\\b·a\\b·it\'s']],
      [`echo $f "$f/x" '$f' \\$f "\\$f" "\${f%.md}" *.md $5 $?`, ['echo·^$f·^$f/x·$f·$f·$f·^${f%.md}·*.md·$5·$?']],
      [`echo $'a\\'b' c; d`, ["echo·$a\\'b·c", 'd']],
      ['echo "a\nb" c\\\nd \\\n e', ['echo·a\nb·cd·e']],
      ['echo a#b # c; rm d\necho "#e"', ['echo·a#b', 'echo·#e']],
      ['git commit -m "Scope: a; b && c | d > e"', ['git·commit·-m·Scope: a; b && c | d > e']],
      [`find . -exec grep x {} \\;`, ['find·.·-exec·grep·x·{}·;']],
    ],
  )
})

test('every command of a list, a loop, a choice, a group and a function is found, wherever it stands', () => {
  holds(
    (text) => wordsOf(bash(text)),
    [
      ['a && b || c; d & e |& f', ['a', 'b', 'c', 'd', 'e', 'f']],
      ['\na &&\n b |\n c\n\n# note\nd\n', ['a', 'b', 'c', 'd']],
      ['! time git push', ['git·push']],
      ['if a; then b; elif c; then d; else e; fi', ['a', 'b', 'c', 'd', 'e']],
      ['while a; do b; done; until c; do { d; }; done', ['a', 'b', 'c', 'd']],
      ['(a; b) | c', ['a', 'b', 'c']],
      ['f() { a; }; g ()\n{\n b\n}\nfunction h { c; }', ['a', 'b', 'h·{·c']],
      ['coproc a; b', ['a', 'b']],
      ['sh -c "a; b" && eval "c d"', ['sh·-c·a; b', 'a', 'b', 'eval·c d', 'c·d']],
      ["bash <<'E'\na\nE\nb", ['bash', 'a', 'b']],
    ],
  )
})

test('what the shell runs within a word stands before it, and in single quotes it is text', () => {
  holds(
    (text) => wordsOf(bash(text)),
    [
      ['git commit -m "a $(rm x) b"', ['rm·x', 'git·commit·-m·a ^$(rm x) b']],
      ['git commit -m "a `rm x` b"', ['rm·x', 'git·commit·-m·a ^`rm x` b']],
      ["git commit -m 'a $(rm x) `b`' \"\\$(c) \\`d\\`\"", ['git·commit·-m·a $(rm x) `b`·$(c) `d`']],
      ['git add `ls`', ['ls', 'git·add·^`ls`']],
      ['git commit -F - <<E\n$(rm x)\nE', ['rm·x', 'git·commit·-F·-']],
      ["git commit -F - <<'E'\n$(rm x)\nE", ['git·commit·-F·-']],
      ['a "$(b "$(c ")")")"', ['c·)', 'b·^$(c ")")', 'a·^$(b "$(c ")")")']],
      ['a "${x:-$(b)}" $((1 + (2 * 3)))', ['b', 'a·^${x:-^$(b)}·^$((1 + (2 * 3)))']],
      ['a <(b) > >(c)', ['b', 'c', 'a·^<(b)']],
      ["a \"$(b # it's\n)\" c", ['b', "a·^$(b # it's\n)·c"]],
    ],
  )
})

test('a text that `cat` prints from a heredoc within a word stands in that word', () => {
  holds(
    (text) => wordsOf(bash(text)),
    [
      ["a \"$(cat <<'E'\nit's )\n$x\nE\n)\" b", ['cat', "a·it's )\n$x·b"]],
      ['a "$(cat <<E\nsee $x\nE\n)"', ['cat', 'a·see ^$x']],
      ['a "$(cat b)"', ['cat·b', 'a·^$(cat b)']],
    ],
  )
})

test('a backtick that the shell runs in double quotes or in an open heredoc is told from every other', () => {
  holds(
    (text) => bash(text).commands.some(({ hasQuotedBacktick }) => hasQuotedBacktick),
    [
      ['git commit -m "the `start` page"', true],
      ['cat <<EOF\nthe `start` page\nEOF', true],
      ["git commit -m 'the `start` page'", false],
      ['echo "the \\`start\\` page"', false],
      ["cat <<'EOF'\nthe `start` page\nEOF", false],
      ['echo `date` "$(date)"', false],
    ],
  )
})

test('a command runs in the folder the changes before it lead to, and in null where the text does not tell', () => {
  holds(
    (text) => lastFolder(bash(text)),
    [
      ['cd src && a', '/shop/src'],
      ['cd /other; a; cd x; b', '/other/x'],
      ['(cd src; a); b', '/shop'],
      ['a "$(cd src && b)"', '/shop'],
      ['{ cd src; }; a', '/shop/src'],
      ['cd; a', '~'],
      ['D=/other; cd "$D/x" && a', '/other/x'],
      ['cd "$D" && a', null],
      ['D=$(pwd); cd "$D" && a', null],
      ['D=/x; D=/y; cd $D; a', null],
      ['cd - && a', null],
      ['pushd src; popd; a', null],
      ['cd "$D"; cd /other; a', '/other'],
    ],
  )
  expect(lastFolder(bash('cd /c/other && a', 'C:/shop'))).toBe('c:/other')
  holds(
    (text) => lastFolder(powerShell(text)),
    [
      ['Set-Location -Path "D:\\my shop"; a', 'D:\\my shop'],
      ['cd src; a', 'C:/shop/src'],
      ['sl /x; a', 'C:/x'],
      ["$D = 'D:/x'; cd $d; a", 'D:/x'],
      ['Push-Location D:/x; Pop-Location; a', null],
    ],
  )
})

test('a redirect stands with its command, that of a group on one without words, and a heredoc with its text', () => {
  const read = ({ words, redirects }: Command) => [words.join('·'), ...redirects.map(({ operator, target }) => `${operator} ${target}`)]
  holds(
    (text) => bash(text).commands.map(read),
    [
      ['a > x 2>> "y z" b2>&1 </dev/null', [['a·b2', '> x', '>> y z', '>& 1', '< /dev/null']]],
      ['a &> x; > y', [['a', '> x'], ['', '> y']]],
      ['{ a; } > x', [['a'], ['', '> x']]],
      ["echo 'a > b' e\\>f <<< 'c d'", [['echo·a > b·e>f', '<<< c d']]],
      ["cat <<'E' > x && b\n$(c) ' \" &&\nE", [['cat', '<< $(c) \' " &&\n', '> x'], ['b']]],
      ['cat <<-E\n\ta\n\tE\nb', [['cat', '<< \ta\n'], ['b']]],
      ['a <<X; b <<Y\n1\nX\n2\nY\nc', [['a', '<< 1\n'], ['b', '<< 2\n'], ['c']]],
      ["python <<'E'\nE\nb", [['python', '<< '], ['b']]],
    ],
  )
})

test('a command knows whether a pipe, or the group or the function around it, hands it its input', () => {
  holds(
    (text) => bash(text).commands.flatMap(({ words, isFed }) => (isFed ? [words[0]] : [])),
    [
      ['a; b | c | d; e || f', ['c', 'd']],
      ['a |\n b', ['b']],
      ['a | while read l; do b; done; c', ['read', 'b']],
      ['{ a; } < x; b', ['a']],
      ['while read l; do a; done < x', ['read', 'a']],
      ['f() { a; }; b', ['a']],
      ['a | b "$(c)"', ['c', 'b']],
    ],
  )
})

test('a word reads as each value the text gives its variables, and as none where the shell works one out', () => {
  const read = (text: string): unknown => {
    const { commands, variables } = bash(text)
    return valuesOf(commands.at(-1)?.words[1] ?? '', variables)
  }
  holds(read, [
    ['a "x $y"', null],
    ['Y=1; a "x $Y"', ['x 1']],
    ['Y=1; Y=2; a "x ${Y}"', ['x 1', 'x 2']],
    ['export Y=1; a "$Y$Y"', ['11']],
    ['Y=$(b); a "$Y"', null],
    ['Y=(1 2); a "${Y[@]}"', null],
    ['Y=1; Y+=2; a "$Y"', null],
    ['Y=1; Y="$Y:2"; a "$Y"', null],
    ["Y=1; a 'x $Y'", ['x $Y']],
  ])
})

test('a text without the end of a quote or a bracket is not whole', () => {
  for (const text of ['a; b "c', "a\nb 'c", 'a; b $(c', 'a "`b"', '(a; b']) expect([text, bash(text).isWhole]).toEqual([text, false])
  for (const text of ['a "b"', 'case $x in a) b;; esac', '(a; b)', '# it\'s']) expect([text, bash(text).isWhole]).toEqual([text, true])
})

test('the program is found behind each word that only starts it, and git behind its own options', () => {
  const programOf = (text: string) => {
    const { program, args, isElsewhere } = startedBy(bash(text).commands[0]?.words ?? [])
    return `${program}·${args.join('·')}${isElsewhere ? ' elsewhere' : ''}`
  }
  holds(programOf, [
    ['timeout -k 5 20 nice -n 5 /usr/bin/Git.exe push', 'git·push'],
    ['A=1 env -u HOME B=2 sudo -u ada git push', 'git·push'],
    ['command -v git', 'command·-v·git'],
    ['env -u HOME', 'env·-u·HOME'],
    ['env -C /other git push', 'git·push elsewhere'],
    ['GIT_DIR=/other/.git git push', 'git·push elsewhere'],
  ])
  const folderOf = (text: string) => {
    const { commands, variables } = bash(text)
    const [command] = commands.slice(-1)
    return command === undefined ? undefined : gitCallOf(command, variables, false)?.folder
  }
  holds(folderOf, [
    ['git -c a.b=c -C src -C x push', '/shop/src/x'],
    ['git -C "$D" push', null],
    ['git --work-tree /other push', null],
    ['export GIT_DIR=/other/.git; git push', null],
    ['env -C /other git -C /shop push', null],
  ])
})

test('a command of PowerShell is found by its words, and what stands in a string or a comment is none', () => {
  holds(
    (text) => [wordsOf(powerShell(text)), powerShell(text).isWhole],
    [
      ['if (a) { git push }', [['if', 'a', 'git·push'], true]],
      ['$b = git push 2>&1 | c', [['git·push', 'c'], true]],
      ['"b $(git push)"', [['git·push'], true]],
      ['git commit -m "git push later" \'$x; b\'', [['git·commit·-m·git push later·$x; b'], true]],
      ["git commit -m @'\nit's; git push\n(\n'@ -a", [["git·commit·-m·it's; git push\n(·-a"], true]],
      ['git commit `\n  -a # ; git push\n<# git push\n #> b', [['git·commit·-a', 'b'], true]],
      ['a "b`nc" d`te "`$x $X"', [['a·b\nc·d\te·$x ^$x'], true]],
      ['a; b "c', [['a', 'b·c'], false]],
    ],
  )
  expect(powerShell('git push (a) b').commands.map(({ isParted }) => isParted)).toEqual([true, false, false])
})

test('a value of PowerShell starts no program, and a variable that is set by a plain text in quotes alone reads as it', () => {
  const read = (text: string) => {
    const shell = powerShell(text)
    return [wordsOf(shell), valuesOf('\0$x', shell.variables)]
  }
  holds(read, [
    ['$X = "a"\nb', [['b'], ['a']]],
    ["$x = 'a' # c\r\nb", [['b'], ['a']]],
    ["[string]$x = @'\na\nb\n'@\nb", [['b'], ['a\nb']]],
    ['$x = "a $y"\nb', [['b'], null]],
    ['$x = "a" + "b"\nb', [['b'], null]],
    ['$x = 5\nb', [['b'], null]],
    ['$x = $true\nb', [['b'], null]],
    ['$x = "a", "b"\nb', [['b'], null]],
    ['$x = @("a", 5)\nb', [['b'], null]],
    ['$x = Get-Text\nb', [['Get-Text', 'b'], null]],
    ['$x = (Get-Text a)\nb', [['Get-Text·a', 'b'], null]],
    ['"a"\nif ($a -eq "c") { b }', [['if', 'b'], null]],
    // Each further way to set one counts
    ['$x = "a"; $x += "b"', [[], null]],
    ['$x = "a"; $x+="b"', [[], null]],
    ['$x = "a"; $y, $x = "b", "c"', [[], null]],
    ['$x = "a"; $x = $y = "b"', [[], null]],
    ['$y = $x = "a"', [[], ['a']]],
    // Behind `&` a value names a program, and a method can write a file.
    ['& "C:/git.exe" push', [['C:/git.exe·push'], null]],
    ['$x = & $git push', [['^$git·push'], null]],
    ['$x = $y = git push', [['git·push'], null]],
    ['7z a b', [['7z·a·b'], null]],
    ['$x = [IO.File]::WriteAllText("a", "b")', [['[IO.File]::WriteAllText'], null]],
    ['$x = "a".Trim()', [['a.Trim'], null]],
    ['"a" > b', [[''], null]],
  ])
})
