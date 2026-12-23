export const startWeekTexts = {
  /** Where the week stands close to the person's stop, or above it. */
  near: (share: number, stop: number): string =>
    `Say in the playback: "New work stops once ${String(stop)} % of the week's allowance is used; ${String(share)} % is used now. \`/orchestra:setup\` changes it."`,
  noLimit:
    'Say in the playback: "No usage limit is read on this account, so nothing stops by itself; a spending limit is set with your provider." Give there how many agents you expect and the model for each job too.',
}
