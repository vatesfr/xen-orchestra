import { useAccountEditPrivileges } from '@/modules/account/composables/use-account-edit-privileges.composable.ts'
import { type EditXoUserPayload, useXoUserEditJob } from '@/modules/user/jobs/xo-user-edit.job.ts'
import { ApiError } from '@/shared/error/api.error.ts'
import { KEEP_OVERLAY_OPEN } from '@core/packages/overlay/symbols.ts'
import { useOverlay } from '@core/packages/overlay/use-overlay.ts'
import { HttpCodes } from '@core/types/http-codes.type.ts'
import { toComputed } from '@core/utils/to-computed.util.ts'
import type { XoUser } from '@vates/types'
import { reactiveComputed } from '@vueuse/core'
import { type MaybeRefOrGetter, ref } from 'vue'

export function useEditAccount(rawUser: MaybeRefOrGetter<XoUser>) {
  const user = toComputed(rawUser)

  const { isEditAccountRestricted } = useAccountEditPrivileges(user)

  const payload = ref<EditXoUserPayload>()

  const alreadyExists = ref(false)

  const {
    run,
    canRun: canEditAccount,
    isRunning: isEditingAccount,
    errorMessage: editAccountErrorMessage,
  } = useXoUserEditJob(user, payload)

  const { open } = useOverlay({
    component: () => import('@/modules/account/components/drawer/EditAccountDrawer.vue'),
    events: {
      onConfirm: async (newPayload: EditXoUserPayload) => {
        if (Object.keys(newPayload).length === 0) {
          return
        }

        payload.value = newPayload
        alreadyExists.value = false

        try {
          await run()
        } catch (error) {
          if (error instanceof ApiError && error.status === HttpCodes.Conflict) {
            alreadyExists.value = true
          } else {
            console.error('Error when editing account', error)
          }

          return KEEP_OVERLAY_OPEN
        }
      },
      onCancel: true,
    },
  })

  const props = reactiveComputed(() => ({
    user: user.value,
    alreadyExists: alreadyExists.value,
  }))

  function editAccount() {
    alreadyExists.value = false

    return open({ props })
  }

  return {
    editAccount,
    canEditAccount,
    isEditingAccount,
    editAccountErrorMessage,
    isEditAccountRestricted,
  }
}
