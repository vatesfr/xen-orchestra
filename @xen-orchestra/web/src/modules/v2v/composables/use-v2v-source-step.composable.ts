import { useV2vConnection } from '@/modules/v2v/composables/use-v2v-connection.composable.ts'
import { useV2vRememberedConnections } from '@/modules/v2v/composables/use-v2v-remembered-connections.composable.ts'
import { useV2vWizardNavigation } from '@/modules/v2v/composables/use-v2v-wizard-navigation.composable.ts'
import { useV2vConnectionForm } from '@/modules/v2v/form/use-v2v-connection-form.ts'
import { useXoV2vInventoryJob } from '@/modules/v2v/jobs/xo-v2v-inventory.job.ts'
import { useXoV2vStatus } from '@/modules/v2v/remote-resources/use-xo-v2v-status.ts'
import type {
  V2vRememberedConnection,
  V2vRememberedConnectionKey,
} from '@/modules/v2v/types/v2v-remembered-connection.type.ts'
import { isV2vInvalidCredentialsError } from '@/modules/v2v/utils/v2v-connection-error.util.ts'
import { isV2vPrerequisiteOk } from '@/modules/v2v/utils/v2v-prerequisite.util.ts'
import {
  createRememberedConnection,
  findRememberedConnection,
  getRememberedConnectionKey,
} from '@/modules/v2v/utils/v2v-remembered-connection.util.ts'
import { getV2vSourceId } from '@/modules/v2v/utils/v2v-source.util.ts'
import { useApiErrorMessage } from '@/shared/composables/api-error-message.composable.ts'
import { useDeleteModal } from '@core/composables/modals/use-delete-modal.ts'
import { V2V_PLATFORM, type XoV2vInventoryPayload } from '@vates/types'
import { computed, reactive, ref } from 'vue'
import { useI18n } from 'vue-i18n'

export function useV2vSourceStep() {
  const { t } = useI18n()

  const { getErrorMessage } = useApiErrorMessage()

  const { goToStep } = useV2vWizardNavigation()

  const form = useV2vConnectionForm()

  const { connections, remember, forget, forgetPassword } = useV2vRememberedConnections()

  const { setConnection } = useV2vConnection()

  const { getV2vPrerequisite } = useXoV2vStatus()

  // The prerequisite of the platform the form is on
  const prerequisite = computed(() => getV2vPrerequisite(form.platform.value))

  const canConnect = computed(() => isV2vPrerequisiteOk(prerequisite.value))

  // A remembered connection is on its own platform, whatever the one of the form
  const connectablePlatforms = computed(() =>
    Object.values(V2V_PLATFORM).filter(platform => isV2vPrerequisiteOk(getV2vPrerequisite(platform)))
  )

  const { open: openForgetModal } = useDeleteModal()

  const pendingSource = ref<XoV2vInventoryPayload>()

  const { run: loadInventory, isRunning: isConnecting } = useXoV2vInventoryJob(pendingSource)

  const connectionError = ref<string>()

  const editedKey = ref<V2vRememberedConnectionKey>()

  async function connect(source: XoV2vInventoryPayload) {
    const { platform, connection } = source

    pendingSource.value = source

    try {
      const inventory = await loadInventory()

      setConnection(platform, connection, inventory)

      const key = getRememberedConnectionKey(connection)

      // The edited entry is replaced even when its host, port or username changed
      const previousKey = editedKey.value ?? key

      const rememberedConnection = findRememberedConnection(connections.value, previousKey)

      editedKey.value = undefined

      // An entry already remembered is refreshed even when "remember" is unticked, then without its password
      const shouldRemember = form.formData.remember || rememberedConnection !== undefined

      if (shouldRemember) {
        const details = {
          platform,
          product: inventory.product,
          version: inventory.version,
          sourceId: getV2vSourceId(connection, inventory.instanceUuid),
          vmCount: inventory.vms.length,
          lastUsedAt: Date.now(),
        }

        remember(createRememberedConnection(connection, details, { withPassword: form.formData.remember }))

        const isRenamed = rememberedConnection !== undefined && previousKey !== key

        if (isRenamed) {
          forget(previousKey)
        }
      }

      await goToStep('destination')
    } catch (error) {
      // Hyper-V refuses alike a wrong password and an account WinRM does not let in: the server tells them, not the form
      const isWrongUsernameOrPassword = platform === V2V_PLATFORM.VMWARE && isV2vInvalidCredentialsError(error)

      if (isWrongUsernameOrPassword) {
        form.showCredentialsError()

        return
      }

      connectionError.value = getErrorMessage(error)
    }
  }

  async function submit() {
    connectionError.value = undefined

    if (!canConnect.value) {
      return
    }

    const isValid = await form.validate()

    if (!isValid) {
      return
    }

    await connect({ platform: form.platform.value, connection: form.connection.value })
  }

  async function connectRemembered(rememberedConnection: V2vRememberedConnection) {
    editedKey.value = undefined
    form.fill(rememberedConnection)

    const isPasswordRequired = rememberedConnection.password === undefined

    if (!isPasswordRequired) {
      await submit()
    }

    return { isPasswordRequired }
  }

  function editRemembered(rememberedConnection: V2vRememberedConnection) {
    editedKey.value = getRememberedConnectionKey(rememberedConnection)
    form.fill(rememberedConnection)
  }

  async function forgetRemembered(rememberedConnection: V2vRememberedConnection) {
    const { event } = await openForgetModal({
      props: { subject: rememberedConnection.host, confirmLabel: t('action:forget') },
    })

    if (event === 'onConfirm') {
      forget(getRememberedConnectionKey(rememberedConnection))
    }
  }

  function forgetRememberedPassword(rememberedConnection: V2vRememberedConnection) {
    forgetPassword(getRememberedConnectionKey(rememberedConnection))
  }

  function cancel() {
    editedKey.value = undefined
    form.reset()
    connectionError.value = undefined
  }

  return {
    form: reactive(form),
    rememberedConnections: connections,
    prerequisite,
    canConnect,
    connectablePlatforms,
    isConnecting,
    connectionError,
    submit,
    connectRemembered,
    editRemembered,
    forgetRemembered,
    forgetRememberedPassword,
    cancel,
  }
}
