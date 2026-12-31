import { useV2vPlatformLabels } from '@/modules/v2v/composables/use-v2v-platform-labels.composable.ts'
import type { V2vRememberedConnection } from '@/modules/v2v/types/v2v-remembered-connection.type.ts'
import { V2V_DEFAULT_PORTS } from '@/modules/v2v/utils/v2v-source.util.ts'
import { useCredentialsError } from '@/shared/composables/credentials-error.composable.ts'
import { useFormSelect } from '@core/packages/form-select'
import { port, required, withMessage } from '@core/packages/form-validation'
import { useValidatedForm } from '@core/packages/validated-form'
import { V2V_PLATFORM, type XoV2vConnection } from '@vates/types'
import { computed, reactive, ref } from 'vue'
import { useI18n } from 'vue-i18n'

const INITIAL_PLATFORM = V2V_PLATFORM.VMWARE

function getDefaultPort(platform: V2V_PLATFORM) {
  return String(V2V_DEFAULT_PORTS[platform])
}

function createInitialFormData() {
  return {
    host: '',
    port: getDefaultPort(INITIAL_PLATFORM),
    username: '',
    password: '',
    skipSslCheck: true,
    remember: false,
  }
}

export type V2vConnectionForm = ReturnType<typeof useV2vConnectionForm>

export function useV2vConnectionForm() {
  const { t } = useI18n()

  const { platformLabels } = useV2vPlatformLabels()

  const formData = reactive(createInitialFormData())

  const selectedPlatform = ref<V2V_PLATFORM>(INITIAL_PLATFORM)

  // The port follows the platform, unless the user has set another one
  const platform = computed({
    get: () => selectedPlatform.value,
    set: newPlatform => {
      if (formData.port === getDefaultPort(selectedPlatform.value)) {
        formData.port = getDefaultPort(newPlatform)
      }

      selectedPlatform.value = newPlatform
    },
  })

  const {
    useField,
    useSelect,
    validate,
    reset: resetValidation,
  } = useValidatedForm(formData, {
    errors: {
      onSubmit: () => ({
        host: { required: withMessage(required, () => t('host-required')) },
        port: {
          required: withMessage(required, () => t('port-required')),
          port: withMessage(port, () => t('invalid-port')),
        },
        username: { required: withMessage(required, () => t('username-required')) },
        password: { required: withMessage(required, () => t('password-required')) },
      }),
    },
  })

  const { id: platformSelectId } = useFormSelect(Object.values(V2V_PLATFORM), {
    model: platform,
    required: true,
    option: { label: source => platformLabels.value[source] },
  })

  const hasSslCheck = computed(() => platform.value === V2V_PLATFORM.VMWARE)

  const { showCredentialsError, withCredentialsError } = useCredentialsError([
    () => formData.username,
    () => formData.password,
  ])

  const connection = computed<XoV2vConnection>(() => ({
    host: formData.host.trim(),
    port: Number(formData.port),
    username: formData.username,
    password: formData.password,
    // WinRM is reached over HTTP: Hyper-V has no certificate to check, and the option is not offered
    skipSslCheck: hasSslCheck.value && formData.skipSslCheck,
  }))

  function fill(rememberedConnection: V2vRememberedConnection) {
    selectedPlatform.value = rememberedConnection.platform

    Object.assign(formData, {
      host: rememberedConnection.host,
      port: String(rememberedConnection.port),
      username: rememberedConnection.username,
      password: rememberedConnection.password ?? '',
      skipSslCheck: rememberedConnection.skipSslCheck,
      // Ticking "remember" again would store a password the user chose to forget
      remember: rememberedConnection.password !== undefined,
    })
  }

  function reset() {
    selectedPlatform.value = INITIAL_PLATFORM
    Object.assign(formData, createInitialFormData())
    resetValidation()
  }

  return {
    formData,
    platform,
    hasSslCheck,
    connection,
    validate,
    fill,
    reset,
    showCredentialsError,
    platformSelectBindings: useSelect(platformSelectId, () => ({ label: t('type') })),
    hostInputBindings: useField('host', () => ({ label: t('host'), required: true })),
    portInputBindings: useField('port', () => ({ label: t('port'), required: true })),
    usernameInputBindings: withCredentialsError(useField('username', () => ({ label: t('username'), required: true }))),
    passwordInputBindings: withCredentialsError(useField('password', () => ({ label: t('password'), required: true }))),
    skipSslCheckCheckboxBindings: useField('skipSslCheck', () => ({ label: t('skip-ssl-check') })),
    rememberCheckboxBindings: useField('remember', () => ({ label: t('remember-connection-in-browser') })),
  }
}
