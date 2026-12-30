// What the button at the foot gives back. scripts/page-test.ts runs `copies` on a page of tests/blocks.ts as a local file,
// `sends` on the same page with the runtime of a published one, `reopened` behind it, and `filledIn` where nothing can be stored.

/** What stands at the page's foot: the button to the next open question, the one that gives the answers back, and what it says. */
const foot = () => ({
  next: document.querySelector('.next'),
  button: document.querySelector('.give > :last-child'),
  told: document.querySelector('[role=status]').textContent,
  byHand: document.querySelector('.by-hand'),
})

/** Green says that all is answered. Before, the button has the ground of the one beside it. */
const isGreen = (button) => getComputedStyle(button).backgroundColor !== getComputedStyle(foot().next).backgroundColor

/** How many questions are answered and open, as the overview counts them. */
const counts = () => every('.count > *').map((figure) => tidy(figure.textContent))

/** Records what the page puts on the clipboard, as long as `isRefused` is not set. */
function plantClipboard() {
  const clipboard = { copied: [], isRefused: false }
  const writeText = async (text) => {
    if (clipboard.isRefused) throw new Error('refused')
    clipboard.copied.push(text)
  }
  Object.defineProperty(navigator, 'clipboard', { value: { writeText } })
  return clipboard
}

/** Uses a button at the foot as from a keyboard. */
async function tap(button = foot().button) {
  button.focus()
  button.click()
  await moment()
}

const radioOf = (number, value) => cards[number - 1].querySelector(`input[value=${value}]`)
const pickAnswer = (number, value) => {
  // A second tap would take it back.
  if (!radioOf(number, value).checked) radioOf(number, value).click()
}
const writeNote = (number, text) => write(noteOf(cards[number - 1]), text)

/** Marks an item. Where the block holds no new wording, one was written on the way and taken back. */
function markItem(number, { pick, text, note }) {
  const field = wordingOf(cards[number - 1])
  if (field && pick) {
    pickAnswer(number, 'change')
    const draft = field.value
    write(field, text ?? 'Another wording')
    // Put back as it was, or emptied.
    if (pick === 'change' && !text) write(field, note ? ' ' : draft)
  }
  if (pick) pickAnswer(number, pick)
  if (note) writeNote(number, `${note}\n`)
}

const wordsOf = ({ words }) => (key, count) => words[key].replace('{n}', count)

/** On a long page a recommended answer stands alone until a tap on what else there is. */
function lookAtFolded(check, data) {
  const isFolded = (item) => item.options !== undefined && item.recommended !== undefined
  const shown = cards.map((card) => every('.answer, .others', card).filter((row) => row.checkVisibility()).length)
  check('of a choice with a recommendation that answer stands alone, with one line for the others', shown, data.items.map((item) => (isFolded(item) || !item.options ? 2 : item.options.length + 1)))
  const at = data.items.findIndex(isFolded)
  const others = cards[at].querySelector('.others')
  const answers = every('.answer', cards[at])
  const { options, recommended } = data.items[at]
  const names = options.filter((_, index) => String.fromCharCode(65 + index) !== recommended).map(({ name }) => name)
  check('that line names each of them', every('span', others).map((name) => name.textContent), [...names, data.words.none])
  others.click()
  check('a tap shows them', [answers.every((answer) => answer.checkVisibility()), others.checkVisibility()], [true, false])
}

/** The list of all questions, which says of each whether it is open or answered and leads to it. */
async function lookAtOverview(check, data) {
  const word = wordsOf(data)
  document.querySelector('.look').click()
  const box = document.querySelector('dialog:modal')
  const rows = every('.rows button', box)
  check('the overview names each question and its state', rows.map((row) => [row.querySelector('.short').textContent, row.querySelector('.state').ariaLabel]), data.items.map((item, at) => [item.short ?? item.question, word(at === 1 ? 'given' : 'open')]))
  const headings = [...new Set(data.items.map((item) => item.heading))]
  const openIn = (heading) => data.items.filter((item, at) => item.heading === heading && at !== 1).length
  check('below each heading, which says how many are open', every('.part', box).map((part) => [...part.childNodes].map((part) => part.textContent)), headings.map((heading) => [heading, word('openCount', openIn(heading))]))
  check('and marks the one that is read, with the focus on the sheet and not on a row', [rows.map((row) => row.ariaCurrent).indexOf('true'), document.activeElement.matches('.sheet')], [0, true])
  check('each row is large enough and shows its focus', rows.flatMap(visit), [])
  // Its card is folded and shows its second answer alone, which is recommended.
  rows[2].click()
  check('a tap on one closes it and leads to the answer that is shown there', [box.open, Math.round(boxOf(cards[2]).top), document.activeElement === radioOf(3, 'B')], [false, 12, true])
}

async function copies(check, data) {
  const word = wordsOf(data)
  const clipboard = plantClipboard()
  const open = answered.cases.findIndex(({ recommended }) => recommended === undefined) + 1
  const last = answered.cases.length
  lookAtFolded(check, data)
  pickAnswer(2, 'A')
  await lookAtOverview(check, data)

  const figures = () => [tidy(foot().next.textContent), ...counts()]
  const wanted = (count) => [word('openCount', last - count), ...(count > 0 ? [word('answered', count)] : []), word('openCount', last - count)]
  check('the recommended answer counts too where the person chose it', figures(), wanted(1))
  radioOf(2, 'A').click()
  check('and no more once it is taken back', figures(), wanted(0))
  check('both buttons stand there, and none is green', [foot().next.checkVisibility(), foot().button.checkVisibility(), isGreen(foot().button)], [true, true, false])
  await tap()
  check('without an answer where nothing is recommended, giving goes there, says why and copies nothing', [cards[open - 1].contains(document.activeElement), foot().told, clipboard.copied], [true, word('needsYou'), []])
  readWords(check, data)
  await tap(foot().next)
  check('the next tap takes the words away', foot().told, '')

  const { note } = answered.cases[open - 1].mark
  writeNote(open, note)
  check('a note alone is enough there, and counts as an answer', [stateOf(cards[open - 1]), figures()], ['answered', wanted(1)])
  const [button, field] = [cards[open - 1].querySelector('.add'), noteOf(cards[open - 1])]
  check('while its field is open, the button above it takes it back', tidy(button.textContent), word('removeNote'))
  readWords(check, data)
  await tap(button)
  check('a note that is taken back leaves the question open, its field closed and the focus on the button', [stateOf(cards[open - 1]), figures(), field.checkVisibility(), tidy(button.textContent), document.activeElement === button], ['open', wanted(0), false, word('note'), true])
  await tap(button)
  check('and the button brings it back with its words', [figures(), field.checkVisibility(), field.value, document.activeElement === field], [wanted(1), true, note, true])
  await tap()
  const lines = [`1 to ${open - 1} as recommended`, `${open} note: ${note}`, `${open + 1} to ${last} as recommended`]
  check('and the others are given as recommended', clipboard.copied.pop()?.split('\n').slice(1), lines)

  const marks = answered.cases.map(({ mark }, at) => ({ number: at + 1, mark })).filter(({ mark }) => mark)
  for (const { number, mark } of marks) markItem(number, mark)
  await tap()
  check('the button copies the whole block, byte for byte', clipboard.copied, [answered.block])
  check('it says so and keeps the focus', [foot().told, document.activeElement === foot().button], [word('copied'), true])
  check('the button shows its focus and is large enough', visit(foot().button), [])
  readWords(check, data)
  pickAnswer(1, 'A')
  check('that stands there until the next tap, also where an answer changes', foot().told, word('copied'))
  pickAnswer(1, 'B')
  radioOf(3, 'none').click()
  check('under "None of these" the note is part of the answer, so nothing takes it back', [noteOf(cards[2]).checkVisibility(), cards[2].querySelector('.add').checkVisibility()], [true, false])
  radioOf(3, 'none').click()
  check('and it goes with that answer', noteOf(cards[2]).checkVisibility(), false)

  clipboard.isRefused = true
  // As in a browser where selecting a field does not move the focus there.
  HTMLTextAreaElement.prototype.select = function () {
    this.setSelectionRange(0, this.value.length)
  }
  await tap()
  const { byHand, told } = foot()
  const selected = byHand.value.slice(byHand.selectionStart, byHand.selectionEnd)
  check('where copying is refused, the block stands selected in a field', [byHand.checkVisibility(), selected, told], [true, answered.block, word('copyByHand')])
  check('a key can copy it there at once', document.activeElement === byHand, true)
  readWords(check, data)
  pickAnswer(1, 'A')
  check('the text to copy follows a changed answer', byHand.value, answered.block.replace('1 B', '1 A'))
  check('the bar does not make the page scroll sideways', document.documentElement.scrollWidth, innerWidth)
  documents.set('seen/marks', { marks: seeMarks() })
}

async function sends(check, data) {
  const word = wordsOf(data)
  const clipboard = plantClipboard()
  const sent = []
  const never = new Promise(() => {})
  let answer = () => new Promise((resolve) => setTimeout(resolve, 2000, 'available'))
  const post = async () => ({ threadId: 't1', commentId: 'c1' })
  let send = post
  const comments = {
    canSendToClaude: () => answer(),
    anchorFor: async (element) => ({ on: element.textContent }),
    sendToClaude: (...given) => {
      sent.push(given)
      return send()
    },
  }
  const database = makeDatabase()
  const kept = `sent/${data.round}`
  /** What a tap does: the button's name before it, how many blocks it sent and copied, and what the page says then. */
  const use = async () => {
    const before = [sent.length, clipboard.copied.length]
    const name = tidy(foot().button.textContent)
    await tap()
    const isFocused = document.activeElement === foot().button
    return [name, sent.length - before[0], clipboard.copied.length - before[1], foot().told, isFocused]
  }
  const copying = [word('copy'), 0, 1, word('copied'), true]
  const open = answered.cases.filter(({ mark }) => !mark).length
  const sending = [word('send'), 1, 0, word('goneSome', open), true]
  /** Where Claude cannot be called, the answers still go into the database, and the person says so in the conversation. */
  const keeping = [word('sent'), 0, 0, word('kept'), true]
  const sendingAgain = [word('sent'), ...sending.slice(1)]
  /** The button's name, and whether anything asks for another tap: its own green, or the way to the next open question. */
  const button = () => [tidy(foot().button.textContent), isGreen(foot().button) || foot().next.checkVisibility()]

  const states = [asked.map(({ name }) => name), tidy(foot().button.textContent)]
  check('at load the page asks for the comments and its database, and waits for nothing', states, [['comments', 'db'], word('copy')])
  for (const [at, { mark }] of answered.cases.entries()) if (mark) markItem(at + 1, mark)
  check('while the runtime has not answered, every item can be answered and the button copies', await use(), copying)
  await give('comments', null)
  await give('db', null)
  check('so it does where the runtime gives neither', await use(), copying)

  await comeBack()
  await give('comments', comments)
  check('and until it is known whether the page can send', await use(), copying)
  await new Promise((resolve) => setTimeout(resolve, 2000))
  check('and as long as the database is not there', await use(), copying)
  await give('db', database.api)
  check('or has not said what another device wrote', await use(), copying)
  database.answer()
  await moment()
  check('then one tap sends', await use(), sending)
  check('the whole block goes into the database', documents.get(kept)?.block, answered.block)
  check('later than every draft', data.items.every(({ number }) => !(documents.get(`draft-${data.round}/${number}`)?.changedAt > documents.get(kept).at)), true)
  check('and with it the thread of the comment, by which that is closed once Claude has the answers', documents.get(kept).thread, 't1')
  check('and the comment says where it is', sent, [[{ anchor: { on: data.title }, text: answered.block.split('\n')[0] }]])
  check('the button itself then says that they have gone, and nothing asks for a tap', button(), [word('sent'), false])
  readWords(check, data)
  pickAnswer(1, 'A')
  check('a changed answer can be sent', button(), [word('send'), true])
  readWords(check, data)
  pickAnswer(1, 'B')
  check('and what was sent still counts as sent once it is back', button(), [word('sent'), false])

  let allow
  send = () => new Promise((resolve) => (allow = resolve))
  await tap()
  check('while a sending waits, the page says so, and the button what the next tap does', [foot().told, tidy(foot().button.textContent)], [word('sending'), word('copy')])
  readWords(check, data)
  // As on a phone, where the question whether the page may do so leads away from it.
  await comeBack()
  await tap()
  check('a second tap then copies and sends nothing twice', [sent.length, clipboard.copied.at(-1), foot().told], [2, answered.block, word('copied')])
  allow({ threadId: 't2' })
  await moment()
  check('once it went through, the page says so', foot().told, word('goneSome', open))
  readWords(check, data)
  await tap()
  pickAnswer(1, 'A')
  allow({ threadId: 't2' })
  await moment()
  check('but not where an answer changed meanwhile, and the button can send again', [foot().told, tidy(foot().button.textContent)], ['', word('send')])
  pickAnswer(1, 'B')
  send = post

  answer = () => never
  await comeBack()
  check('back in view, the button sends as before until another answer is there', await use(), sendingAgain)
  for (const [name, other] of [
    ['"no_session"', async () => 'no_session'],
    ['a rejected question', async () => Promise.reject(new Error('unavailable'))],
  ]) {
    answer = other
    await comeBack()
    documents.delete(kept)
    check(`back in view with ${name}, the button keeps them on the page alone`, [await use(), documents.get(kept)?.block], [keeping, answered.block])
  }
  readWords(check, data)
  answer = async () => 'available'
  await comeBack()
  send = async () => Promise.reject(new Error('consent_required'))
  check('where the call is refused, they are kept there too', await use(), [word('sent'), 1, 0, word('kept'), true])
  send = post

  database.set = async () => Promise.reject(new Error('quota_exceeded'))
  check('where the database refuses, nobody is called and the answers are copied', await use(), [word('sent'), 0, 1, word('copied'), true])
  pickAnswer(1, 'A')
  check('and the button is no longer called "Send"', tidy(foot().button.textContent), word('copy'))
  pickAnswer(1, 'B')
  await comeBack()
  let lose
  database.set = () => new Promise((_, reject) => (lose = reject))
  await tap()
  check('while the database takes its time, the page says so', foot().told, word('sending'))
  await tap()
  check('and a second tap copies', foot().told, word('copied'))
  lose(new Error('unavailable'))
  await moment()
  check('where it fails then, nothing says that they have gone', foot().told, word('copied'))
  database.set = async () => {}

  await comeBack()
  const long = 'ü'.repeat(20_000)
  writeNote(1, long)
  check('a long answer is sent as any other', [await use(), documents.get(kept).block.includes(`1 B: ${long}\n`)], [sending, true])

  writeNote(1, 'x')
  for (const card of cards) if (stateOf(card) !== 'answered') card.querySelector('input').click()
  check('with all answered the button is green', button(), [word('send'), true])
  await tap()
  check('and no more once they have gone', [foot().told, button()], [word('gone'), [word('sent'), false]])
  readWords(check, data)
  await pauseOver()
}

/** What was sent still counts as sent where the page is opened again, here or at another device. */
async function reopened(check, data) {
  const word = wordsOf(data)
  const database = makeDatabase()
  await give('comments', { canSendToClaude: async () => 'available' })
  await give('db', database.api)
  database.answer()
  await moment()
  const button = () => tidy(foot().button.textContent)
  check('opened again, the button says that they have gone', [button(), isGreen(foot().button)], [word('sent'), false])
  pickAnswer(1, 'A')
  check('and a changed answer can be sent', button(), word('send'))
}

/**
 * What the page does with what a browser fills in where it goes back to it: without an event, before `pageshow`. The part
 * fills it in itself, so that a browser does so is not shown here.
 */
async function filledIn(check, data) {
  const clipboard = plantClipboard()
  const other = data.items.find((item) => item.options && item.recommended)
  const written = data.items.find((item) => draftOf(item) !== undefined)
  const [first, second] = [other, written].map((item) => cards[item.number - 1])
  first.querySelector('[value=none]').checked = true
  noteOf(first).value = 'Filled in'
  second.querySelector('[value=change]').checked = true
  wordingOf(second).value = 'Filled in too'
  dispatchEvent(new PageTransitionEvent('pageshow'))
  await tap()
  const lines = clipboard.copied.pop()?.split('\n') ?? []
  const wanted = [`${other.number} none: Filled in`, `${written.number} text: Filled in too`]
  check('without storage the block says what the browser filled in', wanted.filter((line) => !lines.includes(line)), [])
}
