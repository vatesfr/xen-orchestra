import AccountSshKeysTable from '@/modules/account/components/ssh-keys/AccountSshKeysTable.vue'
import { useSshKeyDelete } from '@/modules/account/composables/use-ssh-key-delete.composable.ts'
import type { SshKey } from '@/modules/account/types/ssh-key.type.ts'
import { createJobStub, toJobComposableResult } from '@/test/create-job-result.ts'
import { createUserWithSshKeys } from '@/test/create-user.ts'
import { findTableColumn } from '@/test/find-table-cells.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import type { LeafActionItem } from '@core/components/menu/VtsActionsMenu.vue'
import VtsActionCell from '@core/components/table/cells/VtsActionCell.vue'
import { mount } from '@vue/test-utils'
import { toValue } from 'vue'

const deleteJob = createJobStub(useSshKeyDelete, result =>
  toJobComposableResult(result, 'deleteSshKeys', 'isDeletingSshKeys')
)

beforeEach(() => {
  deleteJob.reset()
})

const laptopKey: SshKey = { title: 'Laptop', key: 'ssh-ed25519 AAAA laptop' }
const desktopKey: SshKey = { title: 'Desktop', key: 'ssh-ed25519 BBBB desktop' }

function mountTable(sshKeys: SshKey[] = [laptopKey]) {
  return mount(AccountSshKeysTable, {
    props: { user: createUserWithSshKeys(sshKeys) },
    global: createGlobalTestConfig(),
  })
}

function findDeleteAction() {
  const actions = mountTable().getComponent(VtsActionCell).props('actions') as LeafActionItem[]

  return actions.find(action => action.label === t('action:delete'))
}

it('tells when the user has no SSH key', () => {
  expect(mountTable([]).text()).toContain(t('no-ssh-key-detected'))
})

it('lists the SSH keys of the user', () => {
  const wrapper = mountTable([laptopKey, desktopKey])

  expect(findTableColumn(wrapper, t('title'))).toEqual(['Laptop', 'Desktop'])
  expect(findTableColumn(wrapper, t('key'))).toEqual([laptopKey.key, desktopKey.key])
})

it('offers to copy then delete the SSH key in its row', () => {
  const actions = mountTable().getComponent(VtsActionCell).props('actions') as LeafActionItem[]

  expect(actions.map(action => action.label)).toEqual([t('action:copy-key'), t('action:delete')])
})

it('deletes the SSH key of the row', () => {
  findDeleteAction()?.onClick?.()

  const [, sshKeys] = deleteJob.use.mock.lastCall ?? []

  expect(toValue(sshKeys)).toEqual([laptopKey])
  expect(deleteJob.run).toHaveBeenCalledOnce()
})

it('disables the deletion and gives the reason when the SSH key cannot be deleted', () => {
  deleteJob.setState({ canRun: false, isRunning: true, isRestricted: true, errorMessage: 'In progress' })

  expect(findDeleteAction()).toMatchObject({ disabled: true, busy: true, restricted: true, hint: 'In progress' })
})
