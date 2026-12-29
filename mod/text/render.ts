// What `render` answers.
import type { Scheme } from '../core/browser.ts'

interface Size {
  readonly width: number
  readonly height: number
}

const notInTime = 'had not finished after 20 seconds and was ended'

const pixels = ({ width, height }: Size): string => `${String(width)} by ${String(height)} pixels`

export const renderTexts = {
  viewForm:
    '"view" takes the absolute path of a local file, or an address that begins with http:// or https:// and needs no sign-in',
  noSession:
    'This conversation has no work open, so there is no folder for a picture and none was taken. ' +
    'Type /orchestra:start to begin a work or go on with one.',
  tooHigh: (most: number): string => `"height" times "scale" is at most ${String(most)}, since the browser draws no higher picture`,
  ofPdf:
    'No picture was taken: `render` draws pages for a browser, and of a PDF the picture is often empty. Open its file with the ' +
    'tool Read, which shows its pages. Where that gives no range of a long one, since `pdftoppm` is missing, open it without ' +
    '"pages", or cut it into files of at most ten pages.',
  ofOffice:
    'No picture was taken: a browser does not open such a file. Have the program it belongs to make a PDF from it, and open ' +
    'that with the tool Read.',
  noFile: (path: string): string => `There is no file ${path}, so no picture was taken of the page.`,
  denied: (path: string): string =>
    `A permission rule of the person's keeps Claude from reading ${path}, so no picture was taken of the page.`,
  asks: (path: string): string =>
    `Claude Code asks the person before Claude reads ${path}, and \`render\` cannot ask, so no picture was taken. Have the ` +
    'person type the command, or copy the page into the project or your scratchpad, for which Claude Code asks them.',
  /** Where nobody could be asked, as while they are away, and where they closed the question. */
  asksToOpen: (address: string): string =>
    `Claude Code asks the person before Claude opens ${address}, and they gave no answer now, so no picture was taken. Make ` +
    'the call again once they are there, or have them type the command.',
  saidNo: (host: string): string =>
    `The person said no to opening pages of ${host}, which holds for this conversation, so no picture was taken.`,
  ownWords: (address: string, words: string): string =>
    `Asked whether Claude may open ${address}, the person answered in their own words, so no picture was taken: ` +
    `${JSON.stringify(words)}. Go by them before you make the call again.`,

  // The question to the person
  yes: 'Open it',
  no: 'Do not open it',
  mayOpen: (address: string, host: string) => ({
    above: 'Claude wants to open this address in a browser on this computer, to take a picture of the page:\n\n',
    entries: [address],
    below:
      '\n\nWhoever runs the site gets to see the whole address. If you say yes, Claude may open every page of ' +
      `${host} in this conversation. Open it?`,
  }),

  barred: (address: string): string =>
    `The person's permission rules keep Claude from opening ${address}, so no picture was taken of the page.`,
  noBrowser: (names: readonly string[]): string =>
    'No browser was found on this computer, so no picture was taken of the page. Looked for: ' +
    `${names.join(', ')}. Install one of them, and make the same call again.`,

  browser: (name: string, path: string): string => `The browser used was ${name}, at ${path}.`,
  // What `begin` says of it for new work
  willUse: (name: string, path: string): string =>
    `The browser with which \`render\` takes pictures of a page here is ${name}, at ${path}. Look for no other.`,
  noneHere: (names: readonly string[]): string =>
    `This computer has no browser with which \`render\` takes pictures of a page. Looked for: ${names.join(', ')}. ` +
    'Where the work makes or changes a page, tell them that nobody can see here how it looks.',
  /** `scheme` is the look that was asked for and that the browser gives. */
  taken: (path: string, size: Size, scheme?: Scheme): string =>
    `- ${path}: ${pixels(size)}${scheme === undefined ? '' : `, the page asked for its ${scheme} look`}`,
  offline:
    'The page was drawn without the network, as every file is. What it loads from an address, such as a font or a map, is ' +
    'missing from the picture. Where that matters, give the address at which the page runs.',
  noScheme: (browser: string, path: string, scheme: Scheme): string =>
    `${browser}, at ${path}, did not show a test page in its ${scheme} look when asked for that, so no picture was taken. It may ` +
    'be too old. Make the same call without "scheme": it shows the page in the look this computer is set to, or says why no ' +
    'picture can be taken.',
  /** Of the test page before the picture, which has no script that never ends and asks no server for anything. */
  lateScheme: (browser: string, path: string, scheme: Scheme): string =>
    `No picture was taken: ${browser}, at ${path}, opened a test page first, to see whether it gives the ${scheme} look. It ` +
    `${notInTime}. That happens while this computer is busy, and says nothing of your page. Make the same call again.`,
  late: (width: number, browser: string): string =>
    `- No picture at width ${String(width)}: ${browser} ${notInTime}. That happens ` +
    'with a page whose script never ends, or that keeps a request to its server open, and also while this computer is ' +
    'busy. Where nothing in the page explains it, make the same call again.',
  none: (width: number, browser: string, mayBeSnap: boolean): string =>
    `- No picture at width ${String(width)}: ${browser} ended and left none.` +
    (mayBeSnap
      ? ' A Chromium installed as a snap cannot write into this folder. Install Google Chrome, and make the same call again.'
      : ''),
  misshapen: (width: number, browser: string, size: Size): string =>
    `- No picture at width ${String(width)}: ${browser} gave one of ${pixels(size)}, which was deleted. It may be too ` +
    'old for this, since it takes version 142 or later. Update it, and make the same call again.',
  broke: (width: number, browser: string, reason: string): string =>
    `- No picture at width ${String(width)}: the run of ${browser} broke: ${reason}`,
  stayed: (profile: string, reason: string): string =>
    `The browser's temporary folder ${profile} could not be deleted whole: ${reason}. You can delete this folder; it ` +
    'holds nothing of yours.',
}

/** The names of the steps, as the answer gives them where one breaks. */
export const renderSteps = {
  findFolder: 'find the folder for the pictures',
  findView: 'look at the file to be rendered',
  findBrowser: 'look for a browser',
  tryScheme: 'see whether the browser gives the look that is asked for',
  render: 'render the page',
}
