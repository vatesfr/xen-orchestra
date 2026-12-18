import TaskQuickInfosCard from '@/modules/task/components/list/panel/cards/TaskQuickInfosCard.vue'
import type { FrontXoTask } from '@/modules/task/remote-resources/use-xo-task-collection.ts'
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { createTask } from '@/test/create-task.ts'
import { createVm } from '@/test/create-vm.ts'
import { findCardCopiedValues, findCardRowLabels, getCardRowLink, findCardRows } from '@/test/find-rendered-values.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import { mockXoCollections, xoCollectionsMock } from '@/test/mock-xo-collections.ts'
import { mockXoServerCollection, serverCollectionMock } from '@/test/mock-xo-server-collection.ts'
import { mockXoUser, userResourceMock } from '@/test/mock-xo-user.ts'
import { mockXoVmCollection, vmCollectionMock } from '@/test/mock-xo-vm-collection.ts'
import UiLink from '@core/components/ui/link/UiLink.vue'
import UiPanelCardTitle from '@core/components/ui/panel-card-title/UiPanelCardTitle.vue'
import { objectIcon } from '@core/icons'
import { mount } from '@vue/test-utils'

const VM_ID = '11111111-1111-1111-1111-111111111111'
const UNKNOWN_ID = '55555555-5555-5555-5555-555555555555'

mockXoVmCollection()

mockXoCollections('host', 'pool', 'sr')

mockXoServerCollection()

mockXoUser()

beforeEach(() => {
  vmCollectionMock.reset()
  xoCollectionsMock.reset()
  serverCollectionMock.reset()
  userResourceMock.reset()

  vmCollectionMock.vms.value = [createVm({ id: VM_ID as FrontXoVm['id'], name_label: 'My VM' })]
})

function mountCard(properties: FrontXoTask['properties']) {
  return mount(TaskQuickInfosCard, {
    props: { task: createTask({ properties }) },
    global: createGlobalTestConfig(),
  })
}

function findTitleLinks(wrapper: ReturnType<typeof mountCard>) {
  return wrapper
    .getComponent(UiPanelCardTitle)
    .findAllComponents(UiLink)
    .map(link => [link.text(), link.attributes('href'), link.props('icon')])
}

function findObjectLink(wrapper: ReturnType<typeof mountCard>) {
  const link = getCardRowLink(wrapper, t('object'))

  return [link.text(), link.attributes('href'), link.props('icon')]
}

describe('object', () => {
  it('comes first, as a link with the icon of its type, followed by its ID', () => {
    const wrapper = mountCard({ name: 'REST API: start VM', objectId: VM_ID })

    expect(findCardRows(wrapper).slice(0, 2)).toEqual([
      [t('object'), 'My VM'],
      [t('object-id'), VM_ID],
    ])
    expect(findObjectLink(wrapper)).toEqual(['My VM', `/vm/${VM_ID}/dashboard`, objectIcon('vm', 'running')])
  })

  it('offers to copy the name of the object and its ID', () => {
    expect(findCardCopiedValues(mountCard({ name: 'REST API: start VM', objectId: VM_ID }))).toEqual(['My VM', VM_ID])
  })

  it.each([
    ['a backup task', { name: 'backup VM', type: 'VM', id: VM_ID }],
    ['an API call', { name: 'vm.start', method: 'vm.start', params: { id: VM_ID } }],
  ])('shows the object of %s, followed by its ID', (_, properties) => {
    expect(findCardRows(mountCard(properties)).slice(0, 2)).toEqual([
      [t('object'), 'My VM'],
      [t('object-id'), VM_ID],
    ])
  })

  it('shows the name saved in the task, without a link, for an object no longer in XO', () => {
    const wrapper = mountCard({ name: 'Rolling pool update', objectId: UNKNOWN_ID, poolName: 'Saved pool' })

    expect(findCardRows(wrapper).slice(0, 2)).toEqual([
      [t('object'), 'Saved pool'],
      [t('object-id'), UNKNOWN_ID],
    ])
    expect(findObjectLink(wrapper)).toEqual(['Saved pool', undefined, 'object:pool'])
  })

  it('shows Unknown, without a link nor a copy, for an object no longer in XO', () => {
    const wrapper = mountCard({ name: 'REST API: hard shutdown VM', objectId: UNKNOWN_ID, objectType: 'VM' })

    expect(findCardRows(wrapper).slice(0, 2)).toEqual([
      [t('object'), t('unknown')],
      [t('object-id'), UNKNOWN_ID],
    ])
    expect(findObjectLink(wrapper)).toEqual([t('unknown'), undefined, objectIcon('vm', 'unknown')])
    expect(findCardCopiedValues(wrapper)).toEqual([UNKNOWN_ID])
  })

  it('shows only the ID of an object no longer in XO whose type is not given', () => {
    const wrapper = mountCard({ name: 'REST API: start VM', objectId: UNKNOWN_ID })

    expect(findCardRows(wrapper)[0]).toEqual([t('object-id'), UNKNOWN_ID])
    expect(findCardRowLabels(wrapper)).not.toContain(t('object'))
  })

  it('is not shown for a task without an object', () => {
    const labels = findCardRowLabels(mountCard({ name: 'XO user authentication' }))

    expect(labels).not.toContain(t('object'))
    expect(labels).not.toContain(t('object-id'))
  })
})

describe('title', () => {
  it('shows the name of the task without its object', () => {
    const wrapper = mountCard({ name: 'REST API: start VM', objectId: VM_ID })

    expect(wrapper.getComponent(UiPanelCardTitle).text()).toContain('REST API: start VM')
    expect(wrapper.getComponent(UiPanelCardTitle).text()).not.toContain('My VM')
  })

  it('links the objects whose UUID is in the name, with the icon of their type', () => {
    expect(findTitleLinks(mountCard({ name: `migrate ${VM_ID}` }))).toEqual([
      ['My VM', `/vm/${VM_ID}/dashboard`, objectIcon('vm', 'running')],
    ])
  })
})
