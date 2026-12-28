import {
  type ChangeXoUserPasswordPayload,
  useXoUserPasswordChangeJob,
} from '@/modules/account/jobs/xo-user-password-change.job.ts'
import { ApiError } from '@/shared/error/api.error.ts'
import { KEEP_OVERLAY_OPEN } from '@core/packages/overlay/symbols.ts'
import { useOverlay } from '@core/packages/overlay/use-overlay.ts'
import { reactiveComputed } from '@vueuse/core'
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'

function getErrorMessageKey(error: unknown) {
  if (!(error instanceof ApiError)) {
    return undefined
  }

  if (error.status === 403) {
    return 'password-change-wrong-old-password'
  }

  return error.status === 429 ? 'password-change-too-many-attempts' : undefined
}

export function useEditAccountPassword() {
  const { t } = useI18n()

  const payload = ref<ChangeXoUserPasswordPayload>()

  const errorMessage = ref<string>()

  const {
    run,
    canRun: canEditAccountPassword,
    isRunning: isEditingAccountPassword,
    errorMessage: editAccountPasswordErrorMessage,
  } = useXoUserPasswordChangeJob(payload)

  const { open } = useOverlay({
    component: () => import('@/modules/account/components/drawer/EditPasswordDrawer.vue'),
    events: {
      onConfirm: async (newPayload: ChangeXoUserPasswordPayload) => {
        payload.value = newPayload
        errorMessage.value = undefined

        try {
          await run()
        } catch (error) {
          const errorMessageKey = getErrorMessageKey(error)

          if (errorMessageKey !== undefined) {
            errorMessage.value = t(errorMessageKey)
          } else {
            console.error('Error when changing password', error)
          }

          return KEEP_OVERLAY_OPEN
        }
      },
      onCancel: true,
    },
  })

  const drawerProps = reactiveComputed(() => ({ errorMessage: errorMessage.value }))

  function editAccountPassword() {
    errorMessage.value = undefined

    return open({ props: drawerProps })
  }

  return {
    editAccountPassword,
    canEditAccountPassword,
    isEditingAccountPassword,
    editAccountPasswordErrorMessage,
  }
}
