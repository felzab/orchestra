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

test('a token of GitLab is found by each of its beginnings', () => {
  for (const kind of 'pat oas dt rt rtr cbt jsrt ptt ft imt agent wt soat ffct'.split(' '))
    expect(clean([`gl${kind}`, body(20)].join('-'))).toBe('#')
})

const nearMisses: Readonly<Record<string, string>> = {
  'a beginning of Anthropic': 'A key of Anthropic begins with sk-ant-api03- and goes on for long.',
  'a beginning of GitHub': 'GitHub gives out ghp_, gho_, ghu_, ghs_, ghr_ and github_pat_ tokens, as ghp_example.',
  'a name that begins as the newer token of an app of GitHub': 'ghs_123456_eyJ.notes and ghs_123456_notes.md',
  'a key of AWS one sign short or long': `AKIA${capitals(15)} and AKIA${capitals(17)}`,
  'a user id of AWS': `AIDA${capitals(16)}`,
  'a beginning of Google': `AIza, AQ.1, ya29.a0, 1//0 and GOCSPX-abc; AIza${body(34)}`,
  'a beginning of Slack': 'A token of a bot is xoxb-, one of an app xapp-1.',
  'a key of Stripe that may be public': ['pk', 'live', body(24)].join('_'),
  'a beginning of Stripe':
    'A key begins with sk_live_, rk_test_ or sk_org_live_, a secret with whsec_, as whsec_example.',
  'a class and a file whose names begin as a key of OpenAI':
    'The classes sk-cube-grid and sk-project-overview-with-all-of-its-cards, and sk-proj-keys.md.',
  'names that begin as a token of Hugging Face': 'hf_hub_download, hf_oauth_expiration_minutes and api_org_settings.',
  'a beginning of GitLab': 'A token begins with glpat-, gldt- or glrt-, as glpat-example; glob-patterns-of-the-folder.',
  'names that begin as a token of npm': 'npm_config_registry, npm_package_json and npm_lifecycle_event.',
  'names with dots that begin as a key of SendGrid': 'SG.Form.Field and SG.shop_settings_of_all_pages.title',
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
    'CLIENT_SECRET',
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

test('a value is taken out whole up to a space or to the next name of a list', () => {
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
  expect(clean(`The password is: ${words}`)).toBe('The password is: #')
  expect(clean(`The password is ${words}`)).toBe(`The password is ${words}`)
  expect(clean(`password: ${words.replaceAll('-', '.')}`)).toBe('password: #')
  expect(clean(`key=${words}`)).toBe(`key=${words}`)
  expect(clean(`key=abc&password=${words}`)).toBe('key=abc&password=#')
  expect(clean(`key={password:'${words}'}`)).toBe("key={password:'#'}")
})

const ordinary = [
  'The key is internationalization, and the password is case-insensitive.',
  'Add a key, a token and a password field to the sign-in page, please.',
  'A password must hold 16 characters: letters, digits and signs.',
  `secret=${body(15)}`,
  `The key is ${body(15)}.`,
  `password=${body(7)}`,
  `The password is ${body(7)}.`,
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

test('the value behind a bearer header is found, and a stand-in for one passes', () => {
  const value = `${body(20)}.~+/${body(6)}==`
  expect(clean(`Authorization: Bearer ${value}`)).toBe('Authorization: Bearer #')
  expect(clean(`curl -H "authorization: bearer ${value}" https://example.com`)).toBe(
    'curl -H "authorization: bearer #" https://example.com',
  )
  expect(clean(`{ 'Authorization': 'Bearer ${value}' }`)).toBe("{ 'Authorization': 'Bearer #' }")
  expect(clean(`headers["Authorization"] = "Bearer ${value}"`)).toBe('headers["Authorization"] = "Bearer #"')
  expect(clean(`{"headers":"{\\"Authorization\\":\\"Bearer ${value}\\"}"}`)).toBe(
    '{"headers":"{\\"Authorization\\":\\"Bearer #\\"}"}',
  )
  for (const text of [
    'Authorization: Bearer <token>',
    'Authorization: Bearer ${token}',
    'Authorization: Bearer $TOKEN',
    'Authorization: Bearer {{ token }}',
    'Authorization: Bearer <your-token-number-1>',
    'Authorization: Bearer your-access-token-1 and Authorization: Bearer my_personal_token_12',
    'Authorization: Bearer eyJhbGciOiJIUzI1NiIs...',
    'Authorization: Bearer YOUR_API_KEY_GOES_HERE',
    'curl -H "Authorization: Bearer $API_TOKEN_2" https://example.com',
    'headers: { Authorization: `Bearer ${session.accessToken2}` }',
    "headers.set('Authorization', 'Bearer ' + process.env.API_TOKEN_2)",
    'Send "Authorization: Bearer" and the token; a bearer of version-2-tokens passes.',
  ])
    expect(clean(text)).toBe(text)
})

// Passwords told in a sentence

const madeUp = ['Sommer' + '2026!', 'Sommer' + '2026', 'Blau' + '-Wal-77', 'xK9$' + 'mmQ2z']

test('a password is found with up to five words before what says it, in English and in German', () => {
  for (const said of [
    'The password for the test system is',
    'The password of our old test system was',
    'The password I use for the shop is',
    'The password Bob gave me is',
    'The password for https://shop.example.com is',
    'The password for the\ntest system is',
    'The password (the old one) is:',
    'The passwords on the server:',
    'Password for staging:',
    'Das Passwort für das Testsystem ist',
    'Das Passwort der Testumgebung lautet',
    'Das Passwort, das ich nutze, ist',
    'Das Kennwort vom Router lautet:',
    'Passwort für das WLAN:',
  ])
    for (const value of [...madeUp, 'sommer' + '2026'])
      expect(clean(`${said} ${value}. Danke`)).toBe(`${said} #. Danke`)
  const tooFar = `The password for the sign-in to our old system is ${body(12)}`
  expect(clean(tooFar)).toBe(tooFar)
})

test('a password is found behind a bracket or a word with a colon, and behind "auf"', () => {
  for (const said of ['Password (staging):', 'Password staging:', 'Passwort WLAN:', 'Setze das Passwort auf'])
    for (const value of madeUp) expect(clean(`${said} ${value}, danke`)).toBe(`${said} #, danke`)
})

test('a password right behind its name is found by a sign or a capital beside its digit', () => {
  for (const value of madeUp) {
    expect(clean(`Log in with the password ${value}.`)).toBe('Log in with the password #.')
    expect(clean(`Melde dich mit dem Passwort ${value} an.`)).toBe('Melde dich mit dem Passwort # an.')
    expect(clean(`Run it with --password ${value} once`)).toBe('Run it with --password # once')
    expect(clean(`CREATE USER shop WITH PASSWORD '${value}';`)).toBe("CREATE USER shop WITH PASSWORD '#';")
  }
})

const aroundPasswords = [
  'Store the password base64-encoded, never the password itself.',
  'The password for step 2 is optional.',
  'The password reset ticket is SHOP-12345, and the password policy for admins is in NIST-800-63B.',
  'The password field in the form is password2, the password hash is SHA-256.',
  'Password changed: 2026-12-18, password length: 8-to-64-signs.',
  'Change the password to 12-characters-minimum and send the password to bob2@example.com.',
  'The password on the page https://shop.example.com/login2 is hidden.',
  'The password at localhost:30001234 is wrong. Read the password from config/keys2.json.',
  'The password for user2@example.com is expired since 2026-12-18.',
  'Rename the password resetPassword2() helper, and the password PasswordField2 with it.',
  'Das Passwort für Schritt 2 ist freiwillig.',
  'Das Passwort SHA-256-verschlüsselt speichern, das Passwort Base64-kodiert übertragen.',
  'Setze das Passwort auf 12-stellig; das Passwort 12-Zeichen-Minimum gilt ab 2026.',
  'Passwort geändert am: 18.12.2026, Passwort gültig bis zum: 2027-12-18T10:00:00Z',
  'Das Passwort für die Testumgebung gilt bis: 18.12.2026; password for the shop changed on: 2026-12-18.',
  'Das Passwort Schritt-2-Formular ist kaputt, siehe Passwort SHOP-1234.',
  'Das Passwort für die Seite 2 ist falsch, das Passwort von Kunde2 ist abgelaufen.',
  'Das Passwort in der Datei users2.json ist nur ein Platzhalter.',
  'password: /^(?=.*[A-Z])(?=.*\\d).{8,}$/,',
  'password: DataTypes.STRING(64), token: DataTypes.STRING(64)',
  'password VARCHAR2(255) NOT NULL, password CHAR(60)',
  'password String @db.VarChar(255)',
  'Password string `json:"password" validate:"min=8"`',
  'export async function resetPassword(token: string, password: string): Promise<ActionResult2> {',
  '<label for="password">Password <span class="hint-2">(8 to 64 signs)</span></label>',
  'user.setPassword(passwordEncoder.encode(request.getPassword2())); password ||= generatePassword2(16)',
  '/* password for the tests: see fixtures/users2.json, password for v2: required since v2.3.1-beta */',
]

test('sentences and code around the name of a password pass untouched', () => {
  for (const text of aroundPasswords) expect(clean(text)).toBe(text)
})

test('an ordinary sentence passes untouched', () => {
  for (const text of ordinary) expect(clean(text)).toBe(text)
})

const everydayLines = [
  'if (password === confirmPassword) {',
  'const passwordRef = useRef<HTMLInputElement>(null)',
  'Add a repository secret: CLAUDE_CODE_OAUTH_TOKEN',
  'secretName: shop-example-com-tls',
  "passwordResetPath: '/account/password/reset'",
  'The translation key is checkout.step2.title',
  '"tokenExpiresAt": "2026-12-18T10:00:00Z"',
  'tokenEndpoint = "/oauth2/v1/token"',
  '{"log":"max_tokens: 4096\\ntemperature: 1"}',
  'The shortcut key: Ctrl+Shift+Alt+F12',
  'Das Tastenkürzel, also der Schlüssel, ist Strg+Umschalt+Alt+F12.',
  `STRIPE_PUBLISHABLE_KEY=${['pk', 'live', body(24)].join('_')}`,
]

const signInCode = [
  'const [password, setPassword] = useState<string>("")',
  'const { email, password } = req.body; const passwordHash = await bcrypt.hash(password, 12)',
  'if (password.length < 8 || password1 !== password2) return showError("too short")',
  'if (newPassword == confirm_password_2 && token === storedToken1) {',
  "password: z.string().min(8, 'Too short').max(64),",
  'password: Joi.string().min(8).max(64).required(),',
  "'password' => 'required|string|min:8|confirmed',",
  'password = forms.CharField(min_length=8, widget=forms.PasswordInput)',
  "password = request.POST['password1']",
  'password = models.CharField(max_length=128)',
  'password VARCHAR(255) NOT NULL, reset_token CHAR(64), as password: varchar(255)',
  'user.password = this.form.password2;',
  'password: hashedPasswordFromForm, secret: new_client_secret_value, passwordPolicy: policy-2026,',
  '<input type="password" id="password2" name="password2" minlength="8" autocomplete="new-password">',
  '<PasswordField password={form.password2} onChange={(e) => setPassword(e.target.value)} />',
  'PASSWORD_MIN_LENGTH=12 and PASSWORD_RESET_URL=https://shop.example.com/reset/v2',
  'DB_PASSWORD=${{secrets.DB_PASSWORD_2}}, PGPASSWORD="$DB_PASSWORD_2" and $password = $env:SMTP_PASS_2',
  'String password = System.getenv("DB_PASSWORD_2");',
  'const mail = { user: "shop", password: process.env.SMTP_PASS_2, token: jwt.sign({ id: user.id }, key) }',
  'DATABASE_URL=postgres://shop:${DB_PASSWORD_2}@localhost:5432/shop, or postgres://user:password@localhost',
]

const sentences = [
  'The password is too short: it needs 8 characters, a digit and a sign.',
  'Passwords: 8 to 64 characters, and no rule on signs.',
  'The password is stored as a hash, and the password was never logged.',
  'The password is base64-encoded, which is no hash; the new password is SHA-256-hashed.',
  'Change sign-in from password to OAuth2-login on 2026-12-18.',
  'Set the password to at least 12 characters and the reset token to 15 minutes.',
  'The password was changed on 2026-12-18 at 10:30.',
  'Rename the column password to password_hash, and move the key to config/keys2.json.',
  'Where the password is wrong 5 times, lock the account for 30 minutes.',
  'The token is valid for 3600 seconds, the key is required-for-production.',
  'Das Passwort ist zu kurz: Es braucht 8 Zeichen, eine Ziffer und ein Sonderzeichen.',
  'Passwort: mindestens 12 Zeichen, höchstens 64.',
  'Das Passwort ist case-insensitive, das Kennwort ist es nicht.',
  'Das Passwort lautet in beiden Systemen gleich und läuft nach 90 Tagen ab.',
  'Passwort vergessen? Der Link gilt 30 Minuten.',
  'Das Kennwort: siehe Seite 12 im Handbuch von 2026.',
  'Der Schlüssel ist der Name der Spalte, also kunden_id.',
  'Der Schlüssel lautet checkout.step2.title und steht in locales/de2.json.',
  'Das Token läuft nach 15 Minuten ab, das Passwort ist base64-kodiert.',
  'Ein Kennwortfeld mit mindestens 12 Zeichen und ein Schlüsselwort je Seite.',
]

test('everyday code and sentences on keys and passwords pass untouched', () => {
  for (const text of [...everydayLines, ...signInCode, ...sentences]) expect(clean(text)).toBe(text)
})

test('a password with a digit counts from 8 characters on, whoever made it up', () => {
  for (const value of [
    'Sommer' + '2026!',
    'pass' + 'word1',
    'Som(mer)' + '26',
    'john' + '.doe99',
    '<Sommer' + '26>',
    body(8),
    body(15),
  ]) {
    expect(clean(`password: ${value}`)).toBe('password: #')
    expect(clean(`The password is ${value}.`)).toBe('The password is #.')
    expect(clean(`DB_PASSWORD_2="${value}"`)).toBe('DB_PASSWORD_2="#"')
    expect(clean(`Das Kennwort lautet ${value}, danke`)).toBe('Das Kennwort lautet #, danke')
  }
})

test('a value is found behind what is said in English and in German', () => {
  const value = body(24)
  for (const said of [
    'Passwort:',
    'PASSWORT=',
    'Das Passwort ist',
    'Das Passwort lautet:',
    'Kennwort:',
    'Der API-Key ist',
    'Das Token ist',
    'Der API-Schlüssel ist',
    'Der API-Schlu\u0308ssel lautet',
    'SCHLUESSEL =',
    'The password was',
    'My old token was',
    'Please set the password to',
  ])
    expect(clean(`${said} ${value}. Danke`)).toBe(`${said} #. Danke`)
  expect(clean(`Rename the key to ${value}`)).toBe(`Rename the key to ${value}`)
})

test('a value is found in a block of code, in a list, in a quotation and behind many spaces', () => {
  const value = body(24)
  expect(clean(`Here is the token:\n\`\`\`\n${value}\n\`\`\`\nThanks`)).toBe('Here is the token:\n```\n#\n```\nThanks')
  expect(clean(`Here is the token:\r\n\r\n\`\`\`text\r\n${value}\r\n\`\`\``)).toBe(
    'Here is the token:\r\n\r\n```text\r\n#\r\n```',
  )
  expect(clean(`token: \`\`\`${value}\`\`\``)).toBe('token: ```#```')
  expect(clean(`API keys:\n- ${value}`)).toBe('API keys:\n- #')
  expect(clean(`> Token:\n> ${value}`)).toBe('> Token:\n> #')
  expect(clean(`Password:          ${value}`)).toBe('Password:          #')
  expect(clean(`password=-${value}`)).toBe('password=#')
})

test('a text in quotes that a password is compared with is a value', () => {
  expect(clean(`if (password === '${body(12)}') {`)).toBe("if (password === '#') {")
})

test('a line end written out ends a value', () => {
  expect(clean(`{"env":"TOKEN=${body(20)}\\nUSER_2=bob\\n"}`)).toBe('{"env":"TOKEN=#\\nUSER_2=bob\\n"}')
  expect(clean(`"TOKEN=${body(20)}\\n"`)).toBe('"TOKEN=#\\n"')
})

test('the password in an address is taken out, and its name and place stay', () => {
  expect(clean(`DATABASE_URL=postgres://shop:${body(6)}@db.example.com/shop`)).toBe(
    'DATABASE_URL=postgres://shop:#@db.example.com/shop',
  )
  expect(clean(`redis://:p@${body(5)}@cache:6379, please`)).toBe('redis://:#@cache:6379, please')
  for (const text of [
    'https://shop.example.com:8080/a@b and http://localhost:3000',
    'postgres://shop:<password>@localhost, postgres://shop:***@localhost and ssh://git@example.com:22/a',
  ])
    expect(clean(text)).toBe(text)
})

test('words on the two lines of a private key stay, and a key in a quotation goes whole', () => {
  for (const text of [
    `The first line is ${line('BEGIN')} as always`,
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
