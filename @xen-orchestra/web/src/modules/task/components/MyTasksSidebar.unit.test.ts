import MyTasksSidebar from '@/modules/task/components/MyTasksSidebar.vue'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import { mockXoTaskCollection, taskCollectionMock } from '@/test/mock-xo-task-collection.ts'
import VtsTaskList from '@core/components/task/VtsTaskList.vue'
import { SIDEBAR_TRANSITION_DURATION, useRightSidebarStore } from '@core/packages/sidebar'
import { createTaskItem } from '@core-test/create-task-item.ts'
import { findLink } from '@core-test/find-links.ts'
import { clickMenuItem, openMoreActions } from '@core-test/menu.ts'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'

mockXoTaskCollection()

const LAST_SEEN_AT = 200

beforeEach(() => {
  taskCollectionMock.reset()
  localStorage.setItem('my-tasks.last-seen-at', String(LAST_SEEN_AT))
  localStorage.setItem('sidebar.right.expanded', 'true')
})

afterEach(() => {
  vi.useRealTimers()
})

function mountSidebar() {
  return mount(MyTasksSidebar, { global: createGlobalTestConfig() })
}

function hasTaskList(wrapper: ReturnType<typeof mountSidebar>) {
  return wrapper.findComponent(VtsTaskList).exists()
}

async function toggleSidebar(value: boolean) {
  useRightSidebarStore().toggleExpand(value)
  await nextTick()
}

it('shows the link to all tasks next to the title', () => {
  const title = mountSidebar().get('.header .title')

  expect(title.text()).toBe(`${t('tasks:my-tasks')}${t('tasks:see-all')}`)
  expect(findLink(title)?.href).toBe('/tasks')
})

it('offers to mark all tasks as read', async () => {
  taskCollectionMock.lastDayTasks.value = [createTaskItem({ id: 'new', status: 'success', start: 300, end: 400 })]

  const wrapper = mountSidebar()
  const taskList = wrapper.getComponent(VtsTaskList)
  const [item] = await openMoreActions(wrapper)

  expect(item.text()).toBe(t('tasks:mark-all-as-read'))
  expect(taskList.props('unreadTaskIds')).toEqual(new Set(['new']))

  await clickMenuItem(item)

  expect(taskList.props('unreadTaskIds')).toEqual(new Set())
})

it('cannot mark all tasks as read when none is unread', async () => {
  const [item] = await openMoreActions(mountSidebar())

  expect(item.props('disabled')).toBe(true)
})

describe('task list rendering', () => {
  beforeEach(() => {
    taskCollectionMock.lastDayTasks.value = [createTaskItem({ id: 'task', status: 'success', start: 100, end: 150 })]
  })

  it('does not render the tasks while the sidebar is collapsed', async () => {
    localStorage.setItem('sidebar.right.expanded', 'false')

    const wrapper = mountSidebar()

    expect(hasTaskList(wrapper)).toBe(false)

    await toggleSidebar(true)

    expect(hasTaskList(wrapper)).toBe(true)
  })

  it('keeps rendering the tasks while the sidebar slides out', async () => {
    vi.useFakeTimers()

    const wrapper = mountSidebar()

    await toggleSidebar(false)
    vi.advanceTimersByTime(SIDEBAR_TRANSITION_DURATION - 1)
    await nextTick()

    expect(hasTaskList(wrapper)).toBe(true)

    vi.advanceTimersByTime(1)
    await nextTick()

    expect(hasTaskList(wrapper)).toBe(false)
  })

  it('keeps rendering the tasks when the sidebar expands again while sliding out', async () => {
    vi.useFakeTimers()

    const wrapper = mountSidebar()

    await toggleSidebar(false)
    await toggleSidebar(true)
    vi.advanceTimersByTime(SIDEBAR_TRANSITION_DURATION)
    await nextTick()

    expect(hasTaskList(wrapper)).toBe(true)
  })
})
