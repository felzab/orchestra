// What the person reads of `/orchestra:status`: what is true, what waits for them, what comes next, and what is wrong.
import { inConversation, moment } from './work.ts'

const lines = (count: number): string => (count === 1 ? '1 line' : `${String(count)} lines`)

export const statusTexts = {
  // The work
  noWork: 'No work is open in this folder. Type /orchestra:start to begin one.',
  ended: (name: string, at: string): string => `The work "${name}" ended ${moment(at)}. Type /orchestra:start for something new.`,
  isOpen: (name: string): string => `The work "${name}" is not finished yet.`,
  others: (names: readonly string[]): string =>
    `Also not finished in this folder: ${names.map((name) => `"${name}"`).join(', ')}. To go on with ${names.length === 1 ? 'it' : 'one of them'}, type /orchestra:start and its name.`,
  nextStage: (name: string, stage: string): string => `The next stage of "${name}" waits: ${stage} To begin it, type /orchestra:start.`,

  // Who checked it
  isUnchecked: 'Nobody checks it, since only a few words or a single thing of the look change.',
  nobodyYet: 'Nobody has checked it yet.',
  /** `count` is `null` where Git counts no lines in a file that changed, and `files` where no commit tells what changed. */
  checked: (agents: number, at: string, count: number | null, files: number | null): string => {
    const who = `${agents === 1 ? 'One fresh agent' : `${String(agents)} fresh agents`} checked it, last ${moment(at)}.`
    if (files === null) return who
    if (files === 0) return `${who} No commit changed anything since.`
    return `${who} Since then ${count === null ? '' : `${lines(count)} in `}${files === 1 ? '1 file' : `${String(files)} files`} changed, which nobody has looked at yet.`
  },

  needs: '**What I need from you**',
  nothing: 'Nothing.',
  need: (text: string, index: number): string => `${String(index + 1)}. ${text.replaceAll('\n', '\n   ')}`,
  page: (count: number, at: string): string => `${count === 1 ? '1 question waits' : `${String(count)} questions wait`} for you on this page: ${at}`,
  question: (question: string): string => `Answer this: ${question}`,
  isStopped: 'Type /orchestra:start to go on: you stopped the work, and nothing new starts before.',

  next: '**What happens next**',
  elsewhere: (title: string | null): string =>
    `The work belongs to ${inConversation(title)}. To see whether an agent is at work, type /orchestra:status there. To go on in this one, type /orchestra:start.`,
  goesOn: 'The work goes on with your next message.',
  onceDone: 'Once you have seen to that, the work goes on.',
  checking: (count: number): string =>
    count === 1
      ? 'One agent is at work: it looks at the work. Once it has answered, Claude goes on by itself.'
      : `${String(count)} agents are at work: they look at the work. Once they have answered, Claude goes on by itself.`,

  week: (share: number, stop: number): string =>
    `${String(share)} % of your weekly limit is used, and no new work begins from ${String(stop)} % on.`,

  wrong: '**What is wrong with orchestra**',
  fault: (count: number, at: string, signature: string): string =>
    `${count === 1 ? 'A fault' : `${String(count)} faults`} of its own, the last one ${moment(at)}. To report it, type /orchestra:issue (fault ${signature}).`,
  unreadable: (why: string): string => `A file cannot be read, and nothing is written over it: ${why}.`,
}
