import { useXoRoutes } from '@/shared/remote-resources/use-xo-routes.ts'
import { computed } from 'vue'

export function useXo5ProxiesRoute() {
  const { buildXo5Route } = useXoRoutes()

  const xo5ProxiesHref = computed(() => buildXo5Route('/proxies'))

  return { xo5ProxiesHref }
}
