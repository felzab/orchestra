// What `render` answers.

interface Size {
  readonly width: number
  readonly height: number
}

const pixels = ({ width, height }: Size): string => `${String(width)} by ${String(height)} pixels`

export const renderTexts = {
  viewForm:
    '"view" takes the absolute path of a local file, or an address that begins with http:// or https:// and needs no sign-in',
  notForAgent: 'Only the coordinator, a writer or a runner can have a page rendered.',
  noSession:
    'No session of a work is open in this conversation, so there is no folder for a picture and none was taken. ' +
    '/orchestra:start begins a work or goes on with one.',
  noFile: (path: string): string => `There is no file ${path}, so nothing was rendered.`,
  denied: (path: string): string =>
    `A permission rule of the person's keeps Claude from reading ${path}, so it was not rendered.`,
  noBrowser: (names: readonly string[]): string =>
    `No browser was found on this computer, so the page was not rendered. Looked for: ${names.join(', ')}.`,

  renderedWith: (browser: string): string => `Rendered with ${browser}:`,
  taken: (path: string, size: Size): string => `- ${path}: ${pixels(size)}`,
  late: (width: number, browser: string): string =>
    `- Width ${String(width)} was not rendered: ${browser} had not finished after 20 seconds and was ended.`,
  none: (width: number, browser: string): string =>
    `- Width ${String(width)} was not rendered: ${browser} ended and left no picture.`,
  misshapen: (width: number, browser: string, size: Size): string =>
    `- Width ${String(width)} was not rendered: ${browser} gave a picture of ${pixels(size)}, which was deleted. ` +
    'A version before 142 does that.',
  stayed: (path: string, reason: string): string =>
    `${path} is left of the browser's own folder and could not be deleted: ${reason}. Delete that folder.`,
}

/** The names of the steps, as the answer gives them where one breaks. */
export const renderSteps = {
  findFolder: 'find the folder for the pictures',
  findView: 'look at the file to be rendered',
  findBrowser: 'look for a browser',
  render: 'render the page',
}
