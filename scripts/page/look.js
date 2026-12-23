// What a person sees on the page before touching it. scripts/page-test.ts runs this in a copy of the page, at each width.
// `check(name, seen, wanted)` notes whether the two are equal, and `data` is what the page was filled with.

const every = (selector, within = document) => [...within.querySelectorAll(selector)]
const tidy = (text) => text.replace(/\s+/g, ' ').trim()

/** The text as a screen reader gets it, without the numbers that stand there for the eye alone, the buttons and the fields. */
function read(element) {
  const copy = element.cloneNode(true)
  for (const other of every('[aria-hidden=true], button, textarea', copy)) other.remove()
  return tidy(copy.textContent)
}

function look(check, data) {
  const groups = every('fieldset')
  const resources = performance.getEntriesByType('resource').map((entry) => entry.name)
  check('the page fetches nothing', resources, [])
  check('its pictures are drawn', every('img').filter((img) => !img.complete || img.naturalWidth === 0).length, 0)
  const viewport = document.querySelector('meta[name=viewport]').content
  const head = [document.compatMode, document.documentElement.lang, document.title, viewport]
  check('it has a doctype, a language, a title and a viewport', head, ['CSS1Compat', data.language ?? 'en', data.title, 'width=device-width'])
  check('it does not scroll sideways', document.documentElement.scrollWidth, innerWidth)

  const outline = [['H1', data.title]]
  data.items.forEach(({ heading, question }, at) => {
    if (heading && heading !== data.items[at - 1]?.heading) outline.push(['H2', heading])
    outline.push([heading ? 'H3' : 'H2', question])
  })
  const headings = every('h1, h2, h3, h4, h5, h6').filter((element) => element.checkVisibility())
  check('all questions stand there at once, in order and at their level', headings.map((element) => [element.tagName, read(element)]), outline)

  data.items.forEach((item, at) => lookAtItem(check, data.words, item, groups[at]))
  check('no two items share a set of answers', new Set(every('input').map((input) => input.name)).size, data.items.length)

  for (const [at, item] of data.items.entries()) if (item.options?.some((option) => picturesOf(option).length > 0)) lookAtStrip(check, item, groups[at])
  readWords(check, data)
}

const hasFile = (exhibit) => exhibit.file !== undefined
const picturesOf = ({ exhibits = [] }) => exhibits.filter(hasFile)
const inLines = (text) => text.split(/\r?\n/)

/** A drafted text as it reads: with a meaning each line with its own, and without an empty one. */
function tellText({ text, where, meaning }) {
  return [where, ...(meaning === undefined ? [text] : inLines(text).flatMap((line, at) => [line, inLines(meaning)[at]]))]
}

function lookAtItem(check, words, item, group) {
  const about = `item ${item.number}: `
  const options = item.options?.map((option, at) => ({ ...option, value: String.fromCharCode(65 + at) }))
  const answers = options ? [...options, { value: 'none', name: words.none }] : ['fits', 'change'].map((value) => ({ value, name: words[value] }))
  check(`${about}the group is named by the question`, read(group.querySelector('legend')), item.question)
  const inputs = every('input', group).map((input) => [input.type, input.name, input.value])
  check(`${about}its answers are radio buttons of one set`, inputs, answers.map(({ value }) => ['radio', inputs[0][1], value]))
  check(`${about}the recommended answer alone is chosen`, every(':checked', group).map((input) => input.value), item.recommended ? [item.recommended] : [])

  // Two blocks that follow each other have no space between them in the text of the page, so none is compared.
  const pack = (texts) => tidy(texts.filter(Boolean).join(' ')).replaceAll(' ', '')
  const tell = (elements) => [pack(elements.map(read)), elements.flatMap((element) => every('img', element)).map((img) => img.alt)]
  const textsOf = ({ exhibits = [] }) => exhibits.filter((exhibit) => !hasFile(exhibit)).flatMap(tellText)
  // The texts of an answer in their order: letter, name with its meaning, line, drafted texts, mark and reason.
  const wanted = answers.map((answer) => {
    const reason = item.recommended === answer.value ? [words.recommended, item.reason] : []
    return [pack([answer.line && answer.value, answer.name, answer.meaning, answer.line, ...textsOf(answer), ...reason]), []]
  })
  check(`${about}each answer shows all it has, the recommended one its mark and reason`, every('.answer', group).map((answer) => tell([answer])), wanted)
  // A picture of an option stands under the option's letter and name.
  const shown = [...(options ?? []), item].flatMap((of) => picturesOf(of).map((exhibit) => ({ ...exhibit, name: of.name && [of.value, of.name] })))
  const captions = shown.flatMap(({ name = [], caption }) => [...name, caption])
  check(`${about}what it rests on is shown whole`, tell(every('.about, .shown', group)), [pack([item.line, ...captions, ...textsOf(item)]), shown.map(({ text }) => text)])
  lookAtRows(check, about, item, group)
  if (!item.line) return
  const [question, line, answer] = ['legend', '.about', '.answer'].map((selector) => group.querySelector(selector).getBoundingClientRect())
  check(`${about}its line stands between the question and the answers`, [line.top >= question.bottom, line.bottom <= answer.top], [true, true])
  const links = inLines(item.line).filter((text) => /^https:\S+$/.test(text))
  check(`${about}an address on a line of its own is a link, and no other`, every('.about a', group).map((a) => [a.href, a.target]), links.map((text) => [text, '_blank']))

  const block = group.querySelector('.about')
  if (item.line.length > 200) {
    check(`${about}a long line is folded behind one line`, [block.open, heightInLines(block)], [false, 1])
    block.querySelector('summary').click()
    // Shown anew only once the browser has laid it out.
    check(`${about}and opens with a tap`, block.open && heightInLines(block) > 1, true)
  }
}

const heightInLines = (element) => Math.round(element.getBoundingClientRect().height / parseFloat(getComputedStyle(element).lineHeight))

/** A text with a meaning: each line in a row, right above what it means, and one without a meaning over those that follow. */
function lookAtRows(check, about, item, group) {
  const text = item.exhibits?.find((exhibit) => exhibit.meaning)
  if (!text) return
  const meanings = inLines(text.meaning)
  const wanted = inLines(text.text).flatMap((line, at) => (line ? [[line, meanings[at]].filter(Boolean)] : []))
  const rows = every('.rows > *', group)
  const boxes = rows.map((row) => row.getBoundingClientRect())
  check(`${about}each line stands with its meaning, and no empty line`, rows.map((row) => (row.children.length ? [...row.children] : [row]).map(read)), wanted)
  check(`${about}each meaning stands below its line`, every('.row', group).every(({ children: [line, meaning] }) => meaning.getBoundingClientRect().top >= line.getBoundingClientRect().bottom), true)
  check(`${about}the rows stand below each other`, boxes.every(({ top }, at) => at === 0 || top >= boxes[at - 1].bottom), true)
}

/** The pictures of all options, in one strip on a phone and beside each other on a wide screen. */
function lookAtStrip(check, item, group) {
  const boxOf = (element) => element.getBoundingClientRect()
  const strip = group.querySelector('.strip')
  const pictured = item.options.flatMap((option, at) => (option.exhibits ? [{ letter: String.fromCharCode(65 + at), count: option.exhibits.length }] : []))
  const slides = every('.exhibit', strip)
  const letters = every('.places button', group)
  const firstOf = (at) => pictured.slice(0, at).reduce((sum, { count }) => sum + count, 0)
  const isInView = (slide) => Math.round(boxOf(slide).left) === Math.round(boxOf(strip).left)
  if (innerWidth === 1440) {
    const columns = pictured.map(({ count }, at) => slides.slice(firstOf(at), firstOf(at) + count).map(boxOf))
    const isBeside = columns.every(([{ left, top }], at) => at === 0 || (left >= columns[at - 1][0].right && top === columns[at - 1][0].top))
    const isBelow = columns.every((column) => column.every(({ left, top }, at) => at === 0 || (left === column[0].left && top >= column[at - 1].bottom)))
    const isInside = strip.scrollWidth <= strip.clientWidth && boxOf(strip).right <= innerWidth
    check('the options stand beside each other, each with its pictures below each other', [isBeside, isBelow, isInside], [true, true, true])
    check('and no letters lead to them', letters.some((letter) => letter.checkVisibility()), false)
    return
  }
  check('each picture has the whole width of the screen', slides.map((slide) => boxOf(slide).width), slides.map(() => innerWidth))
  check('the strip opens at the chosen option', slides.findIndex(isInView), firstOf(pictured.findIndex(({ letter }) => letter === item.recommended)))
  const place = group.querySelector('.place')
  const seen = letters.map((letter) => {
    letter.click()
    strip.dispatchEvent(new Event('scroll'))
    return [slides.findIndex(isInView), every('[aria-current]', group).map((letter) => letter.textContent), place.textContent]
  })
  check('a letter leads to its option, and says that it is in view', seen, pictured.map(({ letter, count }, at) => [firstOf(at), [letter], count > 1 ? `1/${count}` : '']))
  check('looking chooses nothing', [group.querySelector(':checked').value, saved], [item.recommended, {}])
}

/** Each text and each control's name, which another part asks for again in a state that shows further words. */
function readWords(check, data) {
  const given = new Set()
  // A text with a link in it stands there in its lines.
  const give = (text) => [text, ...text.split('\n')].forEach((part) => given.add(tidy(part)))
  JSON.stringify(data, (_, value) => (typeof value === 'string' && give(value), value))
  const counts = Object.values(data.words).filter((word) => word.includes('{n}'))
  const isCount = (text) => counts.includes(text.replace(/\d+/, '{n}'))
  const isGiven = (text) => given.has(text) || /^(\d+|[A-Z]|\d+\/\d+)$/.test(text) || text.split(', ').every(isCount)

  const texts = []
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  while (walker.nextNode()) if (walker.currentNode.parentNode.tagName !== 'SCRIPT') texts.push(walker.currentNode.data)
  for (const name of ['alt', 'aria-label', 'title', 'placeholder']) texts.push(...every(`[${name}]`, document.body).map((element) => element.getAttribute(name)))
  check('every word came with the data', texts.map(tidy).filter((text) => text !== '' && !isGiven(text)), [])

  const nameOf = (control) => control.ariaLabel ?? [...(control.labels ?? []), ...(control.matches('button, a') ? [control] : [])].map(read).join('')
  const nameless = every('button, a, input, select, textarea').filter((control) => nameOf(control) === '')
  check('every control has a name', nameless.map((control) => control.outerHTML), [])
  check('every picture has its text', every('img').filter((img) => !img.alt).length, 0)
}
