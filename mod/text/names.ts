/** Why a work cannot have a name, and why a folder is passed over. */
export const nameTexts = {
  form: (name: string) =>
    `"${name}" cannot be a work's name. A name is one to three words in lower-case letters and digits, joined by hyphens, such as "booking-page".`,
  own: (name: string) => `Orchestra keeps files of its own under the name "${name}", so the work needs another one.`,
  work: (name: string) =>
    `There is already a work named "${name}", in this project or another, so this one needs another name.`,
  other: (name: string) =>
    `Orchestra's data folder already holds a folder "${name}" that is not a work of this version, so the work needs another name. That folder stays as it is.`,
  branch: (branch: string) =>
    `This project, or its remote, already has a branch "${branch}", which a session of this work would be named after, so the work needs another name.`,
  // Each of these stands behind "<path> cannot be read:".
  copy: (work: string) =>
    `it holds the work "${work}", and only a folder of that name can; a copy belongs outside orchestra's data folder`,
  linkOutside: (target: string) => `it is a link to ${target}, outside orchestra's data folder`,
  linkNowhere: 'it is a link that leads nowhere',
  linkLost: (reason: string) => `it is a link that cannot be followed (${reason})`,
}
