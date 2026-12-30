// The page's database, and what the person sees of it at one device and at another. scripts/page-test.ts runs `drafts` first,
// `reloaded` in the same browser and `elsewhere` in another, each with what the one before left in the database. On the round
// behind it runs `goesOn` and `isOver`, and behind `copies` on that of a local file `goesOnHere`.

/** `window.claude.use` waits in `asked` for what a part answers. */
async function give(name, value) {
  for (const { answer } of asked.filter((one) => one.name === name)) answer(value)
  await moment()
}

/**
 * The database as claude.ai gives it to a page: a listener first gets the browser's own copy, then what the server holds,
 * and then each change, its own writes at once and before they are confirmed. A part changes `set`, calls `answer`,
 * and names in `late` a collection that has none yet.
 */
function makeDatabase() {
  const listeners = []
  const database = { copy: {}, writes: [], set: async () => {}, isAnswered: false, late: '' }
  const docsIn = (collection, all) =>
    [...all]
      .filter(([path]) => path.startsWith(`${collection}/`))
      .map(([path, data]) => ({ id: path.slice(collection.length + 1), data: () => structuredClone(data) }))
  const tell = (all = documents) => {
    for (const { collection, next } of listeners) if (collection !== database.late) next({ docs: docsIn(collection, all), metadata: { fromCache: false } })
  }
  const doc = (path) => ({
    set: async (data) => {
      if (JSON.stringify(data) !== JSON.stringify(data, (_, value) => value ?? null)) throw new Error('invalid_argument')
      database.writes.push(path)
      tell(new Map(documents).set(path, data))
      try {
        await database.set(path)
        documents.set(path, structuredClone(data))
      } finally {
        tell()
      }
    },
  })
  const collection = (name) => ({
    onSnapshot: (next, end) => {
      listeners.push({ collection: name, next, end })
      next({ docs: docsIn(name, Object.entries(database.copy)), metadata: { fromCache: true } })
      if (database.isAnswered) tell()
    },
  })
  database.answer = () => {
    database.isAnswered = true
    tell()
  }
  database.end = () => listeners.splice(0).forEach(({ end }) => end({ code: 'revoked' }))
  /** What another device writes. */
  database.change = (path, data) => {
    documents.set(path, { note: '', text: null, pick: null, isClosed: false, ...data })
    if (database.isAnswered) tell()
  }
  return Object.assign(database, { api: { doc, collection } })
}

const comeBack = async () => {
  for (const state of ['hidden', 'visible']) {
    Object.defineProperty(document, 'visibilityState', { value: state, configurable: true })
    document.dispatchEvent(new Event('visibilitychange'))
  }
  await moment()
}

/** Longer than the page gathers changes before it writes them. */
const pauseOver = () => new Promise((resolve) => setTimeout(resolve, 1200))
const marksOf = (number) => seeMarks()[number - 1].slice(0, 2)

async function drafts(check, data) {
  const word = wordsOf(data)
  const [one, two, three, four, five] = data.items.filter(({ options }) => options).map(({ number }) => number)
  const path = (number) => `draft-${data.round}/${number}`
  documents.clear()
  const database = makeDatabase()
  const { writes } = database
  const added = async (act) => {
    const before = writes.length
    await act()
    await pauseOver()
    return [...new Set(writes.slice(before))]
  }

  database.copy = { [path(one)]: { pick: 'C', note: 'Old', text: null, isClosed: false, changedAt: 1 } }
  pickAnswer(one, 'A')
  writeNote(two, 'From here')
  // Written at another device before, which this page does not know yet.
  database.change(path(two), { pick: 'B', note: 'From the phone', changedAt: Date.now() - 60_000 })
  database.change(path(three), { pick: 'none', note: 'Neither', changedAt: Date.now() - 50_000 })
  check('before the database is there, answers wait and nothing is written', await added(() => give('comments', null)), [])
  check('nor while it gives the copy of the browser alone, which shows nothing either', [await added(() => give('db', database.api)), marksOf(one)], [[], ['A', null]])
  check('once it answers, what changed here is written and nothing else', await added(database.answer), [path(one), path(two)])
  check('an answer of another device shows', marksOf(three), ['none', 'Neither'])
  check('where both wrote a note, both stay, and are kept', [marksOf(two), documents.get(path(two)).note], [['B', 'From here\nFrom the phone'], 'From here\nFrom the phone'])

  check('a later change there takes the place of the one here, and is not written back', [await added(() => database.change(path(one), { pick: 'B', note: 'Better', changedAt: Date.now() })), marksOf(one)], [[], ['B', 'Better']])
  writeNote(one, 'Better so')
  await pauseOver()
  check('and what is written here after it stands alone', documents.get(path(one)).note, 'Better so')

  // Its clock runs ten minutes ahead.
  database.change(path(four), { pick: 'A', changedAt: Date.now() + 600_000 })
  pickAnswer(four, 'C')
  await pauseOver()
  database.answer()
  check('an answer changed here counts also where the clock of the other device is ahead', [marksOf(four), documents.get(path(four)).pick], [['C', null], 'C'])

  let confirm
  database.set = () => new Promise((resolve) => (confirm = resolve))
  writeNote(five, 'abc')
  await pauseOver()
  database.set = async () => {}
  writeNote(five, 'abd')
  confirm()
  await pauseOver()
  check('what is typed while an earlier word is being kept stays alone', [marksOf(five), documents.get(path(five)).note], [[null, 'abd'], 'abd'])

  database.set = async () => Promise.reject(new Error('unavailable'))
  writeNote(five, 'Kept')
  await pauseOver()
  database.set = async () => {}
  check('what could not be kept is kept with the next change', [await added(() => writeNote(four, 'Taken back')), documents.get(path(five)).note], [[path(four), path(five)].sort((a, b) => a.split('/')[1] - b.split('/')[1]), 'Kept'])
  await tap(cards[four - 1].querySelector('.add'))
  await comeBack()
  check('leaving the page keeps the last change at once', documents.get(path(four)).isClosed, true)

  await give('comments', { canSendToClaude: async () => 'available' })
  check('with both the page can send', tidy(foot().button.textContent), word('send'))
  database.end()
  check('and no more once the database ends', tidy(foot().button.textContent), word('copy'))
  await comeBack()
  await give('db', database.api)
  check('back in view it asks for the database again', tidy(foot().button.textContent), word('send'))
  documents.set('seen/marks', { marks: seeMarks() })
}

async function reloaded(check, data) {
  const { marks } = documents.get('seen/marks')
  check('after a reload all answers are there at once', seeMarks(), marks)
  const [one, , , four] = data.items.filter(({ options }) => options).map(({ number }) => number)
  const path = `draft-${data.round}/${one}`
  const { changedAt, ...old } = documents.get(path)
  const database = makeDatabase()
  database.change(path, { ...old, note: 'Later, from the phone', changedAt: changedAt + 1000 })
  marks[one - 1][1] = 'Later, from the phone'
  documents.set('seen/marks', { marks })
  await give('db', database.api)
  database.answer()
  await pauseOver()
  check('of the database only what is later shows, in its own words, and it gets nothing it has', [seeMarks(), database.writes], [marks, []])
  await tap(cards[four - 1].querySelector('.add'))
  check('a note that was taken back comes back with its words', marksOf(four), ['C', 'Taken back'])
}

async function elsewhere(check) {
  const { marks } = documents.get('seen/marks')
  check('at another device nothing shows at first', seeMarks().some(([pick]) => pick !== null), false)
  const database = makeDatabase()
  await give('db', database.api)
  database.answer()
  await pauseOver()
  // The note that was taken back was brought back in the opening before, and not kept.
  check('then all answers of the first are there, and nothing is written', [seeMarks(), database.writes], [marks, []])
}

/** What was marked and not sent goes on into the next round of a page, whose questions are the same. */
async function goesOn(check, data) {
  const { marks } = documents.get('seen/marks')
  const [one, , , four] = data.items.filter(({ options }) => options).map(({ number }) => number)
  const database = makeDatabase()
  // Marked before the database has answered, where a note stands from the round before.
  pickAnswer(one, 'C')
  await give('comments', { canSendToClaude: async () => 'available' })
  await give('db', database.api)
  database.late = `draft-${data.round - 1}`
  database.answer()
  await moment()
  check('before the database has given the round before, nothing of it shows, and nothing can be sent', [seeMarks().filter(([pick]) => pick !== null), tidy(foot().button.textContent)], [[['C', null, null]], wordsOf(data)('copy')])
  database.late = ''
  database.answer()
  await pauseOver()
  marks[one - 1][0] = 'C'
  // This browser alone holds that it was brought back.
  marks[four - 1][1] = 'Taken back'
  check('then all of it stands on this one too, beside what was marked here since', seeMarks(), marks)
  const kept = [...documents.keys()].filter((path) => path.startsWith(`draft-${data.round}/`)).length
  check('and is kept for it', kept, [...documents.keys()].filter((path) => path.startsWith(`draft-${data.round - 1}/`)).length)
}

/** What was sent is answered, so a later round that asks it again begins anew. */
async function isOver(check, data) {
  for (const path of documents.keys()) if (path.startsWith(`draft-${data.round}/`)) documents.delete(path)
  documents.set(`sent/${data.round - 1}`, { block: '', at: 1 })
  const database = makeDatabase()
  await give('db', database.api)
  database.answer()
  await pauseOver()
  check('of a round that was sent nothing shows on the next', [seeMarks().some(([pick]) => pick !== null), database.writes], [false, []])
}

/** A local file has the browser's storage alone. Opened a second time, it holds what was changed on it since. */
async function goesOnHere(check, data) {
  check('what was marked in a local file stands in its next round, and what is changed there stays so', seeMarks(), documents.get('seen/marks').marks)
  radioOf(1, 'A').click()
  writeNote(2, 'Another note')
  const marks = seeMarks()
  await comeBack()
  check('also behind a look at another window', seeMarks(), marks)
  // The file of the round before still opens too.
  const changeBefore = (number, pick, note) => {
    const key = `orchestra ${data.page} ${data.round - 1}`
    const kept = JSON.parse(localStorage.getItem(key))
    kept[number] = { ...kept[number], pick, note, changedAt: kept[number].changedAt + 1 }
    localStorage.setItem(key, JSON.stringify(kept))
    marks[number - 1] = [pick, note, null]
  }
  changeBefore(6, 'B', 'Rather this one')
  await comeBack()
  check('what is changed on the round before takes the place of what was only taken over from it', seeMarks(), marks)
  // This one shows only as the page is opened again.
  questions[8].takenAt = Infinity
  changeBefore(9, 'fits', 'As it is')
  documents.set('seen/marks', { marks })
}
