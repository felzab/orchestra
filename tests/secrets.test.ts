import { expect, test } from 'claude-code/testing'
import { cutPieces, findKeys, findMasked, takeOut } from '../mod/core/secrets.ts'

// Every key here is made up and put together as the test runs, so that no scanner takes this file for a leak.
const body = (length: number): string => 'Zq7Rw2Lx9Tb4'.repeat(Math.ceil(length / 12)).slice(0, length)
const capitals = (length: number): string => body(length).toUpperCase()
const dashes = '-'.repeat(5)
const line = (edge: 'BEGIN' | 'END', kind = ''): string => `${dashes}${edge} ${kind}PRIVATE KEY${dashes}`
const signed = [`eyJ${body(20)}`, `eyJ${body(30)}`, body(43)].join('.')

const clean = (text: string): string => takeOut(text, findKeys(text), '#')

const keys: Readonly<Record<string, string>> = {
  'an API key of Anthropic': ['sk', 'ant', 'api03', `${body(40)}_${body(20)}-${body(31)}AA`].join('-'),
  'a sign-in token of Anthropic': ['sk', 'ant', 'oat01', body(95)].join('-'),
  'a personal token of GitHub': ['ghp', body(36)].join('_'),
  'a fine-grained token of GitHub': ['github', 'pat', body(22), body(59)].join('_'),
  'an OAuth token of GitHub': ['gho', body(36)].join('_'),
  'a token for a person from an app of GitHub': ['ghu', body(36)].join('_'),
  'a refresh token of GitHub': ['ghr', body(76)].join('_'),
  'the older token of an app of GitHub': ['ghs', body(36)].join('_'),
  'the newer token of an app of GitHub': ['ghs', '123456', signed].join('_'),
  'an access key of AWS': `AKIA${capitals(16)}`,
  'a temporary access key of AWS': `ASIA${capitals(16)}`,
  'a bearer token of AWS': `ABIA${capitals(16)}`,
  'a credential for one context of AWS': `ACCA${capitals(16)}`,
  "a long-term key of AWS's Bedrock": `ABSK${body(128)}`,
  "a short-term key of AWS's Bedrock": ['bedrock', 'api', 'key', body(200)].join('-'),
  'an API key of Google': `AIza${body(35)}`,
  'an authorization key of Google': ['AQ', body(50)].join('.'),
  'a client secret of Google': ['GOCSPX', body(28)].join('-'),
  'an access token of Google': ['ya29', 'a0', body(120)].join('.'),
  'a refresh token of Google': ['1', '', `0${body(60)}`].join('/'),
  'a bot token of Slack': ['xoxb', '123456789012', '123456789012', body(24)].join('-'),
  'a user token of Slack': ['xoxp', '123456789012', '123456789012', '123456789012', body(32)].join('-'),
  'an app token of Slack': ['xapp', '1', capitals(11), '123456789012', body(64)].join('-'),
  'a workflow token of Slack': ['xwfp', '123456789012', body(24)].join('-'),
  'a rotating token of Slack': [['xoxe', 'xoxb'].join('.'), '1', body(160)].join('-'),
  'a secret key of Stripe': ['sk', 'live', body(24)].join('_'),
  'a restricted key of Stripe': ['rk', 'test', body(99)].join('_'),
  'a key of Stripe for an organisation': ['sk', 'org', 'live', body(60)].join('_'),
  'a webhook secret of Stripe': ['whsec', body(32)].join('_'),
  'a key of OpenAI for a project': ['sk', 'proj', `${body(40)}_${body(20)}-${body(60)}`].join('-'),
  'a key of OpenAI for a service account': ['sk', 'svcacct', body(120)].join('-'),
  'a key of OpenAI for an administrator': ['sk', 'admin', body(120)].join('-'),
  'an older key of OpenAI': ['sk', body(48)].join('-'),
  'a token of Hugging Face': ['hf', body(34)].join('_'),
  'an older token of Hugging Face for an organisation': ['api', 'org', body(34)].join('_'),
  'a token of Hugging Face from a sign-in': ['hf', 'oauth', signed].join('_'),
  'a personal token of GitLab': ['glpat', body(20)].join('-'),
  'a newer personal token of GitLab': [['glpat', body(40)].join('-'), '01', body(9)].join('.'),
  'a job token of GitLab': ['glcbt', `64_${body(20)}`].join('-'),
  'a token of npm': ['npm', body(36)].join('_'),
  'an API key of SendGrid': ['SG', body(22), body(43)].join('.'),
  'a sign-in token': signed,
}

test('a key of each kind is found whole, alone and wherever it stands, with the service it belongs to', () => {
  for (const [name, key] of Object.entries(keys)) {
    const kinds = findKeys(key).map(({ kind }) => kind)
    expect([name, kinds, kinds.every((kind) => name.includes(kind))]).toEqual([name, [kinds[0]], true])
    const texts = [
      ...[key, `Please use ${key} for the upload.`, `It is ${key}.`, `["${key}",\`${key}\`]\\n${key}\\n`],
      // An address within an address, as a sign-in has it
      `https://a.example/login?next=https%3A%2F%2Fb.example%2F%3Ftoken%3D${key}`,
    ]
    const left = [
      ...['#', 'Please use # for the upload.', 'It is #.', '["#",`#`]\\n#\\n'],
      'https://a.example/login?next=https%3A%2F%2Fb.example%2F%3Ftoken%3D#',
    ]
    expect({ name, left: texts.map(clean) }).toEqual({ name, left })
  }
})

test('a key is found behind a quote that JSON wrote as a number', () => {
  const key = ['sk', 'proj', body(48)].join('-')
  expect(clean(String.raw`{"args":"--token \u0027${key}\u0027"}`)).toBe(String.raw`{"args":"--token \u0027#\u0027"}`)
})

test('a private key whose first dashes were not marked is taken out whole', () => {
  const key = [line('BEGIN').slice(1), body(64), body(64), line('END')].join('\n')
  expect(clean(`Use\n${key}\nfor it.`)).toBe('Use\n#\nfor it.')
})

test('the time of the look grows with a text made to slow it down, and not with its square', () => {
  /** The shortest of several looks, since whatever else the computer does only adds to one. */
  const timeOf = (text: string): number => {
    const times = Array.from({ length: 5 }, () => {
      const start = performance.now()
      findKeys(text)
      return performance.now() - start
    })
    return Math.min(...times)
  }
  const parts = ['_ghs_1_eyJ', 'sk-ant-', 'xoxb-']
  for (const part of parts) expect(findKeys(part.repeat(2000))).toEqual([])
  // Ten times the text takes about ten times as long, on a slow computer too, and with a square about a hundred times. What
  // else the computer does can lengthen one measure, and not each of five.
  const isSlow = (part: string): boolean => timeOf(part.repeat(20_000)) / timeOf(part.repeat(2000)) > 30
  const slow = parts.filter((part) => Array.from({ length: 5 }, () => part).every(isSlow))
  expect(slow).toEqual([])
})

test('the secret half of a key of AWS is found behind its id, and a commit there is not', () => {
  const id = `AKIA${capitals(16)}`
  const half = `${body(20)}/${body(19)}`
  expect(clean(`Access key ID,Secret access key\n${id},${half}`)).toBe('Access key ID,Secret access key\n#,#')
  expect(clean(`the access key ${id} and the secret access key ${half}.`)).toBe(
    'the access key # and the secret access key #.',
  )
  const commit = 'c00f888a'.repeat(5)
  expect(clean(`${id} went with ${commit}.`)).toBe(`# went with ${commit}.`)
  // Far behind the id it may be anything.
  const between = 'and so on '.repeat(20)
  expect(clean(`${id} ${between}${half}`)).toBe(`# ${between}${half}`)
})

test('a token of GitLab is found by each of its beginnings', () => {
  for (const kind of 'pat oas dt rt rtr cbt jsrt ptt ft imt agent wt soat ffct'.split(' '))
    expect(clean([`gl${kind}`, body(20)].join('-'))).toBe('#')
})

const nearMisses: Readonly<Record<string, string>> = {
  'placeholders in words':
    'SLACK_BOT_TOKEN=xoxb-your-token, xapp-your-app-token, sk-ant-your-api-key-goes-here, sk-proj-your-project-key-goes-here',
  'the name of a kind of key': 'ABSK and bedrock-api-key- begin the keys of Bedrock, as bedrock-api-key-example does.',
  'a beginning of Anthropic': 'A key of Anthropic begins with sk-ant-api03- and goes on for long.',
  'a beginning of GitHub': 'GitHub gives out ghp_, gho_, ghu_, ghs_, ghr_ and github_pat_ tokens, as ghp_example.',
  'a name that begins as the newer token of an app of GitHub': 'ghs_123456_eyJ.notes and ghs_123456_notes.md',
  'a key of AWS one sign short or long': `AKIA${capitals(15)} and AKIA${capitals(17)}`,
  'a user id of AWS': `AIDA${capitals(16)}`,
  'a beginning of Google': `AIza, AQ.1, ya29.a0, 1//0 and GOCSPX-abc; AIza${body(34)}`,
  'a beginning of Slack': 'A token of a bot is xoxb-, one of an app xapp-1.',
  'a key of Stripe that may be public': ['pk', 'live', body(24)].join('_'),
  'an address with a class behind an encoded sign': 'https://a.example/?q%3Dsk-cube-grid%20npm_config_registry%2Fhf_hub_download',
  'a beginning of Stripe':
    'A key begins with sk_live_, rk_test_ or sk_org_live_, a secret with whsec_, as whsec_example.',
  'a class and a file whose names begin as a key of OpenAI':
    'The classes sk-cube-grid and sk-project-overview-with-all-of-its-cards, and sk-proj-keys.md.',
  'names that begin as a token of Hugging Face': 'hf_hub_download, hf_oauth_expiration_minutes and api_org_settings.',
  'a beginning of GitLab': 'A token begins with glpat-, gldt- or glrt-, as glpat-example; glob-patterns-of-the-folder.',
  'names that begin as a token of npm': 'npm_config_registry, npm_package_json and npm_lifecycle_event.',
  'names with dots that begin as a key of SendGrid': 'SG.Form.Field and SG.shop_settings_of_all_pages.title',
  'a name that ends as a key of Stripe begins': 'The folder ask_live_internationalization and desk_test_notes.',
  'a sign-in token without its signature': signed.split('.').slice(0, 2).join('.'),
  'names with dots': 'See app.example.internationalization.settings and orchestra.example.com.',
  'a public key': `${dashes}BEGIN PUBLIC KEY${dashes}\n${body(64)}\n${dashes}END PUBLIC KEY${dashes}`,
  'words on a private key': 'It starts with BEGIN PRIVATE KEY between dashes -----, and the body follows.',
  'a commit and a UUID':
    'It broke at 4f1d2c3b4a5968778695a4b3c2d1e0f912345678, run 123e4567-e89b-12d3-a456-426614174000.',
  'the address of a repository and a hash of a lockfile': `git@github.com:ada/shop.git, resolution: {integrity: sha512-${body(86)}==}`,
  // A password has no shape, so whatever is said of one stays, as does a token somebody made up for a test.
  'a password in a test': "await signIn({ email: 'ada@example.com', password: 'Sommer2026!' })",
  'a token in a test': "headers: { Authorization: 'Bearer test-token-12345-abcdef' }",
  'a password in an address': 'DATABASE_URL=postgres://postgres:postgres@localhost:5432/test',
  'settings named after a secret': 'JWT_SECRET=test-secret-for-the-unit-tests-1 and api_key = os.environ["API_KEY_2"]',
  'sentences on a password':
    'The password at localhost:30001234 is wrong. Das Passwort SHA-256-verschlüsselt speichern.',
}

test('what only looks like a key stays, and so does what is said of a password', () => {
  for (const text of Object.values(nearMisses)) expect(clean(text)).toBe(text)
})

test('a private key is taken out from its first line to its last', () => {
  const lines = [body(64), body(64), body(20)]
  for (const kind of ['', 'RSA ', 'OPENSSH ', 'ENCRYPTED ']) {
    const key = [line('BEGIN', kind), ...lines, line('END', kind)]
    expect(clean(`Here:\n${key.join('\n')}\nThanks`)).toBe('Here:\n#\nThanks')
    expect(clean(`Here: ${key.join('\\n')}\\n`)).toBe('Here: #\\n')
    expect(clean(`Here: ${key.join(' ')} Thanks`)).toBe('Here: # Thanks')
  }
})

test('a private key of PGP is taken out whole, and without its last line', () => {
  const edge = (word: string): string => `${dashes}${word} PGP PRIVATE KEY BLOCK${dashes}`
  const lines = [edge('BEGIN'), 'Version: GnuPG v2', 'Comment: of Ada', '', body(64), body(64)]
  expect(clean(`Use:\n${[...lines, '=a7Zq', edge('END')].join('\n')}\nThanks`)).toBe('Use:\n#\nThanks')
  expect(clean(`Use:\n${lines.join('\n')}\nThanks`)).toBe('Use:\n#\nThanks')
})

test('a private key without its last line is taken out with its body, and the words after it stay', () => {
  const key = [
    line('BEGIN', 'RSA '),
    'Proc-Type: 4,ENCRYPTED',
    'DEK-Info: AES-128-CBC,0A1B',
    '',
    body(64),
    body(64),
    'a7=',
  ]
  expect(clean(`${key.join('\n')}\nPlease store it`)).toBe('#\nPlease store it')
  expect(clean(`${key.join('\r\n')}\r\nPlease store it`)).toBe('#\r\nPlease store it')
  const two = [line('BEGIN'), body(64), 'and the other', line('BEGIN'), body(64), line('END')]
  expect(clean(two.join('\n'))).toBe('#\nand the other\n#')
  const quoted = [line('BEGIN'), body(64), body(64)].map((each) => `> ${each}`)
  expect(clean(`${quoted.join('\n')}\n\nPlease store it`)).toBe('> #\n\nPlease store it')
  const joined = [line('BEGIN'), body(64), body(64)].map((each) => `'${each}\\n'`).join(' +\n  ')
  expect(clean(`key = ${joined}\nsend(key)`)).toBe("key = '#\\n'\nsend(key)")
})

test('words on the two lines of a private key stay, and a key in a quotation goes whole', () => {
  for (const text of [
    `The first line is ${line('BEGIN')} as always`,
    `After ${line('BEGIN')} internationalization goes on`,
    `'${line('BEGIN')}' + privateKeyContents + '${line('END')}'`,
    `A file opens with ${line('BEGIN')}, so refuse one that has no ${line('END')} line.`,
    `if (!pem.startsWith('${line('BEGIN', 'RSA ')}')) throw new Error('no private key')`,
    `const pem = '${line('BEGIN')}\\n' + lines.join('\\n') + '\\n${line('END')}\\n'`,
    `${line('BEGIN')}\n...\n${line('END')}`,
  ])
    expect(clean(text)).toBe(text)
  const quoted = [line('BEGIN'), body(64), body(20), line('END')].map((one) => `> ${one}`).join('\n')
  expect(clean(`${quoted}\nThanks`)).toBe('> #\nThanks')
})

test('two shapes that overlap give one replacement', () => {
  const text = `${['ya29', signed].join('.')} and ${signed}`
  expect(findKeys(text).length).toBe(2)
  expect(clean(text)).toBe('# and #')
  const spans = [
    { start: 4, end: 6 },
    { start: 1, end: 3 },
    { start: 2, end: 4 },
    { start: 7, end: 10 },
    { start: 8, end: 9 },
  ]
  expect(takeOut('0123456789', spans, '#')).toBe('0#6#')
})

test('a long text is cut into pieces that overlap and part no character', () => {
  expect(cutPieces('')).toEqual([{ start: 0, text: '' }])
  expect(cutPieces('a'.repeat(100_000)).length).toBe(1)
  const text = `a${'🙂'.repeat(130_000)}`
  const pieces = cutPieces(text)
  let end = 0
  for (const piece of pieces) {
    expect(piece.text.length <= 100_000).toBe(true)
    expect(piece.text).toBe(text.slice(piece.start, piece.start + piece.text.length))
    // With `u` a half of a character matches alone only where its other half is missing.
    expect(/[\uD800-\uDFFF]/u.test(piece.text)).toBe(false)
    if (end > 0) expect(end - piece.start >= 10_000).toBe(true)
    end = piece.start + piece.text.length
  }
  expect(end).toBe(text.length)
})

test('what was masked is found by what was left standing, and a marker that reads otherwise takes out all that changed', () => {
  const seen: readonly (readonly [text: string, masked: string, left: string])[] = [
    ['nothing here', 'nothing here', 'nothing here'],
    ['one abc two', 'one [REDACTED] two', 'one # two'],
    ['abc', '[REDACTED]', '#'],
    ['u=abc, p=def, end', 'u=[REDACTED], p=[REDACTED], end', 'u=#, p=#, end'],
    ['say [REDACTED] for abc', 'say [REDACTED] for [REDACTED]', 'say [REDACTED] for #'],
    ['one abc two', 'one *** two', 'one # two'],
    ['u=abc, p=def, end', 'u=***, p=***, end', 'u=#, end'],
    ['u=abc, p=def, end', 'u=[REDACTED], p=***, end', 'u=#, end'],
  ]
  for (const [text, masked, left] of seen) expect(takeOut(text, findMasked(text, masked), '#')).toBe(left)
})
