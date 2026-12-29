// What a person sees on the page before touching it. scripts/page-test.ts runs this in a copy of the page, at each width.
// `check(name, seen, wanted)` notes whether the two are equal, and `data` is what the page was filled with.

const every = (selector, within = document) => [...within.querySelectorAll(selector)]
const tidy = (text) => text.replace(/\s+/g, ' ').trim()
const boxOf = (element) => element.getBoundingClientRect()
const moment = () => new Promise((resolve) => setTimeout(resolve, 50))
const cards = every('.item')

/** The text as a screen reader gets it, without what stands there for the eye alone, the buttons and the fields. */
function read(element) {
  const copy = element.cloneNode(true)
  for (const other of every('[aria-hidden=true], button, textarea', copy)) other.remove()
  return tidy(copy.textContent)
}

function look(check, data) {
  check('the page fetches nothing', performance.getEntriesByType('resource').map((entry) => entry.name), [])
  check('its pictures are drawn', every('img').filter((img) => !img.complete || img.naturalWidth === 0).length, 0)
  const head = [document.compatMode, document.documentElement.lang, document.title]
  check('it has a doctype, a language, and a title', head, ['CSS1Compat', data.language, data.title])
  check('it does not scroll sideways', document.documentElement.scrollWidth, innerWidth)

  const outline = [['H1', data.title]]
  data.items.forEach(({ heading, question }, at) => {
    if (heading && heading !== data.items[at - 1]?.heading) outline.push(['H2', heading])
    outline.push([heading ? 'H3' : 'H2', question])
  })
  const headings = every('h1, h2, h3, h4, h5, h6').filter((element) => element.checkVisibility())
  check('all questions stand there at once, in order and at their level', headings.map((element) => [element.tagName, read(element)]), outline)

  data.items.forEach((item, at) => lookAtItem(check, data, item, cards[at]))
  check('no two items share a set of answers', new Set(every('input').map((input) => input.name)).size, data.items.length)
  check('nothing is chosen, and each question is open', cards.map((card) => [every(':checked', card).length, stateOf(card)]), data.items.map(() => [0, 'open']))
  for (const [at, item] of data.items.entries()) if (item.options?.some((option) => picturesOf(option).length > 0)) lookAtOptions(check, item, cards[at])
  if (innerWidth === 1440) lookAtSide(check, data)
  readWords(check, data)
}

/** What the sign in a question's strip says of it. */
const stateOf = (card) => (card.querySelector('.head .ring') ? 'open' : card.querySelector('.head .tick') ? 'answered' : '')

const hasFile = (exhibit) => exhibit.file !== undefined
const picturesOf = ({ exhibits = [] }) => exhibits.filter(hasFile)
const inLines = (text) => text.split(/\r?\n/)

/** The drafted texts of an item or an option as they read: with a meaning, each line and then its own. */
function textsOf({ exhibits = [] }) {
  const tell = ({ text, where, meaning }) => [where, ...(meaning === undefined ? [text] : inLines(text).flatMap((line, at) => [line, inLines(meaning)[at]]))]
  return exhibits.filter((exhibit) => !hasFile(exhibit)).flatMap(tell)
}

/** The language in which a screen reader speaks an element. */
const spokenIn = (element) => element.closest('[lang]').lang

function lookAtItem(check, { words, language }, item, card) {
  const about = `item ${item.number}: `
  const group = card.querySelector('[role=group]')
  const isInParts = item.problem !== undefined || item.example !== undefined
  const [name, line] = ['aria-labelledby', 'aria-describedby'].map((given) => document.getElementById(group.getAttribute(given)))
  check(`${about}the group of its answers is named by the question and described by a short line`, [read(name), line && inLines(item.line).map(tidy).join('') === every('p, a', line).map(read).join('')], [item.question, item.line && !isInParts ? true : null])
  // Some engines have lost this space where another shows it, so it is measured here for the next change that takes it.
  const [strip, question] = ['.strip', '.question'].map((selector) => boxOf(card.querySelector(selector)))
  check(`${about}the question stands clear of its strip`, question.top - strip.bottom >= 16, true)

  const options = item.options?.map((option, at) => ({ ...option, value: String.fromCharCode(65 + at) }))
  const answers = options ? [...options, { value: 'none', name: words.none }] : ['fits', 'change'].map((value) => ({ value, name: words[value] }))
  const inputs = every('input', card).map((input) => [input.type, input.name, input.value])
  check(`${about}its answers are radio buttons of one set`, inputs, answers.map(({ value }) => ['radio', inputs[0][1], value]))

  // Two blocks that follow each other have no space between them in the text of the page, so none is compared.
  const pack = (texts) => tidy(texts.filter(Boolean).join(' ')).replaceAll(' ', '')
  const tell = (elements) => pack(elements.map(read))
  const isBoxed = options !== undefined && options.every((option) => picturesOf(option).length === 0)
  const reason = isBoxed ? [words.recommended, item.reason] : [`${words.recommended}: ${words[item.recommended] ?? item.recommended}`, item.reason]
  // The texts of an answer in their order: letter, name, what it means, line, drafted texts, and in a list why it is recommended.
  const wanted = answers.map((answer) => pack([options?.includes(answer) && answer.value, answer.name, answer.meaning, answer.line, ...textsOf(answer), ...(isBoxed && item.recommended === answer.value ? reason : [])]))
  check(`${about}each answer shows all it has`, every('.answer', card).map((answer) => tell([answer])), wanted)
  check(`${about}why one is recommended stands there once`, every('.reason', card).map(read).map((text) => pack([text])), item.recommended ? [pack(reason)] : [])
  const ids = card.querySelector(`input[value="${item.recommended}"]`)?.getAttribute('aria-describedby').split(' ')
  check(`${about}and the recommended answer is described by it`, ids?.some((id) => read(document.getElementById(id)).endsWith(tidy(item.reason))), item.recommended ? true : undefined)

  const pictures = [...(options ?? []), item].flatMap(picturesOf)
  const judged = every('.shown, .board .pictures', card)
  check(`${about}what is judged is shown whole`, tell(judged), pack([...pictures.map(({ caption }) => caption), ...textsOf(item)]))
  check(`${about}with its pictures`, every('img', card).map((img) => img.alt), pictures.map(({ text }) => text))
  const drafts = [...(options ?? []), item].flatMap(({ exhibits = [] }) => exhibits.filter((exhibit) => !hasFile(exhibit)))
  const named = [every('.name', card), every('.text', card).map((text) => text.querySelector('.box p'))]
  const tags = [answers, drafts].map((list) => list.map((one) => one.language ?? language))
  check(`${about}each name and each drafted text is marked with its language`, named.map((list) => list.map(spokenIn)), tags)
  lookAtLines(check, about, item, card, language)
  const described = [['background', item.line], ['problem', item.problem], ['example', item.example]].filter(([, text]) => text)
  if (described.length === 0) return
  const lines = every('.about :is(p, a)', card)
  check(`${about}its description stands in its parts, each with its label`, lines.map(read), described.flatMap(([word, text]) => [...(isInParts ? [words[word]] : []), ...inLines(text)]).map(tidy))
  check(`${about}all of it unfolded and below each other`, areBelow(lines.map(boxOf)), true)
  const links = described.flatMap(([, text]) => inLines(text)).filter((text) => /^https:\S+$/.test(text))
  check(`${about}an address on a line of its own is a link, and no other`, every('.about a', card).map((a) => [a.href, a.target]), links.map((text) => [text, '_blank']))
}

const areBelow = (boxes) => boxes.every(({ top, height }, at) => height > 0 && (at === 0 || top >= boxes[at - 1].bottom))

/** A text with a meaning: each line right above what it means, a heading over those that follow, and no empty line. */
function lookAtLines(check, about, item, card, language) {
  const [text] = item.exhibits?.filter((exhibit) => exhibit.meaning) ?? []
  if (!text) return
  const meanings = inLines(text.meaning)
  const wanted = inLines(text.text).flatMap((line, at) => (line === '' ? [] : [[line, meanings[at]].filter(Boolean)]))
  const rows = every('.text .group, .text .box > *', card)
  const lines = rows.map((row) => (row.matches('.group') ? [row] : [...row.children]))
  check(`${about}each line stands with what it means`, lines.map((line) => line.map(read)), wanted)
  const isMarked = lines.flat().every((line) => spokenIn(line) === (line.matches('.meaning') ? language : text.language))
  check(`${about}and each in its language`, [isMarked, wordingOf(card).lang], [true, text.language])
  check(`${about}and below the one before`, areBelow(lines.flat().map(boxOf)), true)
}

/** The options with pictures: one at a time with letters above on a phone, beside each other on a wide screen. */
function lookAtOptions(check, item, card) {
  const letters = item.options.map((_, at) => String.fromCharCode(65 + at))
  const pictures = card.querySelector('.pictures')
  const groups = every('.option', pictures)
  const answers = letters.map((letter) => card.querySelector(`input[value=${letter}]`).closest('.answer'))
  if (innerWidth === 1440) {
    lookAtColumns(check, card, groups, answers)
    return
  }
  const slides = every('.exhibit', pictures)
  check('each picture has the whole width of its card', slides.map((slide) => boxOf(slide).width), slides.map(() => pictures.clientWidth))
  const see = () => {
    const inView = slides.filter((slide) => Math.round(boxOf(slide).left) === Math.round(boxOf(pictures).left))
    const told = answers.filter((answer) => answer.checkVisibility({ visibilityProperty: true }))
    return [inView.map((slide) => groups.findIndex((group) => group.contains(slide))), every('.tabs [aria-current]', card).map((tab) => tab.value), told.map((answer) => letters[answers.indexOf(answer)])]
  }
  check('the pictures open at the recommended option', see(), [[letters.indexOf(item.recommended)], [item.recommended], [item.recommended]])
  const seen = every('.tabs button', card).map((tab) => {
    tab.click()
    return see()
  })
  check('each letter leads to its option, and that one alone is told', seen, letters.map((letter, at) => [[at], [letter], [letter]]))
  const buttons = answers.map((answer) => boxOf(answer.querySelector('.act')).top)
  check('the button that chooses stands in one place for all', new Set(buttons).size, 1)
}

/** Four options on a wide screen, as two pairs: each is a column of its answer with its pictures right below. */
function lookAtColumns(check, card, groups, answers) {
  const boxes = answers.map(boxOf)
  const [a, b, c, d] = boxes
  check('two options stand beside each other, and the next two below them', [a.top === b.top && b.left > a.right, c.top === d.top && c.left === a.left && d.left === b.left], [true, true])
  const isBelow = groups.every((group, at) => {
    const rows = [boxes[at], ...every('.picture', group).map(boxOf)]
    return rows.every((row, index) => index === 0 || (row.left === rows[0].left && row.right <= innerWidth && row.top > rows[index - 1].bottom))
  })
  check('each answer stands above its pictures', [isBelow, Math.max(...groups.slice(0, 2).map((group) => boxOf(group).bottom)) < c.top], [true, true])
  check('and no letters lead to them', card.querySelector('.tabs').checkVisibility(), false)
}

/** The column at the left of a wide screen, which holds what a phone has above, below and in its overview. */
function lookAtSide(check, data) {
  const [title, list, foot] = ['h1', '.rows', '.give'].map((selector) => boxOf(document.querySelector(selector)))
  const isInOrder = title.top >= 0 && title.bottom <= list.top && list.bottom <= foot.top && foot.bottom <= innerHeight
  const left = Math.min(...cards.map((card) => boxOf(card).left))
  check('title, list and button stand below each other at the left of all questions', [isInOrder, [title, list, foot].every(({ right }) => right <= left)], [true, true])
  check('the list names each question', every('.rows .short').map((name) => name.checkVisibility() && name.textContent), data.items.map((item) => item.short ?? item.question))
  const beside = every('.shown').map((shown) => [shown, shown.closest('.item').querySelector('.ask')].map(boxOf))
  check('what is judged stands beside its question', beside.filter(([shown, ask]) => shown.left < ask.right || shown.top !== ask.top).length, 0)
}

/** Each text and each control's name, which another part asks for again in a state that shows further words. */
function readWords(check, data) {
  const given = new Set()
  // A text with a link in it stands there in its lines.
  const give = (text) => [text, ...text.split('\n')].forEach((part) => given.add(tidy(part)))
  JSON.stringify(data, (_, value) => (typeof value === 'string' && give(value), value))
  const isGiven = (text) => given.has(text) || /^(\d+|[A-Z]|\d+\/\d+)$/.test(text)
  // A word with its number or letter, a name behind its number or letter, or what is recommended behind the word that says so.
  const parts = (text) => [text.replace(/^(\d+|[A-Z]) /, '{n} ')].concat(/^(?:\d+ ·|[A-Z]) (.+)$/.exec(text)?.[1] ?? [])
  const isMade = (text) => parts(text).some(isGiven) || text.split(': ').every(isGiven)

  const texts = []
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  while (walker.nextNode()) if (walker.currentNode.parentNode.tagName !== 'SCRIPT') texts.push(walker.currentNode.data)
  for (const name of ['alt', 'aria-label', 'title', 'placeholder']) texts.push(...every(`[${name}]`, document.body).map((element) => element.getAttribute(name)))
  check('every word came with the data', texts.map(tidy).filter((text) => text !== '' && !isGiven(text) && !isMade(text)), [])
  for (const [, key] of texts.join(' ').matchAll(/~(\w+)~/g)) seenWords.add(key)

  const nameOf = (control) => control.ariaLabel ?? [...(control.labels ?? []), ...(control.matches('button, a') ? [control] : [])].map((element) => tidy(element.textContent)).join('')
  const nameless = every('button, a, input, select, textarea').filter((control) => nameOf(control) === '')
  check('every control has a name', nameless.map((control) => control.outerHTML), [])
}
