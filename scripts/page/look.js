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
  check('it has a doctype, the language of its own words, and a title', head, ['CSS1Compat', 'en', data.title])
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
  for (const [at, item] of data.items.entries()) {
    if (item.options?.some((option) => picturesOf(option).length > 0)) lookAtOptions(check, item, cards[at])
    else if (viewsOf(item, item.options).length > 1) lookAtViews(check, data, item, cards[at])
  }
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
  const answers = options ? [...options, { value: 'none', name: words.none, language: 'en' }] : ['fits', 'change'].map((value) => ({ value, name: words[value], language: 'en' }))
  const inputs = every('input', card).map((input) => [input.type, input.name, input.value])
  check(`${about}its answers are radio buttons of one set`, inputs, answers.map(({ value }) => ['radio', inputs[0][1], value]))

  // Two blocks that follow each other have no space between them in the text of the page, so none is compared.
  const pack = (texts) => tidy(texts.filter(Boolean).join(' ')).replaceAll(' ', '')
  const tell = (elements) => pack(elements.map(read))
  const reason = [`${words.recommended}: ${words[item.recommended] ?? item.recommended}`, item.reason]
  // The texts of an answer in their order: letter, name, what it means, line, drafted texts.
  const wanted = answers.map((answer) => pack([options?.includes(answer) && answer.value, answer.name, answer.meaning, answer.line, ...textsOf(answer)]))
  check(`${about}each answer shows all it has`, every('.answer', card).map((answer) => tell([answer])), wanted)
  check(`${about}why one is recommended stands there once`, every('.reason', card).map(read).map((text) => pack([text])), item.recommended ? [pack(reason)] : [])
  const ids = card.querySelector(`input[value="${item.recommended}"]`)?.getAttribute('aria-describedby').split(' ')
  check(`${about}and the recommended answer is described by it`, ids?.some((id) => read(document.getElementById(id)).endsWith(tidy(item.reason))), item.recommended ? true : undefined)

  const views = viewsOf(item, options)
  const pictures = views.flatMap(({ name, view }) => view.map(({ option, exhibit }) => ({ exhibit, told: [option?.value, option?.name, exhibit.caption !== name && exhibit.caption] })))
  check(`${about}each picture bears its option and a caption of its own`, every('.exhibit', card).map((figure) => tell([figure])), pictures.map(({ told }) => pack(told)))
  check(`${about}with its words for those who do not see it`, every('img', card).map((img) => img.alt), pictures.map(({ exhibit }) => exhibit.text))
  check(`${about}each text to judge is shown whole`, tell(every('.shown > .text', card)), pack(textsOf(item)))
  lookAtOrder(check, about, card)
  check(`${about}a short draft can be written anew, in its language, and no other`, wordingOf(card)?.lang ?? null, draftOf(item) === undefined ? null : (textOf(item).language ?? language))
  const drafts = [...(options ?? []), item].flatMap(({ exhibits = [] }) => exhibits.filter((exhibit) => !hasFile(exhibit)))
  const named = [every('.answer .name', card), every('.text', card).map((text) => text.querySelector('.box p'))]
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

/** The pictures by their views: those to approve by the view that each names, those of options by their place in each, named by the first caption. */
function viewsOf(item, options) {
  if (!options) {
    const names = [...new Set(picturesOf(item).map(({ view }) => view))]
    return names.map((name) => ({ name, view: picturesOf(item).filter(({ view }) => view === name).map((exhibit) => ({ exhibit })) }))
  }
  const count = Math.max(...options.map((option) => picturesOf(option).length))
  return Array.from({ length: count }, (_, at) => {
    const view = options.flatMap((option) => (picturesOf(option)[at] ? [{ option, exhibit: picturesOf(option)[at] }] : []))
    return { view, name: view.find(({ exhibit }) => exhibit.caption)?.exhibit.caption }
  })
}

/** The rectangles that the words of an element take. */
function wordsIn(element) {
  const range = document.createRange()
  range.selectNodeContents(element)
  return [...range.getClientRects()]
}

/** The parts of a card follow each other with a line between them, and its answers are one column with room for the tick. */
function lookAtOrder(check, about, card) {
  const [asked, first, reason, answers] = ['.question', '.stage, .shown', '.reason', '.answers'].map((part) => card.querySelector(part))
  const parts = [asked, innerWidth === 1440 && first?.matches('.shown') ? null : first, reason, answers].filter(Boolean)
  check(`${about}question, pictures, recommendation and answers stand below each other`, areBelow(parts.map(boxOf)), true)
  const lines = parts.slice(1).map((part) => [part.className, getComputedStyle(part).borderTopStyle])
  check(`${about}with a line above each, and none between a recommendation and its answers`, lines, parts.slice(1).map((part) => [part.className, reason && part === answers ? 'none' : 'solid']))
  const all = every('.answer', card)
  const boxes = all.map(boxOf)
  check(`${about}the answers are of one width, below each other`, [new Set(boxes.map(({ left, width }) => `${left} ${width}`)).size, areBelow(boxes)], [1, true])
  const covered = all.filter((answer) => {
    const tick = answer.querySelector('.tick')
    tick.style.display = 'block'
    const { left, right, top, bottom } = boxOf(tick)
    tick.style.display = ''
    return wordsIn(answer).some((word) => word.right > left && word.left < right && word.bottom > top && word.top < bottom)
  })
  check(`${about}the tick lies over no word`, covered.map(read), [])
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
  check(`${about}and each in its language`, isMarked, true)
  check(`${about}and below the one before`, areBelow(lines.flat().map(boxOf)), true)
}

/** One view of the options' pictures at a time: a row to swipe on a phone, and on a wide screen up to four in a row, or two that are wide. */
function lookAtOptions(check, item, card) {
  const options = item.options.map((option, at) => ({ ...option, value: String.fromCharCode(65 + at) }))
  const views = viewsOf(item, options)
  const buttons = every('.views button', card)
  check('buttons name the views where there is more than one', buttons.map((button) => button.textContent), views.length > 1 ? views.map(({ name }, at) => name ?? String(at + 1)) : [])
  const rows = every('.pictures', card)
  const see = () => [every('.views [aria-pressed=true]', card).map((button) => buttons.indexOf(button)), rows.filter((row) => row.checkVisibility()).map((row) => every('.exhibit .letter', row).map(read))]
  const seen = buttons.map((button) => {
    button.click()
    return see()
  })
  check('each shows its view of all options that have one', seen, buttons.map((_, at) => [[at], [views[at].view.map(({ option }) => option.value)]]))
  buttons[0]?.click()

  const pictures = every('.picture', rows[0]).map(boxOf)
  const [first, second] = pictures
  if (innerWidth === 1440) {
    const isWide = first.width > first.height
    const columns = Math.min(isWide ? 2 : 4, pictures.length)
    const lefts = pictures.slice(0, columns).map(({ left }) => left)
    const wanted = pictures.map((_, at) => [lefts[at % columns], pictures[at - (at % columns)].top])
    check('the pictures of a row begin at one line, and those of a column at one edge', [new Set(lefts).size, pictures.map(({ left, top }) => [left, top])], [columns, wanted])
    check('none leaves the card', pictures.every(({ right }) => right <= boxOf(card).right), true)
    return
  }
  const { left, right } = boxOf(rows[0])
  check('the next picture shows its edge beside the first', [first.left >= left, first.right < second.left, second.left < right - 20, second.right > right], [true, true, true, true])
}

/** The pictures to approve show one view at a time. What of them and of a long text is cut is seen by touch, where the browser draws. */
function lookAtViews(check, data, item, card) {
  const views = viewsOf(item)
  const buttons = every('.views button', card)
  check('buttons name the views of what is to be approved', buttons.map(({ textContent }) => textContent), views.map(({ name }) => name))
  const see = () => every('img', card).filter((img) => img.checkVisibility()).map((img) => img.alt)
  const seen = [see(), ...[1, 0].map((at) => (buttons[at].click(), see()))]
  check('and each shows its own pictures', seen, [0, 1, 0].map((at) => views[at].view.map(({ exhibit }) => exhibit.text)))
  const more = card.querySelector('.more')
  for (const _ of ['all', 'less']) {
    more.click()
    readWords(check, data)
  }
  // It brought the text into view.
  scrollTo(0, 0)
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
  const isGiven = (text) => given.has(text) || /^(\d+|[A-Z])$/.test(text)
  // A word with its number or letter, a name behind its number or letter, or what is recommended behind the word that says so.
  const parts = (text) => [text.replace(/^(\d+|[A-Z]) /, '{n} ')].concat(/^(?:\d+ ·|[A-Z]) (.+)$/.exec(text)?.[1] ?? [])
  const isMade = (text) => parts(text).some(isGiven) || text.split(': ').every(isGiven)

  const texts = []
  const strange = []
  // Each of the page's own words is planted between two signs. A field speaks as what is written into it.
  const hear = (element, text) => {
    texts.push(text)
    if (/[a-z]{2}/i.test(text) && !element.matches('textarea') && /~\w+~/.test(text) !== (spokenIn(element) === 'en')) strange.push(text)
  }
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  while (walker.nextNode()) if (walker.currentNode.parentNode.tagName !== 'SCRIPT') hear(walker.currentNode.parentElement, walker.currentNode.data)
  for (const name of ['alt', 'aria-label', 'title', 'placeholder']) for (const element of every(`[${name}]`, document.body)) hear(element, element.getAttribute(name))
  check("the page's own words are marked as English, and no other text is", strange, [])
  check('every word came with the data', texts.map(tidy).filter((text) => text !== '' && !isGiven(text) && !isMade(text)), [])
  for (const [, key] of texts.join(' ').matchAll(/~(\w+)~/g)) seenWords.add(key)

  const nameOf = (control) => control.ariaLabel ?? [...(control.labels ?? []), ...(control.matches('button, a') ? [control] : [])].map((element) => tidy(element.textContent)).join('')
  const nameless = every('button, a, input, select, textarea').filter((control) => nameOf(control) === '')
  check('every control has a name', nameless.map((control) => control.outerHTML), [])
}
