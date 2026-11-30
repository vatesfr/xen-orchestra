import { defineModuleMock } from '@/test/spy-on-module.ts'

// Replaces the module in every test of the file: call it at the top level of the test file. The XO 5 routes are
// fetched, an XO 5 link reads `https://xo5.example.com/#<path>`
export const mockXoRoutes = defineModuleMock(
  () => import('@/shared/remote-resources/use-xo-routes.ts'),
  'useXoRoutes',
  () => ({ buildXo5Route: (path: string) => `https://xo5.example.com/#${path}` })
)
