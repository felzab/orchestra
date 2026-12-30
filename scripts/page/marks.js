// What a person marks and writes on the page, without a mouse. scripts/page-test.ts runs `marks` at each width, `kept` where
// the page is opened again in the same browser, and `fresh` where none of it may show: in the next round, and without storage.

/** An answer for every item of the page. */
function planMarks(data) {
  const plan = Object.fromEntries(data.items.map((item) => [item.number, { pick: item.options ? 'none' : 'fits' }]))
  const other = data.items.find((item) => item.options && item.recommended)
  plan[other.number] = { pick: String.fromCharCode(64 + other.options.length), note: 'Zwei Zeilen,\neine mit "\\n"' }
  const pictured = data.items.find((item) => item.recommended === 'fits' && item.exhibits?.some(hasFile))
  // A word longer than a phone is wide, as an address or a path can be.
  plan[pictured.number].note = `Größer ${'w'.repeat(120)}`
  const written = data.items.find((item) => draftOf(item) !== undefined)
  plan[written.number] = { pick: 'change', text: changeWord(draftOf(written)) }
  // Without a draft, with a long one or with two, there is no field for another wording.
  const told = data.items.filter((item) => !item.options && !item.exhibits?.some(hasFile) && draftOf(item) === undefined)
  for (const { number } of told) plan[number] = { pick: 'change' }
  return plan
}

/** The one drafted text of an item to approve. */
function textOf({ options, exhibits = [] }) {
  const drafts = options ? [] : exhibits.filter((exhibit) => !hasFile(exhibit))
  return drafts.length === 1 ? drafts[0] : undefined
}

/** Its words where the person can edit them, which they can as long as it is short. */
function draftOf(item) {
  const { text } = textOf(item) ?? {}
  return text?.length <= 400 && inLines(text).length <= 3 ? text : undefined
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
  lookAtPictures(check, data)
  await jump(check, data)

  const faults = []
  for (const [at, item] of data.items.entries()) {
    const { pick, note, text } = plan[item.number]
    const card = cards[at]
    for (const control of every('button, input, textarea, a', card)) {
      if (!control.checkVisibility()) continue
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
  const hidden = cards.flatMap((card) =>
    every('button, input, textarea, a', card).filter((control) => {
      if (!control.checkVisibility()) return false
      const whole = control.closest('.answer') ?? control
      // Nothing is drawn here, so a long picture is not cut yet, and no window holds the button over it.
      if (boxOf(whole).height > innerHeight) return false
      document.activeElement.blur()
      scrollBy(0, boxOf(whole).top)
      control.focus()
      // Of a field the browser brings the line that is written in into view: the last one, 12 pixels from the field's edge.
      const { top, bottom } = boxOf(whole)
      const seen = !control.matches('textarea') ? top : control.value ? bottom - 36 : top + 12
      return seen < boxOf(card.querySelector('.strip')).bottom - 1
    }))
  check('none that takes the focus at the top edge stays below the strip of its card', hidden.map((control) => control.outerHTML), [])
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

  const strange = every('a:not(.about a), summary, select, [tabindex]:not([tabindex="-1"], .slide), [contenteditable], [role]:not([role=status], [role=group], [role=img])').map((element) => element.outerHTML)
  check('every control is a button, a radio button, a field or a link in a description, in the order of the page', strange, [])
  const moves = (style) => style.animationName !== 'none' || style.transitionDuration !== '0s' || style.scrollBehavior !== 'auto'
  check('nothing moves by itself', every('*').filter((element) => moves(getComputedStyle(element))).length, 0)
}

/** What the bar of the large view says, and the picture that is in view below it. */
function seeFull() {
  const slide = document.querySelector('.slide:not([inert])')
  return [tidy(document.querySelector('.told-view').textContent), slide.querySelector('img').alt, document.activeElement === slide]
}

const pressArrow = (key) => document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))

function lookAtPictures(check, data) {
  const misses = every('.zoom').filter((zoom) => {
    if (!zoom.checkVisibility()) return false
    zoom.scrollIntoView({ block: 'center', inline: 'center' })
    const { left, top, width, height } = boxOf(zoom.parentElement)
    return !zoom.contains(document.elementFromPoint(left + width / 2, top + height / 2))
  })
  check('a tap on any picture meets the button that opens it', misses.length, 0)

  // Of the first item one option of four has no picture, and the last two captions differ.
  const [card] = cards
  const zooms = every('.pictures:not([hidden]) .zoom', card)
  const { words } = data
  const tell = (letter, name, caption, at) => `${letter} ${name}${caption}${words.place.replace('{n}', at).replace('{count}', 3)}`
  const a = [tell('A', 'The view', 'Phone', 1), 'A photo of hills', true]
  const b = [tell('B', 'The rooms', 'Phone', 2), 'A list of rooms', true]
  const d = [tell('D', 'The dates', 'Phone, dark', 3), 'A calendar', true]
  zooms[1].focus()
  zooms[1].click()
  const box = document.querySelector('dialog:modal')
  const [back, on, choose, shut] = ['back', 'on', 'choose', 'shut'].map((name) => box.querySelector(`.${name}`))
  const seen = [seeFull()]
  for (const step of [() => on.click(), () => on.click(), () => back.click(), () => pressArrow('ArrowLeft'), () => pressArrow('ArrowRight')]) {
    step()
    seen.push(seeFull())
  }
  check('a picture opens large under its option, and the buttons and the arrow keys lead round to the same view of the others', seen, [b, d, a, d, b, d])
  check('the buttons above it show their focus and are large enough', [back, on, choose, shut].flatMap(visit), [])
  const isPicked = () => [tidy(choose.textContent), choose.matches('.chosen'), card.querySelector(':checked')?.value ?? null, every('.exhibit.chosen', card).length]
  const picks = [isPicked()]
  for (const _ of ['choose', 'take back']) {
    choose.click()
    picks.push(isPicked())
    readWords(check, data)
  }
  const [will, was] = ['choose', 'chosen'].map((word) => words[word].replace('{n}', 'D'))
  check('its button chooses the option in view, says so, and takes it back', picks, [[will, false, null, 0], [was, true, 'D', 1], [will, false, null, 0]])
  shut.click()
  check('closed, the focus is back on the picture it came from', [box.open, document.activeElement === zooms[1]], [false, true])

  const judged = data.items.findIndex((item) => !item.options && picturesOf(item).length > 1)
  const [wide] = every('.zoom', cards[judged])
  wide.click()
  const slide = document.activeElement
  const [img] = every('img', slide)
  const [before, after] = picturesOf(data.items[judged])
  const place = (at) => words.place.replace('{n}', at).replace('{count}', 2)
  check('a picture to approve opens with its caption and nothing to choose', [seeFull(), box.querySelector('.choose')], [[before.caption + place(1), before.text, true], null])
  check('at its true size', boxOf(img).width, 1440)
  // Its picture was loaded before, but the browser tells of it at a time of its own.
  img.onload()
  check('from the middle of its width', Math.round(boxOf(img).left), Math.min(0, (innerWidth - 1440) / 2))
  if (innerWidth < 1440) {
    pressArrow('ArrowRight')
    check('the arrow keys leave a wider picture only at its edge', seeFull()[1], before.text)
  }
  slide.scrollLeft = slide.scrollWidth
  check('which it scrolls to', boxOf(img).right <= innerWidth, true)
  pressArrow('ArrowRight')
  check('and there they lead on', seeFull(), [after.caption + place(2), after.text, true])
  document.activeElement.click()
  check('a tap on the picture closes it too', box.open, false)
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
  const chosen = every('.exhibit.chosen .letter').map(read)
  check('the picture of what the person chose is marked', chosen, [plan[other.number].pick])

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
