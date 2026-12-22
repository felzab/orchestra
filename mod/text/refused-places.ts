/** What a folder is in which orchestra never sets up git, behind "This folder is". */
export const refusedPlaceTexts = {
  home: 'your home folder',
  root: 'the root of a drive',
  /** One of Desktop, Documents and Downloads. */
  movable: (name: string): string => `your ${name} folder`,
}
