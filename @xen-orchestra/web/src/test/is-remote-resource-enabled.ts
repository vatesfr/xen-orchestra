import type { mockedExport } from '@/test/spy-on-module.ts'
import { toValue } from 'vue'

export function isRemoteResourceEnabled(useRemoteResource: ReturnType<typeof mockedExport>): boolean {
  const lastCall = useRemoteResource.mock.lastCall

  if (lastCall === undefined) {
    return false
  }

  return toValue(lastCall[0]?.isEnabled) ?? true
}
