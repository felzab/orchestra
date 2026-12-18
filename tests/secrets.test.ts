import { expect, test } from 'claude-code/testing'
import { cutPieces, findMasked, findSecrets, takeOut } from '../mod/core/secrets.ts'

// Every value here is made up and put together as the test runs, so that no scanner takes this file for a leak.
const body = (length: number): string => 'Zq7Rw2Lx9Tb4'.repeat(Math.ceil(length / 12)).slice(0, length)
const capitals = (length: number): string => body(length).toUpperCase()
const dashes = '-'.repeat(5)
const line = (edge: 'BEGIN' | 'END', kind = ''): string => `${dashes}${edge} ${kind}PRIVATE KEY${dashes}`
const signed = [`eyJ${body(20)}`, `eyJ${body(30)}`, body(43)].join('.')

const clean = (text: string): string => takeOut(text, findSecrets(text), '#')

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
  'a signed token': signed,
}

for (const [name, key] of Object.entries(keys)) {
  test(`${name} is found whole, alone and wherever it stands`, () => {
    expect(clean(key)).toBe('#')
    expect(clean(`Please use ${key} for the upload.`)).toBe('Please use # for the upload.')
    expect(clean(`It is ${key}.`)).toBe('It is #.')
    expect(clean(`["${key}",\`${key}\`]\\n${key}\\n`)).toBe('["#",`#`]\\n#\\n')
  })
}

const nearMisses: Readonly<Record<string, string>> = {
  'a beginning of Anthropic': 'A key of Anthropic begins with sk-ant-api03- and goes on for long.',
  'a beginning of GitHub': 'GitHub gives out ghp_, gho_, ghu_, ghs_, ghr_ and github_pat_ tokens, as ghp_example.',
  'a key of AWS one sign short or long': `AKIA${capitals(15)} and AKIA${capitals(17)}`,
  'a user id of AWS': `AIDA${capitals(16)}`,
  'a beginning of Google': `AIza, AQ.1, ya29.a0, 1//0 and GOCSPX-abc; AIza${body(34)}`,
  'a beginning of Slack': 'A token of a bot is xoxb-, one of an app xapp-1.',
  'a key of Stripe that may be public': ['pk', 'live', body(24)].join('_'),
  'a name that ends as a key of Stripe begins': 'The folder ask_live_internationalization and desk_test_notes.',
  'a signed token without its signature': signed.split('.').slice(0, 2).join('.'),
  'names with dots': 'See app.example.internationalization.settings and orchestra.example.com.',
  'a public key': `${dashes}BEGIN PUBLIC KEY${dashes}\n${body(64)}\n${dashes}END PUBLIC KEY${dashes}`,
  'words on a private key': 'It starts with BEGIN PRIVATE KEY between dashes -----, and the body follows.',
  'a commit and a UUID':
    'It broke at 4f1d2c3b4a5968778695a4b3c2d1e0f912345678, run 123e4567-e89b-12d3-a456-426614174000.',
}

for (const [name, text] of Object.entries(nearMisses)) {
  test(`${name} passes`, () => {
    expect(clean(text)).toBe(text)
  })
}

test('a private key is taken out from its first line to its last', () => {
  const lines = [body(64), body(64), body(20)]
  for (const kind of ['', 'RSA ', 'OPENSSH ', 'ENCRYPTED ']) {
    const key = [line('BEGIN', kind), ...lines, line('END', kind)]
    expect(clean(`Here:\n${key.join('\n')}\nThanks`)).toBe('Here:\n#\nThanks')
    expect(clean(`Here: ${key.join('\\n')}\\n`)).toBe('Here: #\\n')
    expect(clean(`Here: ${key.join(' ')} Thanks`)).toBe('Here: # Thanks')
  }
})

test('a private key without its last line is taken out with its body, and the words after it stay', () => {
  expect(clean(`The first line is ${line('BEGIN')} as always`)).toBe('The first line is # as always')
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
})

test('a long value is found wherever a name says key, secret, token or password', () => {
  const value = body(16)
  for (const name of [
    'key',
    'apiKey',
    'API_KEY',
    'API_KEY_2',
    'aws_secret_access_key',
    'AWS_SECRET_ACCESS_KEY',
    'client-secret',
    'accessToken',
    'authtoken',
    'TOKEN',
    'tokenValue',
    'DB_PASSWORD',
    'password2',
    'passWord',
    'Password',
  ]) {
    expect(clean(`${name}=${value}`)).toBe(`${name}=#`)
    expect(clean(`export ${name}='${value}'`)).toBe(`export ${name}='#'`)
    expect(clean(`${name}: ${value}, please`)).toBe(`${name}: #, please`)
    expect(clean(`{"${name}":"${value}","user":"bob"}`)).toBe(`{"${name}":"#","user":"bob"}`)
    expect(clean(`The ${name} is ${value}.`)).toBe(`The ${name} is #.`)
    expect(clean(`My ${name}:\n\n${value}\nThanks`)).toBe(`My ${name}:\n\n#\nThanks`)
  }
  expect(clean(`**Password:** \`${value}\``)).toBe('**Password:** `#`')
  expect(clean(`const apiKey: string = '${value}'`)).toBe("const apiKey: string = '#'")
})

test('a value is taken out whole, whatever signs it holds', () => {
  const value = `${body(6)}'(&"/$,;=+${body(6)}`
  expect(clean(`password=${value}`)).toBe('password=#')
  expect(clean(`password="${body(9)}\\"${body(9)}" now`)).toBe('password="#" now')
  expect(clean(`password='${body(9)}"${body(9)}' now`)).toBe("password='#' now")
  expect(clean(`The token: ${body(3000)}, as "key":"${body(3000)}"`)).toBe('The token: #, as "key":"#"')
})

test('what stands beside a value in a list without spaces stays', () => {
  const value = body(20)
  expect(clean(`{"token":12,"name":"${value}"}`)).toBe(`{"token":12,"name":"${value}"}`)
  expect(clean(`{token:null,name:'${value}',password:${value},user:'bob'}`)).toBe(
    `{token:null,name:'${value}',password:#,user:'bob'}`,
  )
  expect(clean(`https://example.com/?page=2&token=${value}&user=bob`)).toBe(
    'https://example.com/?page=2&token=#&user=bob',
  )
})

test('a password may be words alone, and a key or a token may not', () => {
  const words = ['correct', 'horse', 'battery', 'staple'].join('-')
  expect(clean(`password=${words}`)).toBe('password=#')
  expect(clean(`The secret: ${words}`)).toBe('The secret: #')
  expect(clean(`key=${words}`)).toBe(`key=${words}`)
  expect(clean(`key=abc&password=${words}`)).toBe('key=abc&password=#')
  expect(clean(`key={password:'${words}'}`)).toBe("key={password:'#'}")
})

const ordinary = [
  'The key is internationalization, and the password is case-insensitive.',
  'Add a key, a token and a password field to the sign-in page, please.',
  'A password must hold 16 characters: letters, digits and signs.',
  `password=${body(15)}`,
  `The password is ${body(15)}.`,
  `Keyboard: ${body(16)}`,
  `KEYBOARD=${body(16)}`,
  `tokenizer: ${body(16)}`,
  `The commit is ${body(16)}`,
  'api_key = os.environ["SERVICE_API_KEY_2"]',
  'apiKey: process.env.SERVICE_API_KEY_2,',
  'password = config.getRequired("DB_PASSWORD_2")',
  'PASSWORD=$DATABASE_PASSWORD_2 and TOKEN=${DATABASE_TOKEN_2}',
  'secret: settings.server.session.secret',
  '<li key={`${item.identifier}-1`}> and <li key={item.identifier2}>',
  'token: <your-token-number-1-goes-here>',
  'The key is https://example.com/docs/page-1',
  'key: src/components/header-2.tsx, SSH_KEY=~/.ssh/id_ed25519 and KEY_FILE=C:\\keys\\server-2-private',
  'Der Schlüssel heißt „Farbe“, 日本語, 🙂\r\n\tund bleibt.',
  '',
]

test('an ordinary sentence passes untouched', () => {
  for (const text of ordinary) expect(clean(text)).toBe(text)
})

test('two shapes that overlap give one replacement', () => {
  const key = ['sk', 'live', body(24)].join('_')
  const text = `STRIPE_SECRET_KEY=${key}!x and ${signed}`
  expect(findSecrets(text).length).toBe(2)
  expect(clean(text)).toBe('STRIPE_SECRET_KEY=# and #')
  const spans = [
    { start: 4, end: 6 },
    { start: 1, end: 3 },
    { start: 2, end: 4 },
    { start: 8, end: 9 },
  ]
  expect(takeOut('0123456789', spans, '#')).toBe('0#67#9')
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

test('what was masked is found by what was left standing', () => {
  const masked = (text: string, seen: string): string => takeOut(text, findMasked(text, seen), '#')
  expect(masked('nothing here', 'nothing here')).toBe('nothing here')
  expect(masked('one abc two', 'one [REDACTED] two')).toBe('one # two')
  expect(masked('abc', '[REDACTED]')).toBe('#')
  expect(masked('u=abc, p=def, end', 'u=[REDACTED], p=[REDACTED], end')).toBe('u=#, p=#, end')
  expect(masked('say [REDACTED] for abc', 'say [REDACTED] for [REDACTED]')).toBe('say [REDACTED] for #')
})

test('a marker that reads otherwise takes out all that changed', () => {
  const masked = (text: string, seen: string): string => takeOut(text, findMasked(text, seen), '#')
  expect(masked('one abc two', 'one *** two')).toBe('one # two')
  expect(masked('u=abc, p=def, end', 'u=***, p=***, end')).toBe('u=#, end')
  expect(masked('u=abc, p=def, end', 'u=[REDACTED], p=***, end')).toBe('u=#, end')
})
