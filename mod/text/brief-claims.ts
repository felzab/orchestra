// Why an order is refused whose paths meet another writer's.
export const briefClaimTexts = {
  /** `own` is the path of the order that is refused, and `other` that of the writer `name`, as each order gives it. */
  taken: (own: string, name: string, other: string): string =>
    `The order names \`${own}\`, and "${name}", whose work has not landed yet, is ordered to change \`${other}\`: ` +
    'brief this item once that work has landed or is discarded.',
}
