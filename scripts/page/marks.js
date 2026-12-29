// What a person marks and writes on the page, without a mouse. scripts/page-test.ts runs `marks` at each width, `kept` where
// the page is opened again in the same browser, and `fresh` where none of it may show: in the next round, and without storage.

/** An answer for every item of the page. */
function planMarks(data) {
  const plan = Object.fromEntries(data.items.map((item) => [item.number, { pick: item.options ? 'none' : 'fits' }]))
  const other = data.items.find((item) => item.options && item.recommended)
  // The last option, since the pictures would show the first one anyway.
  plan[other.number] = { pick: String.fromCharCode(64 + other.options.length), note: 'Zwei Zeilen,\neine mit "\\n"' }
  const pictured = data.items.find((item) => item.recommended === 'fits' && item.exhibits?.some(hasFile))
  // A word longer than a phone is wide, as an address or a path can be.
  plan[pictured.number].note = `Größer ${'w'.repeat(120)}`
  const written = data.items.find((item) => draftOf(item) !== undefined)
  plan[written.number] = { pick: 'change', text: changeWord(draftOf(written)) }
  // Without a draft, or with two, there is no field for another wording.
  const told = data.items.filter((item) => !item.options && !item.exhibits?.some(hasFile) && draftOf(item) === undefined)
  for (const { number } of told) plan[number] = { pick: 'change' }
  return plan
}

/** The one drafted text of an item to approve, which the person can edit. */
function draftOf({ options, exhibits = [] }) {
  const drafts = options ? [] : exhibits.filter((exhibit) => !hasFile(exhibit))
  return drafts.length === 1 ? drafts[0].text : undefined
}

const changeWord = (text) => text.replace(/\w+/, 'Changed'.repeat(17))

const noteOf = (card) => card.querySelector('textarea[name^=note-]')
const wordingOf = (card) => card.querySelector('textarea[name^=text-]')

/** What is chosen on each item, and what its note and its field for the wording hold where they are to be seen. */
function seeMarks() {
  const see = (element) => (element?.checkVisibility() ? element.value : null)
  return cards.map((card) => [card.querySelector(':checked')?.value ?? null, see(noteOf(card)), see(wordingOf(card))])
}

function expectMarks(data, plan) {
  return data.items.map((item) => {
    const { pick = null, note = pick === 'change' || pick === 'none' ? '' : null, text } = plan[item.number] ?? {}
    return [pick, note, pick === 'change' ? (text ?? draftOf(item) ?? null) : null]
  })
}

function write(field, text) {
  field.value = text
  field.dispatchEvent(new Event('input'))
}

/** Gives a control the focus and says what a person without a mouse, or with a thumb, would miss on it. */
function visit(control) {
  const answer = control.closest('.answer')
  const isRadio = control.type === 'radio'
  control.focus()
  const outline = getComputedStyle(isRadio ? answer : control)
  // A tap around a small control meets the area that `::after` lays over it.
  const areas = [getComputedStyle(control), getComputedStyle(isRadio ? answer.querySelector('label') : control, '::after')]
  const faults = []
  if (document.activeElement !== control) faults.push('takes no focus')
  if (outline.outlineStyle !== 'solid' || parseFloat(outline.outlineWidth) < 2) faults.push('shows no focus')
  const isLarge = ({ width, height }) => parseFloat(width) >= 44 && parseFloat(height) >= 44
  if (!areas.some(isLarge)) faults.push(`is ${areas.map(({ width, height }) => `${width} by ${height}`).join(' and ')}`)
  return faults.map((fault) => `${control.outerHTML} ${fault}`)
}

async function marks(check, data) {
  const plan = planMarks(data)
  await lookAtPictures(check, data)
  await jump(check, data)

  const faults = []
  for (const [at, item] of data.items.entries()) {
    const { pick, note, text } = plan[item.number]
    const card = cards[at]
    // The answer that is told is the one that can be chosen.
    const tab = card.querySelector(`.tabs [value=${pick}]`)
    if (tab?.checkVisibility()) tab.click()
    for (const control of every('button, input, textarea, a', card)) {
      if (!control.checkVisibility({ visibilityProperty: true })) continue
      faults.push(...visit(control))
      if ((control.type === 'radio' && control.value === pick) || (note && control.matches('.add'))) control.click()
      if (note && control === noteOf(card)) write(control, note)
    }
    if (!text) continue
    const field = wordingOf(card)
    faults.push(...visit(field))
    write(field, changeWord(field.value))
  }
  check('each control takes the focus, shows it and is 44 pixels high and wide', faults, [])
  check('a note opens by its button, with "None of these" or with "Change", which opens the draft in a field too', seeMarks(), expectMarks(data, plan))
  check('each question tells that it is answered', cards.filter((card) => stateOf(card) !== 'answered').length, 0)
  const { next, button } = foot()
  check('with all answered the button to the next open one is gone, and the other is green', [next.checkVisibility(), isGreen(button)], [false, true])
  const notes = every('textarea[name^=note-]').filter((note) => note.checkVisibility())
  const asked = data.items.flatMap((item) => {
    const { pick, note } = plan[item.number]
    const word = { none: 'askOther', change: draftOf(item) ? 'note' : 'askChange' }[pick] ?? (note ? 'note' : null)
    return word ? [data.words[word]] : []
  })
  check('each open note asks for what the answer leaves open', notes.map((note) => [note.placeholder, note.ariaLabel]), asked.map((word) => [word, word]))
  check('the open fields do not make it scroll sideways', document.documentElement.scrollWidth, innerWidth)
  readWords(check, data)

  const strange = every('a:not(.about a), summary, select, [tabindex]:not([tabindex="-1"]), [contenteditable], [role]:not([role=status], [role=group], [role=img])').map((element) => element.outerHTML)
  check('every control is a button, a radio button, a field or a link in a description, in the order of the page', strange, [])
  const moves = (style) => style.animationName !== 'none' || style.transitionDuration !== '0s' || style.scrollBehavior !== 'auto'
  check('nothing moves by itself', every('*').filter((element) => moves(getComputedStyle(element))).length, 0)
}

async function lookAtPictures(check, data) {
  const exhibits = data.items.flatMap((item) => [item, ...(item.options ?? [])]).flatMap(picturesOf)
  const seen = []
  for (const [at, img] of every('.exhibit img').entries()) {
    // A PNG names its width in its bytes 16 to 19. Loaded anew for it, a picture now and then never came in the test's virtual time.
    const bytes = Uint8Array.from(atob(data.pictures[exhibits[at].file].split(',')[1]), (letter) => letter.charCodeAt(0))
    const size = new DataView(bytes.buffer).getUint32(16) / (exhibits[at].scale ?? 1)
    img.scrollIntoView({ block: 'center', inline: 'center' })
    // The browser tells of it with its next frame, which here comes at any time or never. Told as late as in `jump`, it would hide
    // the answer that has the focus.
    img.closest('.pictures').dispatchEvent(new Event('scroll'))
    const { left, top, width, height } = boxOf(img)
    const percent = Math.round((100 * width) / size)
    const button = img.nextElementSibling
    seen.push({ size, percent, button })
    const target = document.elementFromPoint(left + width / 2, top + height / 2)
    check(`the picture "${img.alt}" opens with a tap where it is shown clearly smaller, and else not`, target === (percent < 70 ? button : img), true)
  }
  if (innerWidth === 390) check('one picture is shown clearly smaller there and one nearly at its size', [Math.min, Math.max].map((most) => most(...seen.map(({ percent }) => percent)) < 70), [true, false])

  const { size, button } = seen.sort((a, b) => b.size - a.size)[0]
  button.focus()
  button.click()
  const box = document.querySelector('dialog:modal')
  const close = box.querySelector('button')
  check('a tap opens the picture at its true size, in the button that closes it', [boxOf(close.querySelector('img')).width, document.activeElement === close], [size, true])
  check('that button shows its focus and is large enough', visit(close), [])
  readWords(check, data)
  await moment()
  check('it opens at the middle of its width', boxOf(close.querySelector('img')).left, Math.min(0, (innerWidth - size) / 2))
  box.scrollTo(box.scrollWidth, box.scrollHeight)
  check('and scrolls to its edge', boxOf(close.querySelector('img')).right <= innerWidth, true)
  close.click()
  check('closed, the focus is back on the picture\'s button', [box.open, document.activeElement === button], [false, true])
}

/** The button leads through the open questions, one tap each, and from the last back to the first. */
async function jump(check, data) {
  const { next } = foot()
  const numbers = data.items.map((item) => item.number)
  // The first one is read already.
  const open = [...numbers.slice(1), numbers[0]]
  const seen = []
  scrollTo(0, 0)
  for (const _ of [...open, 'once more']) {
    await tap(next)
    const at = cards.findIndex((card) => card.contains(document.activeElement))
    const { top } = boxOf(cards[at])
    seen.push(at + 1, Math.round(top) >= 0 && top < innerHeight - 100)
  }
  check('each tap leads to the next open question, and after the last to the first', seen, [...open, open[0]].flatMap((number) => [number, true]))
}

function kept(check, data) {
  const plan = planMarks(data)
  check('opened again, the page has the same picks, notes and wordings', seeMarks(), expectMarks(data, plan))
  const other = data.items.find((item) => item.options && item.recommended)
  check('the pictures open at the person\'s choice', every('.tabs [aria-current]').map((tab) => tab.value), [plan[other.number].pick])

  write(noteOf(cards[0]), '')
  check('a note that is emptied to be written anew keeps its field', noteOf(cards[0]).checkVisibility(), true)

  const key = `orchestra ${data.page} ${data.round}`
  const [first, second] = data.items.map((item) => item.number)
  const mark = () => write(noteOf(cards[0]), 'Changed')
  localStorage.setItem(key, JSON.stringify({ [second]: { pick: 'A', note: 'From another tab' } }))
  mark()
  const mine = [plan[first].pick, 'Changed']
  const storedOf = () => Object.entries(JSON.parse(localStorage.getItem(key))).map(([number, { pick, note }]) => [Number(number), pick, note])
  check('a mark leaves what another tab has stored of the other items', storedOf(), [[first, ...mine], [second, 'A', 'From another tab']])
  localStorage.setItem(key, '{')
  mark()
  check('and takes the place of what cannot be read', storedOf(), [[first, ...mine]])
}

function fresh(check, data) {
  check('no answer shows', [seeMarks(), cards.filter((card) => stateOf(card) === 'answered').length], [expectMarks(data, {}), 0])
}
