import VtsTaskItem from '@core/components/task/VtsTaskItem.vue'
import VtsTaskList from '@core/components/task/VtsTaskList.vue'
import type { Task } from '@core/components/ui/task-item/UiTaskItem.vue'
import { createGlobalTestConfig } from '@core-test/create-global-test-config.ts'
import { createTaskItem } from '@core-test/create-task-item.ts'
import { notifyResize, stubResizeObserver } from '@core-test/resize-observer.ts'
import { flushPromises, mount } from '@vue/test-utils'
import type { Window as HappyDomWindow } from 'happy-dom'
import { sum } from 'lodash-es'
import { nextTick } from 'vue'

// root > child > grandchild, and other > other-child
function createTasks(rootOverrides: Partial<Task> = {}, childOverrides: Partial<Task> = {}) {
  return [
    createTaskItem({
      id: 'root',
      subtasks: [createTaskItem({ id: 'child', subtasks: [createTaskItem({ id: 'grandchild' })], ...childOverrides })],
      ...rootOverrides,
    }),
    createTaskItem({ id: 'other', subtasks: [createTaskItem({ id: 'other-child' })] }),
  ]
}

function mountTaskList(props: { selectedTaskId?: string; autoCollapseCompleted?: boolean; expandAll?: boolean } = {}) {
  return mount(VtsTaskList, { props: { tasks: createTasks(), ...props }, global: createGlobalTestConfig() })
}

type TaskListWrapper = ReturnType<typeof mountTaskList>

// The subtasks of a collapsed task are not rendered
function getShownTaskIds(wrapper: TaskListWrapper) {
  return wrapper.findAllComponents(VtsTaskItem).map(item => item.props('task').id)
}

async function toggleTask(wrapper: TaskListWrapper, id: string) {
  const item = wrapper.findAllComponents(VtsTaskItem).find(candidate => candidate.props('task').id === id)

  if (item === undefined) {
    throw new Error(`Task "${id}" not shown`)
  }

  await item.get('.toggle').trigger('click')
}

it('shows only the top-level tasks by default', () => {
  expect(getShownTaskIds(mountTaskList())).toEqual(['root', 'other'])
})

it('shows the subtasks of a task once expanded', async () => {
  const wrapper = mountTaskList()

  await toggleTask(wrapper, 'root')

  expect(getShownTaskIds(wrapper)).toEqual(['root', 'child', 'other'])
})

it('keeps the subtasks expanded when their task is collapsed then expanded again', async () => {
  const wrapper = mountTaskList()

  await toggleTask(wrapper, 'root')
  await toggleTask(wrapper, 'child')
  await toggleTask(wrapper, 'root')
  await toggleTask(wrapper, 'root')

  expect(getShownTaskIds(wrapper)).toEqual(['root', 'child', 'grandchild', 'other'])
})

describe('expandAll', () => {
  it('expands every task', () => {
    expect(getShownTaskIds(mountTaskList({ expandAll: true }))).toEqual([
      'root',
      'child',
      'grandchild',
      'other',
      'other-child',
    ])
  })

  it('expands the tasks added while on', async () => {
    const wrapper = mountTaskList({ expandAll: true })

    await wrapper.setProps({
      tasks: [...createTasks(), createTaskItem({ id: 'new', subtasks: [createTaskItem({ id: 'new-child' })] })],
    })

    expect(getShownTaskIds(wrapper)).toContain('new-child')
  })

  it('collapses back the tasks it expanded when turned off', async () => {
    const wrapper = mountTaskList({ expandAll: true })

    await wrapper.setProps({ expandAll: false })

    expect(getShownTaskIds(wrapper)).toEqual(['root', 'other'])
  })

  it('keeps the tasks expanded before it was turned on', async () => {
    const wrapper = mountTaskList()

    await toggleTask(wrapper, 'root')
    await wrapper.setProps({ expandAll: true })
    await wrapper.setProps({ expandAll: false })

    expect(getShownTaskIds(wrapper)).toEqual(['root', 'child', 'other'])
  })

  it('expands back a task collapsed while on once turned off', async () => {
    const wrapper = mountTaskList()

    await toggleTask(wrapper, 'root')
    await wrapper.setProps({ expandAll: true })
    await toggleTask(wrapper, 'root')

    expect(getShownTaskIds(wrapper)).toEqual(['root', 'other', 'other-child'])

    await wrapper.setProps({ expandAll: false })

    expect(getShownTaskIds(wrapper)).toEqual(['root', 'child', 'other'])
  })

  it('expands every task again each time it is turned on', async () => {
    const wrapper = mountTaskList({ expandAll: true })

    await toggleTask(wrapper, 'root')
    await wrapper.setProps({ expandAll: false })
    await wrapper.setProps({ expandAll: true })

    expect(getShownTaskIds(wrapper)).toEqual(['root', 'child', 'grandchild', 'other', 'other-child'])
  })
})

describe('selectedTaskId', () => {
  it('expands the parents of the selected task', () => {
    expect(getShownTaskIds(mountTaskList({ selectedTaskId: 'grandchild' }))).toEqual([
      'root',
      'child',
      'grandchild',
      'other',
    ])
  })

  it('expands a parent collapsed by the user again when another of its subtasks is selected', async () => {
    const wrapper = mountTaskList({ selectedTaskId: 'grandchild' })

    await toggleTask(wrapper, 'root')
    await wrapper.setProps({ selectedTaskId: 'child' })

    expect(getShownTaskIds(wrapper)).toEqual(['root', 'child', 'grandchild', 'other'])
  })

  it('keeps a parent of the selected task collapsed by the user once its own parent is expanded again', async () => {
    const wrapper = mountTaskList({ selectedTaskId: 'grandchild' })

    await toggleTask(wrapper, 'child')
    await toggleTask(wrapper, 'root')
    await toggleTask(wrapper, 'root')

    expect(getShownTaskIds(wrapper)).toEqual(['root', 'child', 'other'])
  })

  it('keeps the parents of a task selected while expandAll is on expanded once it turns off', async () => {
    const wrapper = mountTaskList({ expandAll: true })

    await wrapper.setProps({ selectedTaskId: 'grandchild' })
    await wrapper.setProps({ expandAll: false })

    expect(getShownTaskIds(wrapper)).toEqual(['root', 'child', 'grandchild', 'other'])
  })

  it('expands a parent collapsed while expandAll is on again when one of its subtasks is selected', async () => {
    const wrapper = mountTaskList({ expandAll: true })

    await toggleTask(wrapper, 'root')
    await wrapper.setProps({ selectedTaskId: 'child' })

    expect(getShownTaskIds(wrapper)).toContain('child')
  })
})

describe('autoCollapseCompleted', () => {
  it('collapses a task when it completes', async () => {
    const wrapper = mountTaskList({ autoCollapseCompleted: true })

    await toggleTask(wrapper, 'root')
    await wrapper.setProps({ tasks: createTasks({ status: 'success', end: 100 }) })

    expect(getShownTaskIds(wrapper)).toEqual(['root', 'other'])
  })

  it('collapses a completed task only once, so it stays expanded when expanded again', async () => {
    const wrapper = mountTaskList({ autoCollapseCompleted: true })

    await wrapper.setProps({ tasks: createTasks({ status: 'success', end: 100 }) })
    await toggleTask(wrapper, 'root')
    await wrapper.setProps({ tasks: createTasks({ status: 'success', end: 100 }) })

    expect(getShownTaskIds(wrapper)).toEqual(['root', 'child', 'other'])
  })

  it('collapses a subtask that completes while its task is collapsed', async () => {
    const wrapper = mountTaskList({ autoCollapseCompleted: true })

    await toggleTask(wrapper, 'root')
    await toggleTask(wrapper, 'child')
    await toggleTask(wrapper, 'root')
    await wrapper.setProps({ tasks: createTasks({}, { status: 'success', end: 100 }) })
    await toggleTask(wrapper, 'root')

    expect(getShownTaskIds(wrapper)).toEqual(['root', 'child', 'other'])
  })

  it('collapses nothing while off', async () => {
    const wrapper = mountTaskList()

    await toggleTask(wrapper, 'root')
    await wrapper.setProps({ tasks: createTasks({ status: 'success', end: 100 }) })

    expect(getShownTaskIds(wrapper)).toEqual(['root', 'child', 'other'])
  })
})

describe('virtualization', () => {
  const VIEWPORT_HEIGHT = 500

  const LONGEST_LIST_RENDERED_WHOLE = 48

  let scrolledHeight = 0

  let listWidth = 0

  // A task takes one line, plus one per subtask shown, and a narrow list wraps every line on two
  function getHeight(element: Element) {
    if (element.hasAttribute('aria-hidden')) {
      return parseFloat((element as HTMLElement).style.height)
    }

    const lineCount = 1 + element.querySelectorAll('.vts-tree-item').length

    return lineCount * (listWidth < 600 ? 100 : 50)
  }

  function createTasksWithSubtask(count: number) {
    return Array.from({ length: count }, (_, index) =>
      createTaskItem({ id: `task ${index}`, subtasks: [createTaskItem({ id: `task ${index} subtask` })] })
    )
  }

  function createTasksWithNestedSubtask(subtaskOverrides: Partial<Task> = {}) {
    const tasks = createTasksWithSubtask(1000)
    tasks[0].subtasks = [
      createTaskItem({ id: 'subtask', subtasks: [createTaskItem({ id: 'nested subtask' })], ...subtaskOverrides }),
    ]

    return tasks
  }

  function getTaskIdsBetween(start: number, end: number) {
    return Array.from({ length: end - start }, (_, index) => `task ${start + index}`)
  }

  async function layOutList() {
    await nextTick()
    notifyResize()
    await flushPromises()
  }

  async function mountLongTaskList(props: { tasks: Task[]; expandAll?: boolean; autoCollapseCompleted?: boolean }) {
    const wrapper = mount(VtsTaskList, { props, global: createGlobalTestConfig(), attachTo: document.body })

    await layOutList()

    return wrapper
  }

  type LongTaskListWrapper = Awaited<ReturnType<typeof mountLongTaskList>>

  function getShownTopLevelTaskIds(wrapper: LongTaskListWrapper) {
    return wrapper
      .findAllComponents(VtsTaskItem)
      .filter(item => item.element.parentElement === wrapper.element)
      .map(item => item.props('task').id)
  }

  function getSpacerHeights(wrapper: LongTaskListWrapper) {
    return Array.from((wrapper.element as HTMLElement).children)
      .filter(child => child.hasAttribute('aria-hidden'))
      .map(spacer => (spacer as HTMLElement).style.height)
  }

  async function scrollTo(height: number) {
    scrolledHeight = height
    window.dispatchEvent(new Event('scroll'))

    await layOutList()
  }

  async function resizeListTo(width: number) {
    listWidth = width

    await layOutList()
  }

  beforeEach(() => {
    scrolledHeight = 0
    listWidth = 1000
    ;(window as unknown as HappyDomWindow).happyDOM.setViewport({ height: VIEWPORT_HEIGHT })
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      if (this.classList.contains('vts-task-list')) {
        return new DOMRect(0, -scrolledHeight, listWidth, sum(Array.from(this.children, getHeight)))
      }

      return new DOMRect(0, 0, listWidth, getHeight(this))
    })
    stubResizeObserver()
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('shows every task of a short list', async () => {
    const wrapper = await mountLongTaskList({ tasks: createTasksWithSubtask(LONGEST_LIST_RENDERED_WHOLE) })

    expect(getShownTopLevelTaskIds(wrapper)).toEqual(getTaskIdsBetween(0, LONGEST_LIST_RENDERED_WHOLE))
    expect(getSpacerHeights(wrapper)).toEqual([])
  })

  it('shows only the tasks on screen and a few after them, and keeps the height of the others', async () => {
    const wrapper = await mountLongTaskList({ tasks: createTasksWithSubtask(1000) })

    expect(getShownTopLevelTaskIds(wrapper)).toEqual(getTaskIdsBetween(0, 20))
    expect(getSpacerHeights(wrapper)).toEqual(['49000px'])
  })

  it('shows the tasks around the screen once scrolled', async () => {
    const wrapper = await mountLongTaskList({ tasks: createTasksWithSubtask(1000) })

    await scrollTo(2000)

    expect(getShownTopLevelTaskIds(wrapper)).toEqual(getTaskIdsBetween(30, 60))
    expect(getSpacerHeights(wrapper)).toEqual(['1500px', '47000px'])
  })

  it('keeps the height of an expanded task once scrolled away from it', async () => {
    const wrapper = await mountLongTaskList({ tasks: createTasksWithSubtask(1000) })

    await toggleTask(wrapper, 'task 0')
    await layOutList()
    await scrollTo(3000)

    expect(getShownTopLevelTaskIds(wrapper)).toEqual(getTaskIdsBetween(49, 79))
    expect(getSpacerHeights(wrapper)).toEqual(['2500px', '46050px'])
  })

  it('keeps a task expanded once scrolled back to it', async () => {
    const wrapper = await mountLongTaskList({ tasks: createTasksWithSubtask(1000) })

    await toggleTask(wrapper, 'task 0')
    await layOutList()
    await scrollTo(3000)
    await scrollTo(0)

    expect(getShownTaskIds(wrapper).slice(0, 3)).toEqual(['task 0', 'task 0 subtask', 'task 1'])
  })

  it('keeps a subtask expanded once scrolled back to its task', async () => {
    const wrapper = await mountLongTaskList({ tasks: createTasksWithNestedSubtask() })

    await toggleTask(wrapper, 'task 0')
    await toggleTask(wrapper, 'subtask')
    await layOutList()
    await scrollTo(3000)
    await scrollTo(0)

    expect(getShownTaskIds(wrapper).slice(0, 4)).toEqual(['task 0', 'subtask', 'nested subtask', 'task 1'])
  })

  it('collapses a subtask that completes while its task is scrolled away', async () => {
    const wrapper = await mountLongTaskList({ tasks: createTasksWithNestedSubtask(), autoCollapseCompleted: true })

    await toggleTask(wrapper, 'task 0')
    await toggleTask(wrapper, 'subtask')
    await layOutList()
    await scrollTo(3000)
    await wrapper.setProps({ tasks: createTasksWithNestedSubtask({ status: 'success', end: 100 }) })
    await scrollTo(0)

    expect(getShownTaskIds(wrapper).slice(0, 3)).toEqual(['task 0', 'subtask', 'task 1'])
  })

  it('estimates the height of the tasks not shown yet from the ones shown', async () => {
    const wrapper = await mountLongTaskList({ tasks: createTasksWithSubtask(1000), expandAll: true })

    expect(getShownTopLevelTaskIds(wrapper)).toEqual(getTaskIdsBetween(0, 15))
    expect(getSpacerHeights(wrapper)).toEqual(['98500px'])
  })

  it('measures only the tasks on screen again once the list width changes', async () => {
    const wrapper = await mountLongTaskList({ tasks: createTasksWithSubtask(1000) })

    await scrollTo(2000)
    await resizeListTo(400)

    expect(getShownTopLevelTaskIds(wrapper)).toEqual(getTaskIdsBetween(25, 50))
    expect(getSpacerHeights(wrapper)).toEqual(['1250px', '48000px'])
  })

  it('shows every subtask of a task', async () => {
    const subtasks = Array.from({ length: 60 }, (_, index) => createTaskItem({ id: `subtask ${index}` }))
    const wrapper = await mountLongTaskList({
      tasks: [createTaskItem({ id: 'task', subtasks })],
      expandAll: true,
    })

    expect(getShownTaskIds(wrapper)).toHaveLength(61)
  })
})
