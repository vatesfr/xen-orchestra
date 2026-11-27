import BulkEditBackupRepositoriesDrawer from '@/modules/backup-repository/components/drawer/BulkEditBackupRepositoriesDrawer.vue'
import BackupRepositoryDetailsStep from '@/modules/backup-repository/components/form/steps/BackupRepositoryDetailsStep.vue'
import BackupRepositoryGeneralStep from '@/modules/backup-repository/components/form/steps/BackupRepositoryGeneralStep.vue'
import type { BulkEditBackupRepositoryPayloads } from '@/modules/backup-repository/jobs/xo-backup-repository-bulk-edit.job.ts'
import type { FrontXoBackupRepository } from '@/modules/backup-repository/remote-resources/use-xo-backup-repository-collection.ts'
import FormCheckbox from '@/shared/components/form/FormCheckbox.vue'
import { createBr } from '@/test/create-br.ts'
import { findTitles } from '@/test/find-titles.ts'
import { t } from '@/test/i18n.ts'
import { proxyCollectionMock, mockXoProxyCollection } from '@/test/mock-xo-proxy-collection.ts'
import { mountSettled } from '@/test/mount-with-props.ts'
import { itDoesNotConfirm } from '@core-test/drawer.ts'
import { fillField, getFieldValue } from '@core-test/find-input-labels.ts'
import { submitForm } from '@core-test/submit-form.ts'
import { parse as parseBackupRepositoryUrl } from 'xo-remote-parser'

mockXoProxyCollection()

beforeEach(() => {
  proxyCollectionMock.reset()
})

const FIRST_NFS_BR = createBr({
  id: 'backup-repository-1' as FrontXoBackupRepository['id'],
  name: 'Nightly backups',
  url: 'nfs://192.168.1.10:2049:/exports/nightly',
})

const SECOND_NFS_BR = createBr({
  id: 'backup-repository-2' as FrontXoBackupRepository['id'],
  name: 'Weekly backups',
  url: 'nfs://192.168.1.10:2049:/exports/weekly',
})

const S3_BR = createBr({
  id: 'backup-repository-3' as FrontXoBackupRepository['id'],
  url: 's3+http://AKID:secret@minio.local:9000/bucket',
})

function mountDrawer(brs: FrontXoBackupRepository[] = [FIRST_NFS_BR, SECOND_NFS_BR]) {
  return mountSettled(BulkEditBackupRepositoriesDrawer, { brs }, { attachTo: document.body })
}

async function mountUnnamedDrawer() {
  const wrapper = await mountDrawer()
  await fillField(wrapper, t('name'), '')

  return wrapper
}

it('shows the number of edited repositories in its title', async () => {
  const wrapper = await mountDrawer()

  expect(wrapper.text()).toContain(t('action:edit-n-brs', { n: 2 }))
})

it('shows the general information without the encryption', async () => {
  const wrapper = await mountDrawer()

  expect(wrapper.findComponent(BackupRepositoryGeneralStep).exists()).toBe(true)
  expect(wrapper.findComponent(FormCheckbox).exists()).toBe(false)
})

it('shows the details of the repositories when they are of the same type', async () => {
  const wrapper = await mountDrawer()

  expect(wrapper.findComponent(BackupRepositoryDetailsStep).exists()).toBe(true)
  expect(findTitles(wrapper)).toEqual([t('general-information'), t('br-type-details', { type: t('nfs') })])
  expect(getFieldValue(wrapper, t('host-or-ip-address'))).toBe('192.168.1.10')
})

it('explains that the details cannot be edited for repositories of different types', async () => {
  const wrapper = await mountDrawer([FIRST_NFS_BR, S3_BR])

  expect(wrapper.findComponent(BackupRepositoryDetailsStep).exists()).toBe(false)
  expect(wrapper.get('.details-section .ui-alert').text()).toBe(t('multi-edit-brs-different-types'))
})

it('confirms with the payload of each repository when it is submitted', async () => {
  const wrapper = await mountDrawer()
  await fillField(wrapper, t('host-or-ip-address'), '192.168.1.20')

  await submitForm(wrapper)

  const [[payloads]] = wrapper.emitted('confirm') as [[BulkEditBackupRepositoryPayloads]]

  expect([...payloads.keys()]).toEqual([FIRST_NFS_BR.id, SECOND_NFS_BR.id])
  expect([...payloads.values()].map(payload => parseBackupRepositoryUrl(payload.url).host)).toEqual([
    '192.168.1.20',
    '192.168.1.20',
  ])
})

itDoesNotConfirm('does not confirm when it is submitted while invalid', mountUnnamedDrawer)
