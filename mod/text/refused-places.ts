/** What a folder is in which orchestra never sets up git, behind "This folder is" and "I do not set up Git for". */
export const refusedPlaceTexts = {
  home: 'your home folder',
  root: 'a whole drive',
  /** One of Desktop, Documents and Downloads. */
  movable: (name: string): string => `your whole ${name} folder`,
}
