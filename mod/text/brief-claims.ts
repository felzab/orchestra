// Why an order is refused whose paths meet another writer's.
export const briefClaimTexts = {
  /** `own` is the path of the order that is refused, and `other` that of the writer `name`, as each order gives it. */
  taken: (own: string, name: string, other: string): string =>
    `This order would change \`${own}\`, and the agent "${name}" already has an order to change \`${other}\` that is ` +
    'not finished: its work is not merged in Git yet, or it was never started. Write this order once that work is ' +
    'merged or discarded. A file that agent has already changed stays closed to a new one until then, also where ' +
    'this order is let through. Where that agent was never started and is not going to be, `discard` takes its order back.',
}
