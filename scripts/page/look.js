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

  const hasPicture = (item) => item.options.some((option) => option.exhibits?.some((exhibit) => exhibit.file))
  const threes = data.items.flatMap((item, at) => (item.options?.length === 3 ? [[hasPicture(item), groups[at].querySelector('.options')]] : []))
  check('there are three options with and without pictures', [...new Set(threes.map(([isPictures]) => isPictures))].length, 2)
  for (const [isPictures, row] of threes) lookAtRow(check, row, isPictures)
  readWords(check, data)
}

/** The texts of what is shown, a picture by its caption, and beside them what the pictures say in words. */
function tellExhibits(exhibits = []) {
  const texts = exhibits.flatMap((exhibit) => (exhibit.file ? [exhibit.caption] : [exhibit.where, exhibit.text]))
  return { texts, pictures: exhibits.filter((exhibit) => exhibit.file).map((exhibit) => exhibit.text) }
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
  // The texts of an answer in their order: letter, name, mark, line, exhibits and reason.
  const wanted = answers.map(({ value, name, line, exhibits }) => {
    const isRecommended = item.recommended === value
    const { texts, pictures } = tellExhibits(exhibits)
    return [pack([line && value, name, isRecommended && words.recommended, line, ...texts, isRecommended && item.reason]), pictures]
  })
  check(`${about}each answer shows all it has, the recommended one its mark and reason`, every('.answer', group).map((answer) => tell([answer])), wanted)
  const { texts, pictures } = tellExhibits(item.exhibits)
  const judged = every('.about, .approve > .exhibits', group)
  check(`${about}what it rests on is shown whole`, tell(judged), [pack([item.line, ...texts]), pictures])
  if (!item.line) return
  const [question, line, answer] = ['legend', '.about', '.answer'].map((selector) => group.querySelector(selector).getBoundingClientRect())
  check(`${about}its line stands between the question and the answers`, [line.top >= question.bottom, line.bottom <= answer.top], [true, true])
  const links = item.line.split('\n').filter((text) => /^https:\S+$/.test(text))
  check(`${about}an address on a line of its own is a link, and no other`, every('.about a', group).map((a) => [a.href, a.target]), links.map((text) => [text, '_blank']))
}

/** How three options stand, at the width of a phone and at that of a wide screen. */
function lookAtRow(check, row, isPictures) {
  const kind = isPictures ? 'with pictures' : 'in words alone'
  const boxOf = (element) => element.getBoundingClientRect()
  const isInView = (element) => boxOf(element).left >= 0 && boxOf(element).right <= innerWidth
  const options = [...row.children]
  const chosen = options.find((option) => option.querySelector(':checked'))
  if (chosen) check(`the chosen option ${kind} is in view`, isInView(chosen), true)
  row.scrollLeft = 0
  const [first, second, third] = options.map(boxOf)
  const scrolls = row.scrollWidth > row.clientWidth
  const letters = options.map((option) => tidy(option.querySelector('.letter').innerText))
  check(`the letters ${kind} bear their place where the row is swiped`, letters, scrolls ? ['A · 1/3', 'B · 2/3', 'C · 3/3'] : ['A', 'B', 'C'])
  if (innerWidth === 1440) {
    const isBeside = first.right <= second.left && second.right <= third.left && first.top === second.top && second.top === third.top
    check(`options ${kind} stand side by side inside the page`, [isBeside, first.left >= 0, third.right <= innerWidth, scrolls], [true, true, true, false])
  }
  if (innerWidth > 390) return
  const isBelow = first.bottom <= second.top && second.bottom <= third.top
  check(`options ${kind} ${isPictures ? 'are swiped' : 'stand below each other'}`, [scrolls, isBelow], [isPictures, !isPictures])
  if (!isPictures) {
    check('each option in words alone is as wide as the item', [first, second, third].map((box) => box.width), Array(3).fill(boxOf(row).width))
    return
  }
  const inView = [options[0], options[1].querySelector('input'), options[1]].map(isInView)
  check('one option stands whole in view, and of the next its edge with its radio button', inView, [true, true, false])
  row.scrollLeft = first.width * 0.8
  check('a swipe that ends between two options comes to rest on one', Math.round(boxOf(options[1]).left), Math.round(first.left))
  row.scrollLeft = 0
}

/** Each text and each control's name, which another part asks for again in a state that shows further words. */
function readWords(check, data) {
  const given = new Set()
  // A text with a link in it stands there in its lines.
  const give = (text) => [text, ...text.split('\n')].forEach((part) => given.add(tidy(part)))
  JSON.stringify(data, (_, value) => (typeof value === 'string' && give(value), value))
  const counts = Object.values(data.words).filter((word) => word.includes('{n}'))
  const isCount = (text) => counts.includes(text.replace(/\d+/, '{n}'))
  const isGiven = (text) => given.has(text) || /^(\d+|[A-Z]|· \d+\/\d+)$/.test(text) || text.split(', ').every(isCount)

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
