// What the person reads around a list that comes in several dialogs.
export const partTexts = {
  /** The answer that goes on to the next dialog. */
  next: 'Show the next part',
  /** Below each part but the last. */
  more: (part: number, count: number): string =>
    `\n\nThis is part ${String(part)} of ${String(count)}. You can answer once you have seen the last one. Show the next part?`,
  /** Below the last part, above the question itself. */
  last: (count: number): string => `\n\nThis is part ${String(count)} of ${String(count)}, the last one.`,
  /** Where one entry is cut in two, on both sides. */
  cut: '[...]',
}
