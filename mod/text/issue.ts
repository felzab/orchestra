// What stands in a text for orchestra's own tracker and around it. The person reads all of it but the fields' descriptions and
// `handOn`.

/** The repository, whose forms in `.github/ISSUE_TEMPLATE/` the links fill in. */
export const repository = 'felzab/orchestra'

export const issueTexts = {
  title: 'Title',
  /** The labels of the forms' fields. */
  fields: {
    versions: 'Versions',
    where: 'Where',
    what: 'What happened or what is asked',
    expected: 'Expected',
    signature: 'Signature',
  },
  versions: (orchestra: string, claudeCode: string, system: string): string =>
    `orchestra ${orchestra}, Claude Code ${claudeCode}, ${system}`,

  /** `isFilled` is false where the text is too long for a link. */
  opens: (kind: string, isFilled: boolean): string =>
    (isFilled
      ? `This link opens the ${kind} below on GitHub, already filled in.`
      : `This link opens a new ${kind} on GitHub with its title alone, since the rest is too long for a link: paste each part below into the field of its name.`) +
    ' It is published only if you send it there, under your GitHub name.',

  handOn:
    'Nothing was sent, and the person does not see this answer. Give them all that stands below in your reply and in this order: ' +
    'the link with every character and the text in the block word for word, since they read it before they send it, and the ' +
    'sentences around them in the language you speak with them.',
}

/** What each field of the tool takes. */
export const issueFieldTexts = {
  kind:
    'report: orchestra does something wrong, a fault it told them of among it. question: something about orchestra they want to ' +
    'know. wish: something it should do. A problem of security goes by none of them: the page of /orchestra:issue names the address.',
  title: 'What it is about, on one line and without the kind.',
  where: 'The command, page or part of orchestra it is about, on one line.',
  what:
    'What happened, or what is asked or wished for, with the words of an error where there was one. It becomes public: no name ' +
    'of a project, a work or a person.',
  expected: 'What should happen in its place, or what the answer is for.',
  signature: 'Of a fault that orchestra told them of: its twelve hex digits.',
}
