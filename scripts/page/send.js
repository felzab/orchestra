// What the button at the foot gives back. scripts/page-test.ts runs `copies` on a page of tests/blocks.ts as a local file,
// `sends` on the same page with the runtime of a published one, and `filledIn` where nothing can be stored.

const foot = () => ({
  button: document.querySelector('footer button'),
  told: document.querySelector('[role=status]').textContent,
  count: document.querySelector('.count').textContent,
  byHand: document.querySelector('footer textarea'),
})

const moment = () => new Promise((resolve) => setTimeout(resolve, 50))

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

/** Uses the button as from a keyboard. */
async function tap() {
  const { button } = foot()
  button.focus()
  button.click()
  await moment()
}

const groupOf = (number) => every('fieldset')[number - 1]
const pickAnswer = (number, value) => groupOf(number).querySelector(`[value=${value}]`).click()
const writeNote = (number, text) => write(groupOf(number).querySelector('.note textarea'), text)

/** Marks an item. Where the block holds no new wording, one was written on the way and taken back. */
function markItem(number, { pick, text, note }) {
  const field = groupOf(number).querySelector('.wording')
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

async function copies(check, data) {
  const word = wordsOf(data)
  const clipboard = plantClipboard()
  const open = answered.cases.findIndex(({ recommended }) => recommended === undefined) + 1
  const last = answered.cases.length

  const missing = [word('needsAnswer', 1), `${word('marked', 0)}, ${word('recommendedCount', last - 1)}`]
  check('the button says that an answer is missing, and beside it both figures stand', [foot().button.textContent, foot().count], missing)
  scrollTo(0, document.body.scrollHeight)
  await tap()
  const first = groupOf(open).querySelector('input')
  check('the button then goes to that item\'s first answer and copies nothing', [document.activeElement === first, clipboard.copied], [true, []])
  const [question, answer, bar] = [groupOf(open), first, foot().button].map((element) => element.getBoundingClientRect())
  check('its question and that answer are in view above the bar', [question.top >= 0, answer.bottom <= bar.top], [true, true])

  const { note } = answered.cases[open - 1].mark
  writeNote(open, note)
  check('a note alone is enough there, and counts as marked', foot().count, `${word('marked', 1)}, ${word('recommendedCount', last - 1)}`)
  await tap()
  const lines = [`1 to ${open - 1} as recommended`, `${open} note: ${note}`, `${open + 1} to ${last} as recommended`]
  check('and the block holds it', clipboard.copied.pop()?.split('\n').slice(1), lines)

  const marks = answered.cases.map(({ mark }, at) => ({ number: at + 1, mark })).filter(({ mark }) => mark)
  const picked = marks.filter(({ mark }) => mark.pick)
  for (const { number, mark } of picked.slice(0, 2)) markItem(number, { pick: mark.pick })
  check('a tap on the recommended answer counts as marked', foot().count, `${word('marked', 3)}, ${word('recommendedCount', last - 3)}`)
  const noted = marks.find(({ number, mark }) => !mark.pick && number !== open)
  markItem(noted.number, noted.mark)
  check('the two figures make up all items', foot().count, `${word('marked', 4)}, ${word('recommendedCount', last - 4)}`)

  for (const { number, mark } of marks) markItem(number, mark)
  await tap()
  check('the button copies the whole block, byte for byte', clipboard.copied, [answered.block])
  check('it says so and keeps the focus', [foot().told, document.activeElement === foot().button], [word('copied'), true])
  check('the button shows its focus and is large enough', visit(foot().button), [])
  readWords(check, data)
  pickAnswer(1, 'B')
  check('with the next change that no longer stands there', foot().told, '')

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
  check('the bar does not make the page scroll sideways', document.documentElement.scrollWidth, innerWidth)
}

async function sends(check, data) {
  const word = wordsOf(data)
  const clipboard = plantClipboard()
  const sent = []
  const never = new Promise(() => {})
  let answer = () => new Promise((resolve) => setTimeout(resolve, 2000, 'available'))
  let send = async () => {}
  const comments = {
    canSendToClaude: () => answer(),
    anchorFor: async (element) => ({ on: element.textContent }),
    sendToClaude: (...given) => {
      sent.push(given)
      return send()
    },
  }
  const comeBack = async () => {
    for (const state of ['hidden', 'visible']) {
      Object.defineProperty(document, 'visibilityState', { value: state, configurable: true })
      document.dispatchEvent(new Event('visibilitychange'))
    }
    await moment()
  }
  /** What a tap does: the button's name before it, how many blocks it sent and copied, and what the page says then. */
  const use = async () => {
    const before = [sent.length, clipboard.copied.length]
    const name = foot().button.textContent
    await tap()
    const isFocused = document.activeElement === foot().button
    return [name, sent.length - before[0], clipboard.copied.length - before[1], foot().told, isFocused]
  }
  const copying = [word('copy'), 0, 1, word('copied'), true]
  const sending = [word('send'), 1, 0, word('sent'), true]

  const states = [asked.map(({ name }) => name), foot().button.textContent]
  check('at load the page asks for the comments and waits for nothing', states, [['comments'], word('needsAnswer', 1)])
  for (const [at, { mark }] of answered.cases.entries()) if (mark) markItem(at + 1, mark)
  check('while the runtime has not answered, every item can be answered and the button copies', await use(), copying)
  asked.pop().answer(null)
  await moment()
  check('so it does where the runtime gives no comments', await use(), copying)

  await comeBack()
  asked.pop().answer(comments)
  await moment()
  check('and until it is known whether the page can send', await use(), copying)
  await new Promise((resolve) => setTimeout(resolve, 2000))
  check('then one tap sends', await use(), sending)
  check('the block and nothing else', sent, [[{ anchor: { on: data.title }, text: answered.block }]])

  let allow
  send = () => new Promise((resolve) => (allow = resolve))
  await tap()
  check('while a sending waits, the page says so, and the button what the next tap does', [foot().told, foot().button.textContent], [word('sending'), word('copy')])
  await tap()
  check('a second tap then copies and sends nothing twice', [sent.length, clipboard.copied.at(-1), foot().told], [2, answered.block, word('copied')])
  allow()
  await moment()
  check('once it went through, the page says so', foot().told, word('sent'))
  await tap()
  pickAnswer(1, 'A')
  allow()
  await moment()
  check('but not where an answer changed meanwhile, and the button can send again', [foot().told, foot().button.textContent], ['', word('send')])
  pickAnswer(1, 'B')
  send = async () => {}

  // "No answer" comes first, while the button is still called "Send".
  for (const [name, other] of [
    ['no answer', () => never],
    ['"writers_only"', async () => 'writers_only'],
    ['"no_session"', async () => 'no_session'],
    ['"off"', async () => 'off'],
    ['an unknown answer', async () => 'soon'],
    ['a rejected question', async () => Promise.reject(new Error('unavailable'))],
  ]) {
    answer = other
    await comeBack()
    check(`back in view with ${name}, the button copies`, await use(), copying)
  }
  answer = async () => 'available'
  await comeBack()
  send = async () => Promise.reject(new Error('consent_required'))
  check('a refused sending copies', await use(), [word('send'), 1, 1, word('copied'), true])
  check('and the button is no longer called "Send"', foot().button.textContent, word('copy'))
  await comeBack()
  let refuse
  send = () => new Promise((_, reject) => (refuse = reject))
  await tap()
  pickAnswer(1, 'A')
  refuse(new Error('consent_required'))
  await moment()
  check('with an answer that changed meanwhile', [clipboard.copied.at(-1), foot().told], [answered.block.replace('1 B', '1 A'), word('copied')])
  pickAnswer(1, 'B')
  send = async () => {}

  await comeBack()
  for (const note of ['x'.repeat(4100), 'ü'.repeat(2100)]) {
    writeNote(1, note)
    check(`a block with ${note.length} letters "${note[0]}" is copied and not sent`, await use(), [word('send'), 0, 1, word('tooLong'), true])
    check('whole', clipboard.copied.at(-1).includes(`1 B: ${note}\n`), true)
  }
  readWords(check, data)
}

/** What a browser fills in where it goes back to the page: without an event, before `pageshow`. */
async function filledIn(check, data) {
  const clipboard = plantClipboard()
  const other = data.items.find((item) => item.options && item.recommended)
  const written = data.items.find((item) => draftOf(item) !== undefined)
  groupOf(other.number).querySelector('[value=none]').checked = true
  groupOf(other.number).querySelector('.note textarea').value = 'Filled in'
  groupOf(written.number).querySelector('.wording').value = 'Filled in too'
  dispatchEvent(new PageTransitionEvent('pageshow'))
  await tap()
  const lines = clipboard.copied.pop()?.split('\n') ?? []
  const wanted = [`${other.number} none: Filled in`, `${written.number} text: Filled in too`]
  check('without storage the block says what the browser filled in', wanted.filter((line) => !lines.includes(line)), [])
}
