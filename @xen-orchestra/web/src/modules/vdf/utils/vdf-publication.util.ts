import type { VdfHostState, VdfHostStatusDocument } from '@/modules/vdf/types.ts'

type Host = {
  host: { name_label: string }
  state: VdfHostState
  status?: VdfHostStatusDocument
}

// Pool writes can repeat the very same document. Only the receipt for
// this publication establishes completion when the master issued one.
// Older masters still expose document convergence, with a separate label.
export function publicationProgress(
  hosts: Host[],
  publicationId: string | undefined,
  ready: boolean,
  overdue: boolean
) {
  const live = hosts.filter(({ state }) => state !== 'disabled')
  const pending = live.filter(
    ({ status, state }) =>
      state !== 'up-to-date' ||
      !status ||
      status.applying ||
      (publicationId !== undefined &&
        (status.desiredRevision !== publicationId || status.appliedRevision !== publicationId))
  )
  const failed = pending
    .filter(({ state }) => overdue || state === 'rejected' || state === 'error' || state === 'stale')
    .map(({ host }) => host.name_label)
  const total = live.length
  const done = ready && total > 0 && pending.length === 0
  return {
    total,
    enforcing: total - pending.length,
    done,
    failed,
    incomplete: !done && (overdue || failed.length > 0),
    legacy: publicationId === undefined,
  }
}
