import BackupArchiveHealthCheckDrawer from '@/modules/backup-archive/components/drawer/BackupArchiveHealthCheckDrawer.vue'
import type { FrontXoSr } from '@/modules/storage-repository/remote-resources/use-xo-sr-collection.ts'
import { createPrivilege } from '@/test/create-privilege.ts'
import { createSr } from '@/test/create-sr.ts'
import { cancelDrawer, submitDrawer } from '@/test/drawer.ts'
import { t } from '@/test/i18n.ts'
import { mockXoCollections, xoCollectionsMock } from '@/test/mock-xo-collections.ts'
import { currentUserMock } from '@/test/mock-xo-current-user.ts'
import { mountWithProps } from '@/test/mount-with-props.ts'
import { getInputWrapper } from '@core-test/find-input-labels.ts'
import { findSelectOptionLabels, openSelect, pickSelectOption } from '@core-test/select.ts'
import { flushPromises } from '@vue/test-utils'

mockXoCollections('pool', 'host', 'sr', 'pbd')

const SR = createSr({ id: 'sr-1' as FrontXoSr['id'], name_label: 'Local storage' })

const ISO_SR = createSr({ id: 'sr-iso' as FrontXoSr['id'], name_label: 'ISO library', content_type: 'iso' })

const EMPTY_SR = createSr({ id: 'sr-empty' as FrontXoSr['id'], name_label: 'Empty SR', size: 0 })

beforeEach(() => {
  xoCollectionsMock.reset()
  xoCollectionsMock.srs.value = [SR, ISO_SR, EMPTY_SR]
})

async function mountDrawer() {
  const wrapper = mountWithProps(BackupArchiveHealthCheckDrawer, {})
  await flushPromises()

  return wrapper
}

it('only offers the SRs a VM can be restored on', async () => {
  const wrapper = await mountDrawer()

  await openSelect(getInputWrapper(wrapper, t('health-check-sr')))

  expect(findSelectOptionLabels(wrapper)).toEqual([SR.name_label])
})

it('only offers the SRs the user is allowed to import a VM on', async () => {
  const OTHER_SR = createSr({ id: 'sr-other' as FrontXoSr['id'], name_label: 'Shared storage' })
  xoCollectionsMock.srs.value = [SR, OTHER_SR]
  currentUserMock.logInUser([createPrivilege({ resource: 'sr', action: 'import:vm', selector: `id:${OTHER_SR.id}` })])
  const wrapper = await mountDrawer()

  await openSelect(getInputWrapper(wrapper, t('health-check-sr')))

  expect(findSelectOptionLabels(wrapper)).toEqual([OTHER_SR.name_label])
})

describe('confirm', () => {
  it('does not confirm without SR, and tells it is missing', async () => {
    const wrapper = await mountDrawer()

    await submitDrawer(wrapper)

    expect(wrapper.emitted('confirm')).toBeUndefined()
    expect(getInputWrapper(wrapper, t('health-check-sr')).props('message')).toHaveLength(1)
  })

  it('confirms with the SR of the health check', async () => {
    const wrapper = await mountDrawer()
    await openSelect(getInputWrapper(wrapper, t('health-check-sr')))
    await pickSelectOption(wrapper, SR.name_label)

    await submitDrawer(wrapper)

    expect(wrapper.emitted('confirm')).toEqual([[SR.id]])
  })
})

it('cancels from the cancel button', async () => {
  const wrapper = await mountDrawer()

  await cancelDrawer(wrapper)

  expect(wrapper.emitted('cancel')).toHaveLength(1)
})
