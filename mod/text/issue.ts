// What stands in a text for orchestra's own tracker and around it. The person reads all of it but what `issue` is asked
// for and the first part of its answer.

/** The repository, whose forms in `.github/ISSUE_TEMPLATE/` the links fill in. */
export const repository = 'felzab/orchestra'

export const issueTexts = {
  /** The seven sections in their order, each under the id its field has in the forms. */
  headings: {
    kind: 'Kind',
    versions: 'Versions',
    where: 'Where',
    what: 'What happened or what is asked',
    expected: 'Expected',
    signature: 'Signature',
    'filed-by': 'Filed by',
  },
  versions: (orchestra: string, claudeCode: string, system: string): string =>
    `orchestra ${orchestra}, Claude Code ${claudeCode}, ${system}`,
  noSignature: 'none',
  filedBy: 'a person, through orchestra',

  // Of a fault
  /** What stands in front of each value that says where a fault came up. */
  places: {
    event: 'event',
    operation: 'operation',
    step: 'step',
    tool: 'tool',
    agent: 'agent',
    permissionMode: 'permission mode',
  },
  noError: 'The handler ends without an error.',

  // Around the text
  title: (title: string): string => `Title: ${title}`,
  /** Behind the sentence on a fault. The command gives the report as its own answer. */
  offer: (signature: string): string =>
    `You can report it, so that it gets repaired. To read the finished report, with the link to send it by, type: /orchestra:do issue kind=fault signature=${signature}`,
  /** `isFilled` is false where the text is too long for a link. */
  opens: (kind: 'report' | 'question' | 'wish', isFilled: boolean): string =>
    (isFilled
      ? `This link opens the ${kind} below on GitHub, already filled in.`
      : `This link opens a new ${kind} on GitHub with its title alone, since the rest is too long for a link: paste each part below into the field of its name.`) +
    ' It is published only if you send it there, under your GitHub name.',
  /** The last line, by what the conversation is drawn on. */
  look: (isApp: boolean, kind: 'report' | 'question' | 'wish' = 'report'): string =>
    `Before you send it, look for an update of orchestra, which may ${kind === 'report' ? 'hold the repair' : 'already bring what you ask for'}: ${howToUpdate(isApp)}`,
  newer: (isApp: boolean, newest: string, installed: string): string =>
    `Before you send it: orchestra ${newest} is out, and you have ${installed}. The new one may hold the repair, so ${howToUpdate(isApp)}` +
    (isApp
      ? ''
      : " Orchestra can update itself from now on. For that, type `/plugin` once, open Marketplaces, choose orchestra's and turn on auto-update."),

  // The fields of `issue`
  kind:
    'report: orchestra does something wrong. question: something about orchestra they want to know. wish: something it should ' +
    'do. fault: a fault of its own that it told them of, by its signature. security: a way in which orchestra could give ' +
    'somebody data, a key or a computer that are not theirs; it is told in private, so give nothing beside it.',
  line: 'What it is about, on one line and without the kind. It becomes the title.',
  what: 'What happened, or what is asked or wished for, with the words of an error where there was one. It ' +
    'becomes public: no path in the home folder, and no name of a project, a work or a person.',
  expected: 'What they expected in its place, or what the answer is for.',
  where: 'The command, page or part of orchestra it is about, on one line.',
  signature: 'With the kind fault: the twelve hex digits that orchestra named.',
  missing: (kind: string, field: string): string => `"${field}" is missing, which the kind "${kind}" needs`,
  foreign: (kind: string, field: string): string => `"${field}" is no field of the kind "${kind}"`,

  // What it answers
  /** Above the text, which stands below it to the end. */
  handOn:
    'Nothing was sent, and the person does not see this answer. Give them all that stands below in your reply and in this order: ' +
    'the link with every character and the report word for word, since they read it before they send it, and the sentences around ' +
    'them in the language you speak with them. Behind it ask them in one sentence to ' +
    'open the link and send it on GitHub if it fits.',
  noFault: (signature: string): string =>
    `No fault ${signature} is recorded on this computer. What happened can still be told in words, with the kind report.`,
  security:
    'A problem of security is told in private and never in an issue, which everybody can read. This is the address for it, ' +
    `where it is written and sent: https://github.com/${repository}/security/advisories/new`,
}

function howToUpdate(isApp: boolean): string {
  const way = isApp ? 'say to Claude "Update orchestra"' : 'run `claude plugin update orchestra@orchestra`'
  return `${way}. It works from your next conversation on.`
}

/** The names of the steps, as the answer gives them where one breaks. */
export const issueSteps = {
  readFault: 'read the record of the fault',
  maskTexts: 'take secrets out of the text',
  findHome: 'find the home folder',
  readVersions: 'read the versions',
}

export const issueByHand = [
  'Read `skills/issue/SKILL.md` in the folder the plugin orchestra is installed in, and follow its part "Without the tool".',
]
