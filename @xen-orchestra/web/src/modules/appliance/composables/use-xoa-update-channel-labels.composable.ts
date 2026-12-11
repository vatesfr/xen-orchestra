import { createMapper } from '@core/packages/mapper'
import { useI18n } from 'vue-i18n'

type KnownChannelTexts = {
  label: string
  description: string
}

export function useXoaUpdateChannelLabels() {
  const { t } = useI18n()

  const getKnownChannelTexts = createMapper<string, KnownChannelTexts | undefined>(
    () => ({
      latest: {
        label: t('appliance:channel-latest'),
        description: t('appliance:channel-latest-description'),
      },
      stable: {
        label: t('appliance:channel-stable'),
        description: t('appliance:channel-stable-description'),
      },
      unknown: undefined,
    }),
    'unknown'
  )

  function getChannelLabel(channel: string): string {
    const knownChannelTexts = getKnownChannelTexts(channel)

    if (knownChannelTexts === undefined) {
      return channel
    }

    return knownChannelTexts.label
  }

  function getChannelDescription(channel: string): string | undefined {
    const knownChannelTexts = getKnownChannelTexts(channel)

    if (knownChannelTexts === undefined) {
      return undefined
    }

    return knownChannelTexts.description
  }

  return {
    getChannelLabel,
    getChannelDescription,
  }
}
