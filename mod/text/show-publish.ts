// What the coordinator is told to do with a built page: publish it, ask first, or leave it a file on this computer.

/** The page's button sends the answers only where its page declares this, which no publish carries. */
const declare =
  'Right after that, in a call of its own, declare the one capability "comments" for the page, by which its button ' +
  'sends the answers to you. Declare none from a terminal, which you know by your ask tool: its options have no field ' +
  '"preview" there. Without it, or where the declaration is refused, the button copies the answers, so do not try again.'
const handOver = 'Then call show with "page", the id of this page, and "link", its link, and with nothing else.'

export const showPublishTexts = {
  ask:
    'The person wants to be asked about each page, so a yes to an earlier one does not count. Before you publish, ask ' +
    'through the ask tool whether this page may go to their own Claude account, where they can open it on a phone too. ' +
    'Say in the question that it is then stored with Anthropic, that only they see it, and what its pictures show. ' +
    'Without a yes the page stays a file, and while they are away you do not ask.',
  /** Their own instructions may allow a page only at their request, which the yes under `ask` is. */
  ownRule:
    'The person set that these pages are published. Where their own instructions, such as a CLAUDE.md, let you publish ' +
    'only when they ask for it, tell them that the two disagree and ask through the ask tool which one holds, unless ' +
    'they have said so already. Until they answer, the page stays a file.',
  first: (path: string): string => `Publish this file with the page tools: ${path}`,
  afterFirst: [declare, handOver],
  later: (path: string, link: string): string =>
    `Publish this file with the page tools to the link the page has, ${link}, and declare nothing again: ${path}`,
  otherLink: `Only where the publish gives another link than that: ${declare} ${handOver}`,
  reply: (path: string): string =>
    'Give the link in your reply, on a line of its own. Where the page stays a file, where you have no page tools or ' +
    `where the publish is refused, name the file there instead, by its whole path, ${path}, say once why, and go on.`,

  file: (path: string, why: string): string =>
    `Publish nothing, and do not ask whether you may. Name the file in your reply by its whole path, ${path}, and say ` +
    `why, unless you have said it before: ${why}`,
  never: 'the setting "publishPages" is "never", so a page stays a file on this computer.',
  unread:
    'what is set for "publishPages" cannot be read, so the page stays a file on this computer. /orchestra:status says ' +
    'what to mend.',
}
