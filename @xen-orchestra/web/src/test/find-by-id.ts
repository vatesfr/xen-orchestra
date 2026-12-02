/**
 * What `getXById` of a remote-resource collection answers, for the mocked collections of `src/test/mock-xo-*.ts`.
 */
export function findById<TRecord extends { id: string }>(records: TRecord[], id: TRecord['id'] | undefined) {
  return records.find(record => record.id === id)
}

/**
 * What `getXsByIds` of a remote-resource collection answers, for the mocked collections of `src/test/mock-xo-*.ts`:
 * the records in collection order.
 */
export function filterByIds<TRecord extends { id: string }>(records: TRecord[], ids: TRecord['id'][] | undefined) {
  const idSet = new Set(ids)

  return records.filter(record => idSet.has(record.id))
}
