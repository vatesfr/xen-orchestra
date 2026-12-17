import type { useXoUserResource as realUseXoUserResource } from '@/modules/user/remote-resources/use-xo-user.ts'
import { mockModule } from '@/test/spy-on-module.ts'
import type { XoUser } from '@vates/types'
import { computed, type MaybeRefOrGetter, ref, toValue } from 'vue'

// Shared state of the mocked user resource: a test sets the user it fetches, reset it in `beforeEach`
export const userResourceMock = {
  user: ref<XoUser>(),
  reset() {
    this.user.value = undefined
  },
}

// Mocked with `mockXoUser()`: as the real resource, it fetches no user while its `isEnabled` option is false
export const useXoUserResource = ((options?: { isEnabled?: MaybeRefOrGetter<boolean> }) => {
  const user = computed(() => {
    if (toValue(options?.isEnabled) === false) {
      return undefined
    }

    return userResourceMock.user.value
  })

  return { user }
}) as unknown as typeof realUseXoUserResource

// Replaces the module in every test of the file: call it at the top level of the test file
export function mockXoUser() {
  mockModule(import('@/modules/user/remote-resources/use-xo-user.ts'), () => import('@/test/mock-xo-user.ts'))
}
