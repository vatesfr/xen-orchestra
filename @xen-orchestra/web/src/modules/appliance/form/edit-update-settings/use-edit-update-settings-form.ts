import type { EditUpdateSettingsPayload } from '@/modules/appliance/jobs/xoa-update-settings-edit.job.ts'
import { required, requiredIf, withMessage } from '@core/packages/form-validation'
import { useValidatedForm } from '@core/packages/validated-form'
import { computed, reactive } from 'vue'
import { useI18n } from 'vue-i18n'

export const CUSTOM_CHANNEL_CHOICE = 'custom'

export type EditUpdateSettingsFormData = {
  channelChoice: string | undefined
  customChannel: string
}

function getInitialChannelChoice(channel: string | undefined, channels: string[]): string | undefined {
  if (channel === undefined) {
    return undefined
  }

  if (channels.includes(channel)) {
    return channel
  }

  return CUSTOM_CHANNEL_CHOICE
}

function getInitialCustomChannel(channel: string | undefined, channels: string[]): string {
  if (channel === undefined || channels.includes(channel)) {
    return ''
  }

  return channel
}

export function useEditUpdateSettingsForm(channel: string | undefined, channels: string[]) {
  const { t } = useI18n()

  const formData = reactive<EditUpdateSettingsFormData>({
    channelChoice: getInitialChannelChoice(channel, channels),
    customChannel: getInitialCustomChannel(channel, channels),
  })

  const { useField, validate } = useValidatedForm(formData, {
    errors: {
      onSubmit: () => ({
        channelChoice: { required: withMessage(required, () => t('appliance:release-channel-required')) },
        customChannel: {
          requiredIf: withMessage(
            requiredIf(() => formData.channelChoice === CUSTOM_CHANNEL_CHOICE),
            () => t('appliance:channel-name-required')
          ),
        },
      }),
    },
  })

  function buildChannel(): string {
    if (formData.channelChoice === CUSTOM_CHANNEL_CHOICE) {
      return formData.customChannel
    }

    return formData.channelChoice!
  }

  async function validateAndBuildPayload(): Promise<EditUpdateSettingsPayload | undefined> {
    const valid = await validate()

    if (!valid) {
      return undefined
    }

    return {
      channel: buildChannel(),
    }
  }

  const isCustomChannel = computed(() => formData.channelChoice === CUSTOM_CHANNEL_CHOICE)

  return {
    isCustomChannel,
    channelChoiceRadioBindings: useField('channelChoice', () => ({
      label: t('appliance:release-channel'),
      description: t('appliance:release-channel-description'),
    })),
    customChannelInputBindings: useField('customChannel', () => ({
      label: t('appliance:channel-name'),
      info: t('appliance:channel-name-info'),
      required: true,
    })),
    validateAndBuildPayload,
  }
}
