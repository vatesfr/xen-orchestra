import { type DisableXoUserOtpPayload, useXoUserOtpDisableJob } from '@/modules/account/jobs/xo-user-otp-disable.job.ts'
import { type EnableXoUserOtpPayload, useXoUserOtpEnableJob } from '@/modules/account/jobs/xo-user-otp-enable.job.ts'
import { isXoUserOtpEnabled } from '@/modules/user/utils/xo-user.util.ts'
import { ApiError } from '@/shared/error/api.error.ts'
import { KEEP_OVERLAY_OPEN } from '@core/packages/overlay/symbols.ts'
import { useOverlay } from '@core/packages/overlay/use-overlay.ts'
import { HttpCodes } from '@core/types/http-codes.type.ts'
import { toComputed } from '@core/utils/to-computed.util.ts'
import type { XoUser } from '@vates/types'
import { reactiveComputed } from '@vueuse/core'
import { computed, type MaybeRefOrGetter, ref } from 'vue'

export function useAccountOtp(rawUser: MaybeRefOrGetter<XoUser>) {
  const user = toComputed(rawUser)

  const isOtpEnabled = computed(() => isXoUserOtpEnabled(user.value))

  const enablePayload = ref<EnableXoUserOtpPayload>()

  const disablePayload = ref<DisableXoUserOtpPayload>()

  const wrongCode = ref(false)

  const enableJob = useXoUserOtpEnableJob(enablePayload)

  const disableJob = useXoUserOtpDisableJob(disablePayload)

  const currentJob = computed(() => (isOtpEnabled.value ? disableJob : enableJob))

  const canEditOtp = computed(() => currentJob.value.canRun.value)

  const isEditingOtp = computed(() => currentJob.value.isRunning.value)

  const editOtpErrorMessage = computed(() => currentJob.value.errorMessage.value)

  async function saveOtp(run: () => Promise<unknown>) {
    wrongCode.value = false

    try {
      await run()
    } catch (error) {
      if (error instanceof ApiError && error.status === HttpCodes.UnprocessableEntity) {
        wrongCode.value = true
      } else {
        console.error('Error when editing OTP authentication', error)
      }

      return KEEP_OVERLAY_OPEN
    }
  }

  const { open: openEnableOtpDrawer } = useOverlay({
    component: () => import('@/modules/account/components/drawer/EnableOtpDrawer.vue'),
    events: {
      onConfirm: (payload: EnableXoUserOtpPayload) => {
        enablePayload.value = payload

        return saveOtp(() => enableJob.run())
      },
      onCancel: true,
    },
  })

  const { open: openDisableOtpModal } = useOverlay({
    component: () => import('@/modules/account/components/modal/OtpDisableModal.vue'),
    events: {
      onConfirm: (payload: DisableXoUserOtpPayload) => {
        disablePayload.value = payload

        return saveOtp(() => disableJob.run())
      },
      onCancel: true,
    },
  })

  const enableOtpDrawerProps = reactiveComputed(() => ({
    user: user.value,
    wrongCode: wrongCode.value,
  }))

  const disableOtpModalProps = reactiveComputed(() => ({
    wrongCode: wrongCode.value,
  }))

  function enableOtp() {
    wrongCode.value = false

    return openEnableOtpDrawer({ props: enableOtpDrawerProps })
  }

  function disableOtp() {
    wrongCode.value = false

    return openDisableOtpModal({ props: disableOtpModalProps })
  }

  return { isOtpEnabled, canEditOtp, isEditingOtp, editOtpErrorMessage, enableOtp, disableOtp }
}
