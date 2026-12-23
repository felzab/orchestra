/**
 * What is wrong with a line of a block. A line is named by the number of its item, or by its place below the first line of
 * the block, and never by its words, since those may hold a secret.
 */
export const blockTexts = {
  formless: (place: number): string => `Line ${String(place)} below the first one has none of the forms of an answer.`,
  notAsked: (items: string, round: number): string => `"${items}" names nothing that round ${String(round)} asked.`,
  notAnAnswer: (item: number, pick: string, answers: readonly string[]): string =>
    `Item ${String(item)} does not take "${pick}". It takes ${answers.join(', ')}.`,
  notRecommended: (item: number): string => `Item ${String(item)} has no recommended answer, so it needs one of its own.`,
  twice: (item: number): string => `Item ${String(item)} is answered twice.`,
}
