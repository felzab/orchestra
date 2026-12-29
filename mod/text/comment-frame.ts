/** The lines of Claude Code's own around a comment that a page sent, by which it is found. */
export const commentFrame = {
  opening: '[Artifact comment sent to Claude]',
  thread: 'Comment thread: ',
  begin: '=== BEGIN ARTIFACT COMMENT ',
  end: '=== END ARTIFACT COMMENT ',
}

/** Claude Code's notice that a comment waits on a page: its type, and the sentence that names the thread and the page's link. */
export const commentNotice = {
  type: '<task-type>artifact-auto-react</task-type>',
  place: /\bwaiting in thread (\S+) of artifact (https:\/\/\S+?)\.?\s/,
}
