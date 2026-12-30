import { useI18n } from 'vue-i18n'

export const ONE_GB = 1024 ** 3

export function useGbSizeValues(sizes: number[]): Record<string, string> {
  const { t } = useI18n()

  return Object.fromEntries(sizes.map(size => [size * ONE_GB, t('n-gb', { n: size })]))
}
