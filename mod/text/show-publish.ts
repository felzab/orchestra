// The question whether a page may go onto the person's Claude account, and what the coordinator is told of a page that did
// or that stayed a file. It reads this at every page, so each sentence is as short as it can be.
import { asOneLine } from '../core/one-line.ts'

/** The beginning of each reason below that is no choice of the person's. */
const stays = 'so the page stays a file on this computer.'

export const showPublishTexts = {
  yes: 'Yes, put it there',
  no: 'No, keep it on this computer',
  /** `pictures` say what each picture shows. */
  question: (title: string, count: number, pictures: readonly string[], isShared: boolean) => ({
    above:
      `May orchestra put the page "${asOneLine(title)}" with ${count === 1 ? 'one question' : `${String(count)} questions`} ` +
      "on your Claude account, so that you can open it on your phone too? It is then stored on Anthropic's servers. " +
      (isShared
        ? 'You shared the page whose place it takes, so everybody you shared that with sees this one as well.'
        : 'Only you see it, unless you share it.') +
      (pictures.length > 0 ? ' Its pictures show:\n\n' : ''),
    entries: pictures.map((shown) => `- ${asOneLine(shown)}`),
    below: '',
  }),

  published: (link: string, canSend: boolean): string =>
    `It is on the person's Claude account: ${link}\n\nGive them this link in your reply, on a line of its own, and say that ` +
    (canSend
      ? 'the button on the page sends you their answers.'
      : 'the button on the page copies their answers, for them to paste into this conversation.'),

  file: (path: string, why: string): string =>
    'Publish nothing yourself, and do not ask whether you may. Name the file in your reply by its whole path, ' +
    `${path}, and say why, unless you have said it before: ${why} The file's button copies the answers: ask ` +
    'them to paste these into this conversation.',
  never:
    'such pages stay on this computer unless they say otherwise. Tell them as well that they can say ' +
    '"publish my pages" to open them on their phone (the setting "publishPages"). Once they say so, set it with config ' +
    'and call show again with the same title and items, which publishes the page. Where they have begun to answer the ' +
    'file, let them finish that first.',
  unread: `what is set for "publishPages" cannot be read, ${stays} /orchestra:status full says what to mend.`,
  missing: `this conversation has none of Claude Code's page tools, ${stays}`,
  deny: `a permission rule of theirs keeps Claude from publishing a page, ${stays}`,
  /** `why` is Claude Code's own words, or claude.ai's. */
  noLink: (why: string): string => `no link came back for it, ${stays} The page tools said: ${asOneLine(why)}`,
  saidNo: 'they want this one to stay on this computer.',
  closed: `they closed the question whether it may go onto their Claude account, ${stays}`,
  notAsked: (reason: string): string =>
    `the question whether it may go onto their Claude account could not be opened, ${stays} Claude Code said: ${asOneLine(reason)}`,
  ownWords: (words: string): string =>
    `asked whether it may go onto their Claude account, they answered in their own words, ${stays} They said: ` +
    `${JSON.stringify(words)}. Go by that.`,
}
