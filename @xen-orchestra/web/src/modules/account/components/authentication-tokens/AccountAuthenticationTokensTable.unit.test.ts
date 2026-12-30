import AccountAuthenticationTokensTable from '@/modules/account/components/authentication-tokens/AccountAuthenticationTokensTable.vue'
import { useAuthenticationTokenForget } from '@/modules/account/composables/use-authentication-token-forget.composable.ts'
import { useXoUserAuthenticationTokensCollection } from '@/modules/user/remote-resources/use-xo-user-authentication-tokens-collection.ts'
import { createAuthenticationToken } from '@/test/create-authentication-token.ts'
import { createJobStub, toJobComposableResult } from '@/test/create-job-result.ts'
import { createUser } from '@/test/create-user.ts'
import { findStateHeroTypes } from '@/test/find-state-hero-types.ts'
import { findTableColumn } from '@/test/find-table-cells.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import { mockedExport } from '@/test/spy-on-module.ts'
import type { LeafActionItem } from '@core/components/menu/VtsActionsMenu.vue'
import VtsActionCell from '@core/components/table/cells/VtsActionCell.vue'
import type { XoAuthenticationToken } from '@vates/types'
import { mount } from '@vue/test-utils'
import { ref, toValue } from 'vue'

const useTokensCollection = mockedExport(useXoUserAuthenticationTokensCollection)

const forgetJob = createJobStub(useAuthenticationTokenForget, result =>
  toJobComposableResult(result, 'forgetAuthenticationTokens', 'isForgettingAuthenticationTokens')
)

function setTokens(tokens: XoAuthenticationToken[], { isReady = true, hasError = false } = {}) {
  useTokensCollection.mockReturnValue({
    userAuthenticationTokens: ref(tokens),
    areUserAuthenticationTokensReady: ref(isReady),
    areUserAuthenticationTokensFetchError: ref(hasError),
  } as unknown as ReturnType<typeof useXoUserAuthenticationTokensCollection>)
}

function clearTokenCookie() {
  document.cookie = 'token=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/'
}

const token = createAuthenticationToken({
  id: 'abcdefgh' as XoAuthenticationToken['id'],
  description: 'Backup script',
  last_uses: { '10.0.0.1': { timestamp: 1_000 }, '10.0.0.2': { timestamp: 2_000 } },
})

beforeEach(() => {
  clearTokenCookie()
  forgetJob.reset()
  setTokens([token])
})

afterEach(clearTokenCookie)

function mountTable() {
  return mount(AccountAuthenticationTokensTable, {
    props: { user: createUser() },
    global: createGlobalTestConfig(),
  })
}

function findForgetAction() {
  const actions = mountTable().getComponent(VtsActionCell).props('actions') as LeafActionItem[]

  return actions.find(action => action.label === t('action:forget'))
}

it.each([
  ['busy', { isReady: false }],
  ['error', { hasError: true }],
])('shows the %s state', (type, state) => {
  setTokens([], state)

  expect(findStateHeroTypes(mountTable())).toEqual([type])
})

it('tells when the user has no token', () => {
  setTokens([])

  expect(mountTable().text()).toContain(t('no-authentication-token-detected'))
})

it('only shows the start of the token', () => {
  expect(findTableColumn(mountTable(), t('token'))).toEqual(['abcde…'])
})

it('shows the IP address of the last use', () => {
  expect(findTableColumn(mountTable(), t('ip-address'))).toEqual(['10.0.0.2'])
})

it('shows no IP address for a token never used', () => {
  setTokens([createAuthenticationToken()])

  expect(findTableColumn(mountTable(), t('ip-address'))).toEqual([''])
})

it('tells which token is the one of the current session', () => {
  document.cookie = `token=${token.id}; path=/`
  setTokens([token, createAuthenticationToken({ description: 'Other' })])

  expect(findTableColumn(mountTable(), t('description'))).toEqual([
    t('description-current-session', { description: 'Backup script' }),
    'Other',
  ])
})

it('offers to copy, edit then forget the token in its row', () => {
  const actions = mountTable().getComponent(VtsActionCell).props('actions') as LeafActionItem[]

  expect(actions.map(action => action.label)).toEqual([
    t('action:copy-token'),
    t('action:edit-description'),
    t('action:forget'),
  ])
})

it('forgets the token of the row', () => {
  findForgetAction()?.onClick?.()

  const [tokens] = forgetJob.use.mock.lastCall ?? []

  expect(toValue(tokens)).toEqual([token])
  expect(forgetJob.run).toHaveBeenCalledOnce()
})

it('disables the forgetting and gives the reason when the token cannot be forgotten', () => {
  forgetJob.setState({ canRun: false, isRunning: true, errorMessage: 'In progress' })

  expect(findForgetAction()).toMatchObject({ disabled: true, busy: true, hint: 'In progress' })
})
