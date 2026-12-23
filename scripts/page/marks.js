// What a person marks and writes on the page, without a mouse. scripts/page-test.ts runs `marks` at each width, `kept` where
// the page is opened again in the same browser, and `fresh` where none of it may show: in the next round, and without storage.

/** An answer for every item of the page, as the page keeps it. */
function planMarks(data) {
  const plan = Object.fromEntries(data.items.map((item) => [item.number, { pick: item.options ? 'none' : 'fits' }]))
  const other = data.items.find((item) => item.options && item.recommended)
  // The last option, since a row that is swiped would show the first one anyway.
  const letters = other.options.map((_, at) => String.fromCharCode(65 + at))
  plan[other.number] = { pick: letters.findLast((letter) => letter !== other.recommended), note: 'Zwei Zeilen,\neine mit "\\n"' }
  const pictured = data.items.find((item) => item.recommended === 'fits' && item.exhibits?.some((exhibit) => exhibit.file))
  // A word longer than a phone is wide, as an address or a path can be.
  plan[pictured.number].note = `Größer ${'w'.repeat(120)}`
  const written = data.items.find((item) => draftOf(item) !== undefined)
  plan[written.number] = { pick: 'change', text: changeWord(draftOf(written)) }
  return plan
}

const draftOf = (item) => (item.options ? undefined : item.exhibits?.find((exhibit) => !exhibit.file)?.text)

const changeWord = (text) => text.replace(/\w+/, 'Changed'.repeat(17))

/** What is chosen on each item, and what its note, its field for the wording and its draft hold where they are to be seen. */
function seeMarks() {
  const see = (element) => (element?.checkVisibility() ? (element.value ?? element.textContent) : null)
  return every('fieldset').map((group) => [
    group.querySelector(':checked')?.value ?? null,
    ...['.note textarea', '.wording', '.approve > .exhibits .draft'].map((selector) => see(group.querySelector(selector))),
  ])
}

function expectMarks(data, plan) {
  return data.items.map((item) => {
    const { pick = item.recommended ?? null, note = pick === 'change' || pick === 'none' ? '' : null, text } = plan[item.number] ?? {}
    const draft = draftOf(item) ?? null
    return pick === 'change' && draft !== null ? [pick, note, text ?? draft, null] : [pick, note, null, draft]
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
  const target = isRadio ? getComputedStyle(answer.querySelector('label'), '::after') : getComputedStyle(control)
  const faults = []
  if (document.activeElement !== control) faults.push('takes no focus')
  if (outline.outlineStyle !== 'solid' || parseFloat(outline.outlineWidth) < 2) faults.push('shows no focus')
  if (parseFloat(target.width) < 44 || parseFloat(target.height) < 44) faults.push(`is ${target.width} by ${target.height}`)
  return faults.map((fault) => `${control.outerHTML} ${fault}`)
}

async function marks(check, data) {
  const plan = planMarks(data)
  await lookAtPictures(check, data)

  const faults = []
  data.items.forEach((item, at) => {
    for (const control of every('button, input, textarea, a', every('fieldset')[at])) {
      if (!control.checkVisibility()) continue
      faults.push(...visit(control))
      const { pick, note } = plan[item.number]
      if (control.value === pick || (note && control.matches('.add'))) control.click()
      if (note && control.matches('.note textarea')) write(control, note)
    }
    const { text } = plan[item.number]
    const field = every('fieldset')[at].querySelector('.wording')
    if (!text) return
    faults.push(...visit(field))
    write(field, changeWord(field.value))
  })
  check('each control takes the focus, shows it and is 44 pixels high and wide', faults, [])
  check('a note opens by its button, with "None of these" or with "Change", where the draft becomes a field too', seeMarks(), expectMarks(data, plan))
  check('the page keeps each mark, also on an answer that was chosen already', saved, plan)
  check('the open fields do not make it scroll sideways', document.documentElement.scrollWidth, innerWidth)

  const [number] = Object.entries(plan).find(([, mark]) => mark.text)
  const answer = (value) => document.querySelector(`[name=item-${data.round}-${number}][value=${value}]`).click()
  answer('fits')
  check('with "Fits" the draft stands there as it was', seeMarks()[number - 1], expectMarks(data, { [number]: { pick: 'fits' } })[number - 1])
  answer('change')

  const strange = every('a:not(.about a), summary, select, [tabindex], [contenteditable], [role]:not([role=status])').map((element) => element.outerHTML)
  check('every control is a button, a radio button, a field or a link in a line, in the order of the page', strange, [])
  const moves = (style) => style.animationName !== 'none' || style.transitionDuration !== '0s' || style.scrollBehavior !== 'auto'
  check('nothing moves by itself', every('*').filter((element) => moves(getComputedStyle(element))).length, 0)
  const title = document.querySelector('h1').getBoundingClientRect()
  if (innerWidth <= 390) check('it has a gutter of 16 pixels', [title.left, innerWidth - title.right], [16, 16])
}

async function lookAtPictures(check, data) {
  const shown = data.items.flatMap((item) => [item, ...(item.options ?? [])]).flatMap((part) => part.exhibits ?? [])
  const exhibits = shown.filter((exhibit) => exhibit.file)
  const seen = []
  for (const [at, img] of every('.exhibit img').entries()) {
    const picture = new Image()
    // The test's virtual time waits for a load, one that fails too, but runs on during `decode()`: the page then ends too early.
    await new Promise((resolve) => Object.assign(picture, { onload: resolve, onerror: resolve, src: data.pictures[exhibits[at].file] }))
    const size = picture.naturalWidth / (exhibits[at].scale ?? 1)
    img.scrollIntoView({ block: 'center', inline: 'center' })
    const { left, top, width, height } = img.getBoundingClientRect()
    const button = img.parentElement.querySelector('button')
    const percent = Math.round((100 * width) / size)
    seen.push({ size, percent, button })
    const about = `the picture "${img.alt}" `
    const line = button.checkVisibility() ? button.textContent : null
    check(`${about}offers its full size where it is shown clearly smaller`, line, percent < 70 ? data.words.fullSize : null)
    const target = document.elementFromPoint(left + width / 2, top + height / 2)
    const wanted = percent < 70 ? button : (img.closest('.answer')?.querySelector('label') ?? img)
    check(`${about}is part of the target it belongs to`, target === wanted, true)
  }
  const isSeen = [25, 82].map((wanted) => seen.some(({ percent }) => percent === wanted))
  if (innerWidth === 390) check('one picture is shown at 25 percent of its size and one at 82', isSeen, [true, true])

  const { size, button } = seen.sort((a, b) => b.size - a.size)[0]
  button.focus()
  button.click()
  const box = document.querySelector('dialog')
  const close = box.querySelector('button')
  check('the button opens the picture at its true size', box.matches(':modal') && box.querySelector('img').getBoundingClientRect().width, size)
  check('the focus is on the button that closes it', document.activeElement === close, true)
  check('that button shows its focus and is large enough', visit(close), [])
  readWords(check, data)
  await moment()
  const [picture, foot] = [box.querySelector('img'), close].map((element) => element.getBoundingClientRect())
  check('the picture has the whole width of the box, from its first line on', [picture.width, picture.top, box.scrollWidth], [size, 0, Math.max(size, innerWidth)])
  check('it opens at the middle of its width', picture.left, Math.min(0, (innerWidth - size) / 2))
  check('the button stands at the foot of the box', [foot.top > innerHeight - 100, foot.bottom <= innerHeight], [true, true])
  box.scrollTo(box.scrollWidth, box.scrollHeight)
  const [edge, inView] = [box.querySelector('img').getBoundingClientRect().right, close.getBoundingClientRect()]
  check('the box scrolls to the picture\'s edge, and the button stays in view', [edge <= innerWidth, inView.left >= 0, inView.top >= 0], [true, true, true])
  close.click()
  check('closed, the focus is back on the picture\'s button', [box.open, document.activeElement === button], [false, true])
}

function kept(check, data) {
  const plan = planMarks(data)
  check('opened again, the page has the same picks, notes and wordings', [seeMarks(), saved], [expectMarks(data, plan), plan])
  const isInView = ({ left, right }) => left >= 0 && right <= innerWidth
  const chosen = every('.options > :has(:checked)').map((option) => isInView(option.getBoundingClientRect()))
  check('a row that is swiped opens at the person\'s choice', chosen, [true])

  const readStored = () => JSON.parse(localStorage.getItem(key))
  const [first, second] = data.items.map((item) => item.number)
  const newer = { ...plan, [second]: { pick: 'A', note: 'From another tab' } }
  localStorage.setItem(key, JSON.stringify(newer))
  every('fieldset')[0].querySelector(':checked').click()
  check('a mark leaves what another tab has stored of the other items', readStored(), newer)
  localStorage.setItem(key, '{')
  every('fieldset')[0].querySelector(':checked').click()
  check('and takes the place of what cannot be read', readStored(), { [first]: plan[first] })
}

function fresh(check, data) {
  check('it shows its recommended answers alone', [seeMarks(), saved], [expectMarks(data, {}), {}])
}
