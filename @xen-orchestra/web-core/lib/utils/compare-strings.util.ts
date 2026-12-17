const collator = new Intl.Collator(undefined, { numeric: true })

export function compareStrings(string1: string, string2: string) {
  return collator.compare(string1, string2)
}
