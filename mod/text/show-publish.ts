// What the coordinator is told to do with a built page: publish it, ask first, or leave it a file on this computer. It
// reads this at every page, so each sentence is as short as it can be.

const noAnswer = 'A question they close or leave unanswered is a no: close its entry with settle as "moot", with that as its evidence.'

export const showPublishTexts = {
  ask:
    'Where you have the page tools, ask before you publish, through the ask tool, whether this page may go to their own ' +
    'Claude account, where a phone can open it too. A yes to an earlier page does not count. Say in the question that ' +
    'it is then stored with Anthropic, that only they see it unless they share it, that a later version goes to ' +
    `everybody they shared the page with, and what its pictures show. Without a yes the page stays a file. ${noAnswer}`,
  /** Their own instructions may allow a page only at their request, which the yes under `ask` is. */
  ownRule:
    'The person set that these pages are published. Where you have the page tools and their own instructions, such as a ' +
    'CLAUDE.md, let you publish only when they ask for it, ask through the ask tool which one holds, unless they have ' +
    'said so already, and say in the question that the two disagree. Unless the setting holds, the page stays a file. ' +
    `${noAnswer} Where their instruction holds, set "publishPages" to "ask" with config. Where the setting holds, name ` +
    'the sentence of theirs to change, so that this is not asked again.',

  first: (path: string): string => `Publish this file with the page tools: ${path}`,
  /** The link goes first, since a no to the declaration can end the turn. */
  handOver: 'Right after that, call show with "page", the id of this page, and "link", its link, and with nothing else.',
  /** The page's button sends the answers only where its page declares this, which no publish carries. */
  declare:
    'Then, in a call of its own, declare the one capability "comments" for the page, by which its button sends the ' +
    'answers to you. Declare none from a terminal, where the options of your ask tool have no field "preview". Without ' +
    'it the button copies the answers, so do not try again after a refusal. They can come as a notice that a comment waits on ' +
    "the page, which Claude Code does not take for the person's own word. Then read the comment, list its answers in your reply " +
    'and ask there whether they are right. Once the person says yes, call `answers` with the comment\'s text.',
  later: (path: string, link: string): string =>
    `Publish this file with the page tools to the link the page has, ${link}, and declare nothing again: ${path}`,
  newPage:
    'Where that page no longer exists, publish the file as a new one. Where it gets another link, call show with "page" ' +
    'and that "link", and declare "comments" for it, but not from a terminal.',
  reply:
    'Give the link in your reply, on a line of its own. Where the page stays a file, where you have no page tools or ' +
    'where the publish is refused, name the whole path of the file there instead, say once why, and go on.',

  file: (path: string, why: string): string =>
    `Publish nothing, and do not ask whether you may. Name the file in your reply by its whole path, ${path}, and say ` +
    `why, unless you have said it before: ${why} The file's button copies the answers: ask ` +
    'them to paste these into this conversation.',
  never:
    'such pages stay on this computer unless they say otherwise. Tell them as well that they can say ' +
    '"publish my pages" to open them on their phone (the setting "publishPages"). Once they say so, set it with config ' +
    'and call show again with the same title and items: its answer says how this page is published. Where they have begun ' +
    'to answer the file, let them finish that first.',
  unread:
    'what is set for "publishPages" cannot be read, so the page stays a file on this computer. /orchestra:status full ' +
    'says what to mend.',
}
