import { defineMockState } from '@/test/shared-mocks.ts'
import { defineModuleMock } from '@/test/spy-on-module.ts'

// Shared state of the mocked route query: a test sets the query value it needs. Every `useRouteQuery` call answers
// this one query, whatever its name
export const routeQueryMock = defineMockState(() => ({ query: '' }))

// Replaces the module in every test of the file: call it at the top level of the test file
export const mockRouteQuery = defineModuleMock(
  () => import('@core/composables/route-query.composable.ts'),
  'useRouteQuery',
  () => routeQueryMock.query
)
