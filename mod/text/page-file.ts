// Why a picture cannot stand on a page. Each is a clause without a full stop, behind the picture's place in the input.
export const pictureTexts = {
  denied: (path: string): string => `a permission rule of the person's keeps Claude from reading ${path}`,
  asks: (path: string): string =>
    `Claude Code asks the person before Claude reads ${path}, and a page cannot ask. Copy it into the project or your ` +
    'scratchpad, for which Claude Code asks them, and name the copy',
  missing: (path: string): string => `there is no file ${path}`,
  /** `reason` is the store's. */
  unread: (path: string, reason: string): string => `${path} cannot be read: ${reason}`,
  noPicture: (path: string): string => `${path} is no PNG, JPEG or WebP by its first bytes`,
}
