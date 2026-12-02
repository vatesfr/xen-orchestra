/**
 * The rows of an `it.each` naming each test after its case (`'%s'`): the name the case holds under `nameKey`, then the
 * rest of the case.
 */
export function toNamedRows<TKey extends string = 'name', TCase extends Record<TKey, string> = Record<TKey, string>>(
  cases: TCase[],
  nameKey = 'name' as TKey
) {
  return cases.map(({ [nameKey]: name, ...rest }) => [name, rest as Omit<TCase, TKey>] as const)
}
