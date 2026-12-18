import { expect, test } from 'claude-code/testing'
import { cutPieces, findMasked, findSecrets, takeOut } from '../mod/core/secrets.ts'

// Every key here is made up and put together as the test runs, so that no scanner takes this file for a leak.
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
  'a long-term key of Bedrock': `ABSK${body(128)}`,
  'a short-term key of Bedrock': ['bedrock', 'api', 'key', body(200)].join('-'),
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

test('a key is found behind a quote that JSON wrote as a number', () => {
  const key = ['sk', 'proj', body(48)].join('-')
  expect(clean(String.raw`{"args":"--token \u0027${key}\u0027"}`)).toBe(String.raw`{"args":"--token \u0027#\u0027"}`)
})

test('a private key whose first dashes were not marked is taken out whole', () => {
  const key = [line('BEGIN').slice(1), body(64), body(64), line('END')].join('\n')
  expect(clean(`Use\n${key}\nfor it.`)).toBe('Use\n#\nfor it.')
})

test('a text made to slow the look down ends within five seconds', () => {
  const texts = ['_ghs_1_eyJ', 'sk-ant-', 'xoxb-', `AKIA${capitals(16)} `].map((part) => part.repeat(100_000))
  const start = performance.now()
  expect(texts.slice(0, 3).flatMap(findSecrets)).toEqual([])
  findSecrets(texts[3] ?? '')
  expect(performance.now() - start).toBeLessThan(5000)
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
  const quoted = [line('BEGIN'), body(64), body(64)].map((each) => `> ${each}`)
  expect(clean(`${quoted.join('\n')}\n\nPlease store it`)).toBe('> #\n\nPlease store it')
  const joined = [line('BEGIN'), body(64), body(64)].map((each) => `'${each}\\n'`).join(' +\n  ')
  expect(clean(`key = ${joined}\nsend(key)`)).toBe("key = '#\\n'\nsend(key)")
})

const ordinary = [
  'The key is internationalization, and the password is case-insensitive.',
  'Add a key, a token and a password field to the sign-in page, please.',
  'A password must hold 16 characters: letters, digits and signs.',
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

const headersAndAddresses = [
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
  'https://shop.example.com:8080/a@b and http://localhost:3000',
  'postgres://shop:<password>@localhost, postgres://shop:***@localhost and ssh://git@example.com:22/a',
]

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

/** Tests and settings of a sign-in, whose passwords are made up by whoever writes them. */
const signInTests = [
  "await signIn({ email: 'ada@example.com', password: 'Sommer2026!' })",
  "await signIn({ email: 'ada@example.com', password: 'secret' })",
  "await signIn({ email: 'ada@example.com', password: 'password' })",
  "await signIn({ email: 'ada@example.com', password: 'password123' })",
  "await signIn({ email: 'ada@example.com', password: 'test1234' })",
  "await signIn({ email: 'ada@example.com', password: 'abc123' })",
  "await signIn({ email: 'ada@example.com', password: 'correct horse battery staple' })",
  "await signIn({ email: 'ada@example.com', password: 'correct-horse-battery' })",
  "await page.getByLabel('Password').fill('Sommer2026!')",
  "await page.fill('#password', 'Sommer2026!')",
  "await user.type(screen.getByLabelText('Password'), 'Sommer2026!')",
  "cy.get('input[name=password]').type('Sommer2026!')",
  "const password = 'Sommer2026!'",
  "const wrongPassword = 'Sommer2025!'",
  "const wrongPassword = 'not-the-Password-2025'",
  "expect(hash('Sommer2026!')).not.toBe('Sommer2026!')",
  "expect(await verifyPassword('Sommer2026!', user.passwordHash)).toBe(true)",
  "expect(validatePassword('short1')).toBe('too short')",
  "user = User.objects.create_user('ada', password='Sommer2026!')",
  "client.login(username='ada', password='test1234')",
  'TEST_USER_PASSWORD=test1234',
  'POSTGRES_PASSWORD: postgres',
  'POSTGRES_PASSWORD: postgres123',
  'DATABASE_URL=postgres://postgres:postgres@localhost:5432/test',
  'JWT_SECRET=test-secret',
  'JWT_SECRET=test-secret-for-the-unit-tests-1',
  "const token = 'test-token'",
  "const token = 'test-token-12345-abcdef'",
  "headers: { Authorization: 'Bearer test-token' }",
  "headers: { Authorization: 'Bearer test-token-12345-abcdef' }",
  "body: JSON.stringify({ password: 'Passw0rd!' })",
  '{"username":"ada","password":"Passw0rd!"}',
  "it('refuses the password Sommer2026!', async () => {",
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
  for (const texts of [
    ordinary,
    headersAndAddresses,
    aroundPasswords,
    everydayLines,
    signInTests,
    signInCode,
    sentences,
  ])
    for (const text of texts) expect(clean(text)).toBe(text)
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
  expect(findSecrets(text).length).toBe(2)
  expect(clean(text)).toBe('# and #')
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
