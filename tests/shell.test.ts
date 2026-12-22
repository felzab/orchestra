// A shell command taken apart. What each command holds is worked out by hand from Bash's manual and from PowerShell's
// own pages about parsing and quoting, never from what the reader answers.
import { expect, test } from 'claude-code/testing'
import { readShell, type ShellCommand } from '../mod/core/shell.ts'

const bash = (command: string, folder = '/shop'): ShellCommand => readShell(command, 'Bash', folder)
const powerShell = (command: string): ShellCommand => readShell(command, 'PowerShell', 'C:/shop')
/** The words of each part, with a dot between two. */
const wordsOf = ({ parts }: ShellCommand) => parts.map(({ words }) => words.join('·'))
const foldersOf = ({ parts }: ShellCommand) => parts.map(({ folder }) => folder)
const lastFolder = (read: ShellCommand) => foldersOf(read).at(-1)

/** Each command beside what is expected of it, so that a failure names the command. */
function holds(read: (command: string) => unknown, cases: readonly (readonly [string, unknown])[]): void {
  expect(cases.map(([command]) => [command, read(command)])).toEqual(cases)
}

test('one command is one part, with nothing beside it', () => {
  expect(bash('LC_ALL=C sort -u "my list.txt" 2> err.txt')).toEqual({
    parts: [
      {
        words: ['sort', '-u', 'my list.txt'],
        redirects: [{ operator: '2>', target: 'err.txt' }],
        folder: '/shop',
        variables: { LC_ALL: 'C' },
        isAfterPipe: false,
      },
    ],
    joints: [],
    variables: { LC_ALL: ['C'] },
    hasQuotedBacktick: false,
    faults: [],
  })
})

test('the quotes of Bash are taken off, and what the shell would put in stands as it is written', () => {
  holds(
    (command) => wordsOf(bash(command)),
    [
      [`echo 'a b' "c d" e\\ f a'b'"c"d '' `, ['echo·a b·c d·e f·abcd·']],
      [`echo "say \\"hi\\"" 'a\\b' "a\\b" "a\\\\b" "it's"`, ['echo·say "hi"·a\\b·a\\b·a\\b·it\'s']],
      [`echo $f "$f/x" '$f' \\$f "\${f%.md}" *.md {a,b} {}`, ['echo·$f·$f/x·$f·$f·${f%.md}·*.md·{a,b}·{}']],
      [`echo $'a\\tb\\'c\\x41\\101' $"d"`, ["echo·a\tb'cAA·d"]],
      ['echo "a\nb" c\\\nd \\\n e', ['echo·a\nb·cd·e']],
      ['echo a#b # c; rm d\necho "#e"', ['echo·a#b', 'echo·#e']],
      [`echo "\${f:-'}'}" "\${f:-"a}b"}" c`, [`echo·\${f:-'}'}·\${f:-"a}b"}·c`]],
      [`git commit -m "Scope: a; b && c | d > e"`, ['git·commit·-m·Scope: a; b && c | d > e']],
      ["git push origin '+main'", ['git·push·origin·+main']],
      [`find . -name '*.md' -exec grep x {} \\;`, ['find·.·-name·*.md·-exec·grep·x·{}·;']],
      ['env FOO=1 a; env | sort; echo if then } !x', ['env·FOO=1·a', 'env', 'sort', 'echo·if·then·}·!x']],
      ['echo $((1 + (2 * 3))) a; ((b = 3 > 2))', ['echo·$((1 + (2 * 3)))·a']],
      ['[[ a < b && $x =~ ^(a|b)(c)$ ]] && echo c', ['echo·c']],
    ],
  )
})

test('every command of a list, a loop, a choice and a function is a part, and what joins them stands in the joints', () => {
  holds(
    (command) => [wordsOf(bash(command)), bash(command).joints],
    [
      [
        'a && b || c; d & e',
        [
          ['a', 'b', 'c', 'd', 'e'],
          ['&&', '||', ';', '&'],
        ],
      ],
      [
        '(sleep 15; echo failed) |& rg failed',
        [
          ['sleep·15', 'echo·failed', 'rg·failed'],
          ['(', ';', '|&'],
        ],
      ],
      [
        '\na &&\n b\n\n# note\nc\n',
        [
          ['a', 'b', 'c'],
          ['&&', '\n'],
        ],
      ],
      ['! time -p git push', [['git·push'], ['!', 'time']]],
      [
        'if a; then b; elif c; then d; else e; fi',
        [
          ['a', 'b', 'c', 'd', 'e'],
          ['if', ';', ';', ';', ';', ';'],
        ],
      ],
      ['for f in 1 2; do a; done', [['a'], ['for', ';']]],
      ['for ((i=0; i<3; i++)); do a; done', [['a'], ['for', '((', ';']]],
      [
        'case $x in a|b) c ;; (*) d; esac',
        [
          ['c', 'd'],
          ['case', ';'],
        ],
      ],
      ['f() { a; }', [['a'], ['{', ';']]],
      // Of these three the first alone is an add and a commit joined by `&&`.
      ['git add a.ts && git commit -m "a; b"\n', [['git·add·a.ts', 'git·commit·-m·a; b'], ['&&']]],
      ['git add a.ts\ngit commit -m b', [['git·add·a.ts', 'git·commit·-m·b'], ['\n']]],
      [
        'while git add a.ts; do git commit -m b; done',
        [
          ['git·add·a.ts', 'git·commit·-m·b'],
          ['while', ';', ';'],
        ],
      ],
    ],
  )
})

test('what the shell runs within a word is a part before it and a joint, and in single quotes it is text', () => {
  holds(
    (command) => [wordsOf(bash(command)), bash(command).joints],
    [
      ['git commit -m "a $(rm x) b"', [['rm·x', 'git·commit·-m·a $(rm x) b'], ['$(']]],
      ['git commit -m "a `rm x` b"', [['rm·x', 'git·commit·-m·a `rm x` b'], ['`']]],
      ['git add `ls`', [['ls', 'git·add·`ls`'], ['`']]],
      ["git commit -m 'a $(rm x) `b`'", [['git·commit·-m·a $(rm x) `b`'], []]],
      ['git commit -m "a \\$(rm x) \\`b\\`"', [['git·commit·-m·a $(rm x) `b`'], []]],
      ["git commit -F - <<'E'\n$(rm x) `b`\nE", [['git·commit·-F·-'], []]],
      ['git commit -F - <<E\n$(rm x)\nE', [['rm·x', 'git·commit·-F·-'], ['$(']]],
      [
        'a "$(b "$(c ")")")"',
        [
          ['c·)', 'b·$(c ")")', 'a·$(b "$(c ")")")'],
          ['$(', '$('],
        ],
      ],
      [
        'a "${x:-$(b)}" $(( $(c) + 1 ))',
        [
          ['b', 'c', 'a·${x:-$(b)}·$(( $(c) + 1 ))'],
          ['$(', '$((', '$('],
        ],
      ],
      [
        'a <(b) > >(c)',
        [
          ['b', 'c', 'a·<(b)'],
          ['<(', '>('],
        ],
      ],
      [
        'a `b \\`c\\``',
        [
          ['c', 'b·`c`', 'a·`b \\`c\\``'],
          ['`', '`'],
        ],
      ],
    ],
  )
})

test('a backtick that the shell runs in double quotes or in an open heredoc is told from every other', () => {
  holds(
    (command) => bash(command).hasQuotedBacktick,
    [
      ['git commit -m "the `start` page"', true],
      ['cat <<EOF\nthe `start` page\nEOF', true],
      ['echo x > "${x:-`a`}"', true],
      ["git commit -m 'the `start` page'", false],
      ['echo "the \\`start\\` page"', false],
      ["cat <<'EOF'\nthe `start` page\nEOF", false],
      ['cat <<EOF\nthe \\`start\\` page\nEOF', false],
      ['echo `date` "$(date)"', false],
    ],
  )
})

test('a command runs in the folder the changes before it lead to, and in null where the command does not tell', () => {
  holds(
    (command) => foldersOf(bash(command)),
    [
      ['cd src && a', ['/shop', '/shop/src']],
      ['cd /other; a; cd ../x/./y; b', ['/shop', '/other', '/other', '/x/y']],
      ['(cd src; a); b', ['/shop', '/shop/src', '/shop']],
      ['{ cd src; a; }; b', ['/shop', '/shop/src', '/shop/src']],
      ['a "$(cd src && b)"', ['/shop', '/shop/src', '/shop']],
      ['cd src | a; b', ['/shop', '/shop', '/shop']],
      ['cd src & a', ['/shop', '/shop']],
      ['cd src || exit 1; a', ['/shop', '/shop', '/shop/src']],
      ['if ! cd src; then exit 1; fi; a', ['/shop', '/shop', '/shop/src']],
      ['cd; a; cd ~/x/../y; b', ['/shop', '~', '~', '~/y']],
      ['D=/other; cd "$D/x" && a', ['/shop', '/other/x']],
      ['export D=/other E=x && cd $D/$E && a', ['/shop', '/shop', '/other/x']],
      ['cd /other && for f in 1 2; do a; done', ['/shop', '/other']],
      [`cd '$D' && cd "~/x" && a`, ['/shop', '/shop/$D', '/shop/$D/~/x']],
      ['cd "$D" && a; cd /other; b', ['/shop', null, null, '/other']],
      ['D=$(pwd); cd "$D" && a', ['/shop', '/shop', null]],
      ['D=/x; D=/y; cd $D; a', ['/shop', null]],
      ['cd - && a', ['/shop', null]],
      ['cd s*c && a', ['/shop', null]],
      ['pushd src; popd; a', ['/shop', '/shop/src', null]],
      ['test -d x || cd y; a', ['/shop', '/shop', null]],
      ['if a; then cd x; fi; b', ['/shop', '/shop', null]],
      ['for f in 1 2; do a; cd ..; done; b', [null, null, null]],
      ['f() { cd x; }; f; b', [null, null, null]],
    ],
  )
})

test('on Windows a folder is written with its drive, by Git Bash and by PowerShell alike', () => {
  holds(
    (command) => lastFolder(bash(command, 'C:\\shop')),
    [
      ['a', 'C:/shop'],
      ['cd /c/other && a', 'C:/other'],
      ["cd 'd:\\other\\x' && a", 'D:/other/x'],
      ['cd /tmp && a', '/tmp'],
      ['cd ../.. && a', 'C:/'],
    ],
  )
  holds(
    (command) => lastFolder(powerShell(command)),
    [
      ['cd ..\\other; a', 'C:/other'],
      ['Set-Location -LiteralPath "D:\\my shop" -ErrorAction Stop; a', 'D:/my shop'],
      ['sl /x; a', 'C:/x'],
      ['(cd src); a', 'C:/shop/src'],
      ["$d = 'D:/x'; cd $d; a", 'D:/x'],
      ['if (b) { cd src }; a', null],
      ['cd env:; a', null],
    ],
  )
  // Elsewhere a drive is a name like any other.
  expect(lastFolder(bash('cd C:/x && a'))).toBe('/shop/C:/x')
})

test('a redirect stands with the command it belongs to, and one of a loop or a group on a part without words', () => {
  const read = ({ words, redirects, folder }: ShellCommand['parts'][number]) =>
    [words.join('·'), ...redirects.map(({ operator, target }) => `${operator} ${target}`), folder].join(', ')
  holds(
    (command) => bash(command).parts.map(read),
    [
      ['a > x 2>> "y z" b2>&1 </dev/null', ['a·b2, > x, 2>> y z, >& 1, < /dev/null, /shop']],
      ['a &> x 2>&1; > "$S/d.txt"', ['a, &> x, 2>& 1, /shop', ', > $S/d.txt, /shop']],
      ['cat <<< "a b"', ['cat, <<< a b, /shop']],
      [`echo 'a > b' "c > d" e\\>f`, ['echo·a > b·c > d·e>f, /shop']],
      ['cd /in; for f in 1 2; do cd /x; a; done > /out', ['cd·/in, /shop', 'cd·/x, ', 'a, /x', ', > /out, /in']],
      ['cd /in; { cd /x; a; } > /out', ['cd·/in, /shop', 'cd·/x, /in', 'a, /x', ', > /out, /in']],
    ],
  )
})

test('a heredoc is a redirect with its text, and the commands go on behind it', () => {
  const read = ({ words, redirects }: ShellCommand['parts'][number]) => [
    words.join('·'),
    ...redirects.map(({ target }) => target),
  ]
  holds(
    (command) => bash(command).parts.map(read),
    [
      ['python - <<EOF\nprint(1)\nEOF\nb', [['python·-', 'print(1)\n'], ['b']]],
      ['python <<EOF\nEOF', [['python', '']]],
      ["python <<'EOF'", [['python', '']]],
      ["cat <<'E' > x && b\n$(c) ' \" &&\nE", [['cat', '$(c) \' " &&\n', 'x'], ['b']]],
      ['cat <<-E\n\ta\n\tE\nb', [['cat', 'a\n'], ['b']]],
      ['a <<X; b <<Y\n1\nX\n2\nY\nc', [['a', '1\n'], ['b', '2\n'], ['c']]],
      ['cat <<E\na\\\nE\nE\nb', [['cat', 'a\\\nE\n'], ['b']]],
      ["a \"$(cat <<'E'\nit's )\nE\n)\" b", [['cat', "it's )\n"], ["a·$(cat <<'E'\nit's )\nE\n)·b"]]],
      ['a "$(cat <<E\nx\nE)"; b', [['cat', 'x\n'], ['a·$(cat <<E\nx\nE)'], ['b']]],
    ],
  )
})

test('a command knows whether a pipe or the group around it hands it its input', () => {
  holds(
    (command) => bash(command).parts.flatMap(({ words, isAfterPipe }) => (isAfterPipe ? [words[0]] : [])),
    [
      ['(a; b) | c | d; e || f', ['c', 'd']],
      ['a | while read l; do b; done', ['read', 'b']],
      ['{ a; } <<E\nx\nE', ['a']],
      ['{ a; } > >(b)', ['b']],
    ],
  )
})

test('each variable that is set stands with the values written out', () => {
  holds(
    (command) => bash(command).variables,
    [
      ['for f in a.md "b c.md" /x/*.md $(ls); do rm "$f"; done', { f: ['a.md', 'b c.md', '/x/*.md'] }],
      ['D=/x; D="/y z"; A=(1 "2 3"); A+=(4)', { D: ['/x', '/y z'], A: ['1', '2 3', '4'] }],
      ['T=$(mktemp); U=`a`; V=$((1+2)); W=a$X', { T: [], U: [], V: [], W: ['a$X'] }],
      ['export P=/x; P+=:/y; echo B=1 "C"=2', { P: ['/x'] }],
      ['while read -r l m; do a; done', { l: [], m: [] }],
    ],
  )
  expect(bash('A=1; b').parts[0]?.variables).toEqual({})
})

test('the two commands that changed files of another agent are read with their folder and their names', () => {
  const loop = bash(`cd "/other agent" && for f in a.md b.md; do perl -i -pe 's/a|b/c > d/' "$f"; done`)
  expect([wordsOf(loop)[1], lastFolder(loop), loop.variables]).toEqual([
    'perl·-i·-pe·s/a|b/c > d/·$f',
    '/other agent',
    { f: ['a.md', 'b.md'] },
  ])
  const named = bash(`cd "/other agent" && perl -i -pe 's/a/b/' a.md`)
  expect([wordsOf(named)[1], lastFolder(named)]).toEqual(['perl·-i·-pe·s/a/b/·a.md', '/other agent'])
})

test('what Bash itself would not take is a fault, and what stands before it is kept', () => {
  const unclosed = (opener: string) => [`No end was found for ${opener} in the command.`]
  const unexpected = (found: string) => [`The command has "${found}" where the shell takes none.`]
  const unfinished = ['The command ends where more has to follow.']
  holds(
    (command) => [wordsOf(bash(command)), bash(command).faults],
    [
      ['a; b "c', [['a'], unclosed('"')]],
      ["a\nb 'c", [['a'], unclosed("'")]],
      ['a; b $(c', [['a'], unclosed('$(')]],
      ['a; b)', [['a', 'b'], unexpected(')')]],
      ['a; done', [['a'], unexpected('done')]],
      ['a b (c)', [[], unexpected('(')]],
      ['a; if b; then c', [['a'], unfinished]],
      ['a &&', [[], unfinished]],
      ['# a', [[], []]],
    ],
  )
})

test('a command made to exhaust the reader is a fault or is read to its end', () => {
  const many = 50_000
  const tooDeep = ['The command is nested too deeply to be read.']
  for (const opener of ['$(', '{ ', '"${a:-']) expect(bash(opener.repeat(many)).faults).toEqual(tooDeep)
  for (const opener of ['(', '"$(', '$a=']) expect(powerShell(opener.repeat(many)).faults).toEqual(tooDeep)
  expect(lastFolder(bash(`${'cd a; '.repeat(2000)}b`))).toBe(null)
  // Each value is twice as long as the one before it.
  const doubled = Array.from({ length: 99 }, (_, n) => `b${String(n + 1)}=$b${String(n)}$b${String(n)}; `)
  expect(lastFolder(bash(`b0=xx; ${doubled.join('')}cd $b99; a`))).toBe(null)
})

test('the words of PowerShell are read by its own quotes, escapes and here-strings', () => {
  holds(
    (command) => wordsOf(powerShell(command)),
    [
      [`a 'it''s' "say ""hi""" "c\`"d" e\` f "g\`th"`, ['a·it\'s·say "hi"·c"d·e f·g\th']],
      [`a "C:\\x\\" 'b\`n' $c "$d/e" \`$f b,c x#y 1`, ['a·C:\\x\\·b`n·$c·$d/e·$f·b,c·x#y·1']],
      ['a `\n  b # c\nd <# e\n; f #> g', ['a·b', 'd·g']],
      [`git commit -m @'\nit's "a" $(b)\n\`c\` | d\n'@`, ['git·commit·-m·it\'s "a" $(b)\n`c` | d']],
      [`git commit -m @"\r\nx $(b)\r\n"@; c`, ['b', 'git·commit·-m·x $(b)', 'c']],
      ['a “b c” ‘d’', ['a·b c·d']],
      ["& 'C:\\Program Files\\Git\\bin\\git.exe' push", ['C:\\Program Files\\Git\\bin\\git.exe·push']],
      ['git push --% origin "+a b" ; c', ['git·push·origin·+a b·;·c']],
    ],
  )
})

test('a command of PowerShell is found wherever it stands, and a string is none', () => {
  holds(
    (command) => wordsOf(powerShell(command)),
    [
      ['$out = git push 2>&1', ['git·push']],
      ['"$(git push)" + @(git push).Count', ['git·push', 'git·push']],
      ['if (git push) { } else { git push }', ['git·push', 'git·push']],
      ['foreach ($r in "a", "b") { git push }', ['git·push']],
      ['do { git push } until ($?)', ['git·push']],
      ['try { git push } catch [System.Exception] { } finally { }', ['git·push']],
      ["switch ($a) { 'x' { git push } default { } }", ['git·push']],
      ['function f($a = 1) { git push }', ['git·push']],
      ['@{ a = git push; b = "git push" }', ['git·push']],
      ['1..2 | ForEach-Object { git push }', ['git·push', 'ForEach-Object·{ git push }']],
      [`'git push'; $a = "git push"; $a.Replace("git", "git push")`, []],
      ['(Get-Content README.md).Length', ['Get-Content·README.md']],
      ['Set-Location notes; Get-ChildItem env: | sort', ['Set-Location·notes', 'Get-ChildItem·env:', 'sort']],
    ],
  )
})

test('PowerShell answers its redirects, pipes and variables as Bash does, and names what it cannot read', () => {
  const { parts } = powerShell("'hi' > out.txt; a 2>&1 | b *> $null; c d>e")
  expect(parts.map(({ words, redirects, isAfterPipe }) => [words, redirects, isAfterPipe])).toEqual([
    [[], [{ operator: '>', target: 'out.txt' }], false],
    [['a'], [{ operator: '2>&', target: '1' }], false],
    [['b'], [{ operator: '*>', target: '$null' }], true],
    [['c', 'd>e'], [], false],
  ])
  const { variables } = powerShell("$a = 'x'; foreach ($f in 'b', 'c') { }; $d = e")
  expect(variables).toEqual({ a: ['x'], f: ['b', 'c'], d: [] })
  const unread = ["a 'b", "a @'\nb", 'a (b', 'a < b', 'class A { }']
  expect(unread.map((command) => powerShell(command).faults.length)).toEqual(unread.map(() => 1))
})
