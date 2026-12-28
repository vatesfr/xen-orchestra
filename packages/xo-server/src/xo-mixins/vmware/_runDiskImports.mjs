/**
 * Runs the import of every disk of a VM in its own task, the disks going together: the first one to
 * fail aborts the others, so that nothing is still transferring when the caller cleans up. A disk
 * import follows the signal of its task (`Task.abortSignal`): aborting it cuts the read of the
 * source and the import into the VDI.
 *
 * Settled, and not raced: it only ends once every import has ended, and then rejects with the error
 * of the disk that failed first, the others rejecting with the abort it caused.
 *
 * @template T
 * @param {ReadonlyArray<{ node: string, task: { run(fn: () => Promise<T>): Promise<T>, abort(reason: Error): void }, run: () => Promise<T> }>} imports
 * @returns {Promise<T[]>} the result of each import, in order
 */
export async function runDiskImports(imports) {
  // the error of the disk that failed first: the others reject with the abort it caused
  let firstFailure
  const results = await Promise.allSettled(
    imports.map(({ node, task, run }) =>
      task.run(run).catch(error => {
        if (firstFailure === undefined) {
          firstFailure = { error }
          // its own reason: the report tells the disk that failed from the ones stopped because of it
          const reason = new Error(`the import of ${node} failed, the other disks are stopped`, { cause: error })
          for (const other of imports) {
            if (other.task !== task) {
              other.task.abort(reason)
            }
          }
        }
        throw error
      })
    )
  )
  if (firstFailure !== undefined) {
    throw firstFailure.error
  }
  return results.map(result => result.value)
}
