import EditBackupRepositoryDrawer from '@/modules/backup-repository/components/drawer/EditBackupRepositoryDrawer.vue'
import BackupRepositoryDetailsStep from '@/modules/backup-repository/components/form/steps/BackupRepositoryDetailsStep.vue'
import BackupRepositoryGeneralStep from '@/modules/backup-repository/components/form/steps/BackupRepositoryGeneralStep.vue'
import type { FrontXoBackupRepository } from '@/modules/backup-repository/remote-resources/use-xo-backup-repository-collection.ts'
import { createBr } from '@/test/create-br.ts'
import { findTitles } from '@/test/find-titles.ts'
import { t } from '@/test/i18n.ts'
import { proxyCollectionMock, mockXoProxyCollection } from '@/test/mock-xo-proxy-collection.ts'
import { mountSettled } from '@/test/mount-with-props.ts'
import { findDrawerButtonLabels, itCancelsFromCancelButton, itDoesNotConfirm } from '@core-test/drawer.ts'
import { fillField, getFieldValue } from '@core-test/find-input-labels.ts'
import { submitForm } from '@core-test/submit-form.ts'
import { parse as parseBackupRepositoryUrl } from 'xo-remote-parser'

mockXoProxyCollection()

beforeEach(() => {
  proxyCollectionMock.reset()
})

const NFS_BR = createBr({ name: 'Nightly backups', url: 'nfs://192.168.1.10:2049:/exports/backups' })

function mountDrawer(br: FrontXoBackupRepository = NFS_BR) {
  return mountSettled(EditBackupRepositoryDrawer, { br }, { attachTo: document.body })
}

async function mountUnnamedDrawer() {
  const wrapper = await mountDrawer()
  await fillField(wrapper, t('name'), '')

  return wrapper
}

it('shows the general information and the details of the repository type together', async () => {
  const wrapper = await mountDrawer()

  expect(wrapper.findComponent(BackupRepositoryGeneralStep).exists()).toBe(true)
  expect(wrapper.findComponent(BackupRepositoryDetailsStep).exists()).toBe(true)
  expect(findTitles(wrapper)).toEqual([
    t('general-information'),
    t('options'),
    t('br-type-details', { type: t('nfs') }),
  ])
})

it('fills the fields from the repository', async () => {
  const wrapper = await mountDrawer()

  expect(getFieldValue(wrapper, t('name'))).toBe('Nightly backups')
  expect(getFieldValue(wrapper, t('host-or-ip-address'))).toBe('192.168.1.10')
})

it('offers to cancel or to save', async () => {
  const wrapper = await mountDrawer()

  expect(findDrawerButtonLabels(wrapper)).toEqual([t('cancel'), t('action:save')])
})

itCancelsFromCancelButton(mountDrawer)

it('confirms with the edited repository when it is submitted', async () => {
  const wrapper = await mountDrawer()
  await fillField(wrapper, t('name'), 'Weekly backups')
  await fillField(wrapper, t('host-or-ip-address'), '192.168.1.20')

  await submitForm(wrapper)

  const [[payload]] = wrapper.emitted('confirm') as [[{ name: string; url: string }]]

  expect(payload.name).toBe('Weekly backups')
  expect(parseBackupRepositoryUrl(payload.url)).toMatchObject({ host: '192.168.1.20' })
})

itDoesNotConfirm('does not confirm when it is submitted while invalid', mountUnnamedDrawer)
