// A shell command taken apart. What each command holds is worked out by hand from Bash's manual and from PowerShell's
// own page about quoting, never from what the reader answers.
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
        filled: ['sort', '-u', 'my list.txt'],
        isParted: false,
        redirects: [{ operator: '2>', target: 'err.txt', filled: 'err.txt' }],
        folder: '/shop',
        isAfterPipe: false,
        stands: 'alone',
      },
    ],
    joints: [],
    variables: { LC_ALL: ['C'] },
    computed: { LC_ALL: [] },
    hasQuotedBacktick: false,
    isWhole: true,
    unread: [],
  })
})

test('the quotes of Bash are taken off, and what the shell would put in stands as it is written', () => {
  holds(
    (command) => wordsOf(bash(command)),
    [
      [`echo 'a b' "c d" e\\ f a'b'"c"d '' `, ['echo·a b·c d·e f·abcd·']],
      [`echo "say \\"hi\\"" 'a\\b' "a\\b" "a\\\\b" "it's"`, ['echo·say "hi"·a\\b·a\\b·a\\b·it\'s']],
      [`echo $f "$f/x" '$f' \\$f "\${f%.md}" *.md {a,b} {}`, ['echo·$f·$f/x·$f·$f·${f%.md}·*.md·{a,b}·{}']],
      [`echo $'a\\tb\\'c' $'a\\r' $'\\x41\\\\n'; b`, ["echo·a\tb'c·a\r·\\x41\\n", 'b']],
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

test('a sign stands in front of each variable the shell puts in, and of none that is plain text', () => {
  const marked = ({ parts }: ShellCommand) =>
    parts.map(({ filled, redirects }) => [...filled, ...redirects.map((each) => each.filled)].join('·').replaceAll('\0', '^'))
  holds(
    (command) => marked(bash(command)),
    [
      [`a $x "b $y \${z%.md} \${w}" '$x' \\$x "\\$x" $5 $?`, ['a·^$x·b ^$y ^${z%.md} ^${w}·$x·$x·$x·$5·$?']],
      ['a <<E <<< "$y"\n$x \\$x\nE', ['a·^$x \\$x\n·^$y']],
      ["a <<'E'\n$x\nE", ['a·$x\n']],
    ],
  )
  holds(
    (command) => marked(powerShell(command)),
    [
      [`a $x "b $env:Y $(c) \`$z $5" '$x' \${w}`, ['a·^$x·b ^$env:Y ^$(c) $z $5·$x·^${w}']],
      ['a @"\n$x `$x\n"@ @\'\n$x\n\'@', ['a·^$x $x·$x']],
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
        '(sleep 15; echo failed) | rg failed',
        [
          ['sleep·15', 'echo·failed', 'rg·failed'],
          ['(', ';', '|'],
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
      ['a <(b)', [['b', 'a·<(b)'], ['<(']]],
      ['a > >(b) 2> >(c)', [['b', 'c', 'a'], ['>(', '>(']]],
      ['a >(b) |& c', [['b', 'a·>(b)', 'c'], ['>(', '|&']]],
      ['function f { a; }; b', [['a', 'b'], ['function', '{', ';', ';']]],
      ['function f () { a; } > c', [['a', ''], ['function', '{', ';']]],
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
      ['pushd src; a; popd; b', ['/shop', '/shop/src', '/shop/src', null]],
      ['pushd +1; a; pushd /x; pushd; b', ['/shop', null, null, '/x', null]],
      ['test -d x || cd y; a', ['/shop', '/shop', null]],
      ['if a; then cd x; fi; b', ['/shop', '/shop', null]],
      ['for f in 1 2; do a; cd ..; done; b', [null, null, null]],
      ['f() { cd x; }; f; b', [null, null, null]],
      // What stands before the place where the reading stops runs where it would in a whole command.
      ['cd src && (cd x; a) && b && c "d', ['/shop', '/shop/src', '/shop/src/x', '/shop/src']],
    ],
  )
})

test('on Windows a folder is written with its drive', () => {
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
    ],
  )
})

test('what the command works out for a variable stands as it is written, and is empty for a `+=`', () => {
  holds(
    (command) => bash(command).computed,
    [
      ['T="$(mktemp -d)"; T=/x; U=`a b`$(c); V=$X; T+=/y', { T: ['$(mktemp -d)', ''], U: ['`a b`$(c)'], V: [] }],
      ['for f in a $(ls); do b; done', { f: ['$(ls)'] }],
    ],
  )
})

test('each command tells whether what it prints comes in its turn, is captured, or may be left out', () => {
  holds(
    (command) => bash(command).parts.map(({ words, stands }) => `${words[0] ?? ''} ${stands}`),
    [
      ['a && ! b; c || d; { e; }', ['a alone', 'b alone', 'c alone', 'd within', 'e alone']],
      ['a | b; (c); d & if e; then f; fi; g', ['a within', 'b within', 'c within', 'd within', 'e within', 'f within', 'g alone']],
      ['for x in $(a); do b; done; f() { c; }', ['a captured', 'b within', 'c within']],
      ['X=$(a | b) c "$(d; e)"; { f; } > g', ['a captured', 'b captured', 'd captured', 'e captured', 'c alone', 'f within', ' within']],
    ],
  )
})

test('a command that cannot be read to its end is not whole, and every command before that is kept', () => {
  holds(
    (command) => [wordsOf(bash(command)), bash(command).isWhole],
    [
      ['a; b "c', [['a'], false]],
      ["a\nb 'c", [['a'], false]],
      ['a; b $(c', [['a', 'c'], false]],
      ["a <<E\n$(b)\nE\nc 'd", [['b', 'a'], false]],
      ['a; b)', [['a', 'b'], false]],
      ['a; done', [['a'], false]],
      ['a b (c)', [[], false]],
      ['a; if b; then c', [['a', 'b', 'c'], false]],
      ['a | b &&', [['a', 'b'], false]],
      ['# a', [[], true]],
    ],
  )
})

test('behind a form that is not known the rest is split by its blanks alone, and behind a missing end there is none', () => {
  holds(
    (command) => bash(command).unread.map(({ words, redirects }) => [words.join('·'), redirects.map(({ target }) => target).join('·')]),
    [
      ['a; coproc b "c d" 2>&1; e -f >> g &> h', [['b·c·d', ''], ['e·-f', 'g·h']]],
      ['select a in b; do c; done', [['select·a·in·b', ''], ['c', ''], ['done', '']]],
      ['a; b "c', []],
      ['a; if b; then c', []],
      ['a; b', []],
    ],
  )
  expect(powerShell('a; b (c').unread).toEqual([])
})

test('a command of PowerShell is found by its words wherever it stands', () => {
  const places = [
    'git push',
    'a; git push',
    'a\ngit push # b',
    'if (a) { git push }',
    '"b" + $(git push)',
    '$b = git push 2>&1 | c',
  ]
  expect(places.filter((command) => !wordsOf(powerShell(command)).includes('git·push'))).toEqual([])
})

test('what stands in a string, a here-string or a comment of PowerShell is no command', () => {
  holds(
    (command) => [wordsOf(powerShell(command)), powerShell(command).isWhole],
    [
      ['git commit -m "git push later"', [['git·commit·-m·git push later'], true]],
      [`git commit -m 'it''s; git push' "a \`"; b ""c"""`, [[`git·commit·-m·it's; git push·a "; b "c"`], true]],
      [`git commit -m @'\nit's; git push\n(\n'@ -a`, [[`git·commit·-m·it's; git push\n(·-a`], true]],
      ['git commit `\n  -a # ; git push\n<# git push\n #> b', [['git·commit·-a', 'b'], true]],
      ['a; b "c', [['a'], false]],
      ["a; b @'\nc", [['a'], false]],
      ['a; b (c', [['a', 'b', 'c'], false]],
      ['a } b', [['a'], false]],
    ],
  )
})

test("PowerShell's sign for a line break and its like stand as what they are, and in single quotes as they are written", () => {
  holds(
    (command) => wordsOf(powerShell(command)),
    [
      ['a "b`nc`r`nd`te" f`ng', ['a·b\nc\r\nd\te·f\ng']],
      ['a @"\nb`nc ""\n"@', ['a·b\nc ""']],
      ["a 'b`nc'", ['a·b`nc']],
      ['a "b`"c``n`$d"', ['a·b"c`n$d']],
    ],
  )
})

test('PowerShell runs in the folder the changes before it lead to, and in null where the command does not tell', () => {
  holds(
    (command) => lastFolder(powerShell(command)),
    [
      ['a', 'C:/shop'],
      ['Set-Location -Path "D:\\my shop"; a', 'D:/my shop'],
      ['cd src; cd ..\\other; a', 'C:/shop/other'],
      ['cd -; a', null],
      ['sl /x; a', null],
      ['cd $d; a', null],
      ['if (b) { cd D:/x }; a', null],
      ['cd D:/x; Push-Location D:/y; a', 'D:/y'],
      ['Push-Location D:/x; Pop-Location; a', null],
    ],
  )
})
