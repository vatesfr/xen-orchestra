import VtsTaskName from '@core/components/task/VtsTaskName.vue'
import UiLink from '@core/components/ui/link/UiLink.vue'
import type { Task } from '@core/components/ui/task-item/UiTaskItem.vue'
import { createGlobalTestConfig } from '@core-test/create-global-test-config.ts'
import { findLinks } from '@core-test/find-links.ts'
import { mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'

const TASK_LINK = '/tasks?id=task-1'

const VM_OBJECT = { text: 'My VM', icon: 'object:vm', to: '/vm/vm-1' } satisfies NonNullable<Task['object']>

function createCatchAllRouter() {
  return createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/:path(.*)*', component: { render: () => null } }],
  })
}

function mountName(task: Pick<Task, 'name' | 'nameParts' | 'object' | 'to'>) {
  return mount(VtsTaskName, {
    props: { task, size: 'small' },
    global: createGlobalTestConfig({ router: createCatchAllRouter() }),
  })
}

// Only the parts a user can click
function findShownLinks(wrapper: ReturnType<typeof mountName>) {
  return findLinks(wrapper).filter(([, href]) => href !== undefined)
}

describe('with a link to the task', () => {
  it('links the name to the task and the object to its own page, apart', () => {
    const wrapper = mountName({ name: 'REST API: start VM', object: VM_OBJECT, to: TASK_LINK })

    expect(findShownLinks(wrapper)).toEqual([
      ['REST API: start VM', TASK_LINK],
      ['My VM', '/vm/vm-1'],
    ])
  })

  it('shows the icon of the object on its link', () => {
    const wrapper = mountName({ name: 'REST API: start VM', object: VM_OBJECT, to: TASK_LINK })

    const objectLink = wrapper.findAllComponents(UiLink).find(link => link.text() === 'My VM')

    expect(objectLink?.props('icon')).toBe('object:vm')
  })

  it('does not link to the task an object that has no link of its own', () => {
    const wrapper = mountName({
      name: 'Rolling pool update',
      object: { text: 'Saved pool', icon: 'object:pool' },
      to: TASK_LINK,
    })

    expect(findShownLinks(wrapper)).toEqual([['Rolling pool update', TASK_LINK]])
  })

  it('links the whole name to the task when it has no parts', () => {
    expect(findShownLinks(mountName({ name: 'backup run', to: TASK_LINK }))).toEqual([['backup run', TASK_LINK]])
  })

  it('links the text of the name parts to the task and the objects they name to their own page', () => {
    const wrapper = mountName({
      nameParts: [{ text: 'migrate ' }, VM_OBJECT, { text: ' to' }],
      object: { text: 'My host', icon: 'object:host', to: '/host/host-1' },
      to: TASK_LINK,
    })

    expect(findShownLinks(wrapper)).toEqual([
      ['migrate', TASK_LINK],
      ['My VM', '/vm/vm-1'],
      ['to', TASK_LINK],
      ['My host', '/host/host-1'],
    ])
  })
})

describe('without a link to the task', () => {
  it('links only the object', () => {
    const wrapper = mountName({ name: 'REST API: start VM', object: VM_OBJECT })

    expect(findShownLinks(wrapper)).toEqual([['My VM', '/vm/vm-1']])
  })

  it('shows the name as text when it has no parts', () => {
    const wrapper = mountName({ name: 'backup run' })

    expect(wrapper.text()).toBe('backup run')
    expect(findShownLinks(wrapper)).toEqual([])
  })
})
