// What is said where the fields of `show` do not fit together, and the fixed words of a page. Each sentence on a field is a
// clause without a full stop, as those of mod/text/fields.ts are.

/** The words that stand on every page, in English as all that the program itself says to the person. */
export const fixedWords = {
  send: 'Send',
  copy: 'Copy answers',
  rest: 'Where you tap nothing, the recommendation counts.',
  background: 'Background',
  problem: 'The problem',
  example: 'Example',
  recommended: 'Recommended',
  fits: 'Fits',
  change: 'Change',
  none: 'None of these',
  note: 'Add a note',
  askChange: 'What should change?',
  askOther: 'What instead?',
  fullSize: 'Full size',
  close: 'Close',
  sending: 'Sending',
  sent: 'Sent',
  copied: 'Not sent yet. Your answers are copied: paste them into the conversation.',
  copyByHand: 'Not sent yet. Copy the text below and paste it into the conversation.',
  tooLong: 'Too long to send, so it was copied. Paste it into the conversation.',
  open: 'Open',
  openCount: '{n} open',
  given: 'Answered',
  answered: '{n} answered',
  needsYou: 'This one has no recommendation, so it needs your answer.',
  choose: 'Choose {n}',
  chosen: '{n} chosen',
  overview: 'Overview',
}

export const pageInputTexts = {
  pageAndLink: 'give "page" and "link" together and nothing beside them, or neither and the content of a page',
  titleAndItems: 'a page needs "title" and "items"; the link of a published one needs "page" and "link"',
  notFor: (field: string, kind: string): string => `"${field}" is no field of an item of the kind ${kind}`,
  notForExhibit: (field: string): string =>
    `"${field}" does not fit there: "caption" and "scale" belong to a picture, which has a "file", and "where", "meaning" and "language" to a text without one`,
  meaning: (field: string, lines: number, wanted: number): string =>
    `"${field}" needs as many lines as its "text", ${String(wanted)} and not ${String(lines)}`,
  language: (place: string): string =>
    `"${place}" needs "language" beside "meaning": the tag of the language that is to be judged there`,
  options: (field: string): string => `"${field}" takes from 2 to 26 options`,
  nothingShown: (item: string): string => `"${item}" needs "line", "exhibits" or both, since it shows nothing to judge`,
  recommended: (field: string, answers: readonly string[]): string => `"${field}" takes ${answers.join(', ')}`,
  pair: (item: string): string => `"${item}" needs "recommended" and "reason" together, or neither`,
  alike: (one: string, other: string): string => `${one} and ${other} show the same pictures`,
}
