import UiButtonIcon from '@core/components/ui/button-icon/UiButtonIcon.vue'
import UiTaskItem, { type Task } from '@core/components/ui/task-item/UiTaskItem.vue'
import { createGlobalTestConfig } from '@core-test/create-global-test-config.ts'
import { createTaskItem } from '@core-test/create-task-item.ts'
import { t } from '@core-test/i18n.ts'
import { mount } from '@vue/test-utils'

function mountTaskItem({ task = {}, showAbort = true }: { task?: Partial<Task>; showAbort?: boolean } = {}) {
  return mount(UiTaskItem, {
    props: { task: createTaskItem({ abortable: true, ...task }), showAbort },
    global: createGlobalTestConfig(),
  })
}

type TaskItemWrapper = ReturnType<typeof mountTaskItem>

function findAbortButton(wrapper: TaskItemWrapper) {
  return wrapper.findAllComponents(UiButtonIcon).find(button => button.element.closest('.abort') !== null)
}

it('shows an enabled abort button on a pending abortable task', () => {
  const button = findAbortButton(mountTaskItem())

  expect(button?.attributes('aria-label')).toBe(t('action:abort-task'))
  expect(button?.props('disabled')).toBeFalsy()
})

it('disables the abort button and labels it as requested once the abort is requested', () => {
  const button = findAbortButton(mountTaskItem({ task: { abortRequested: true } }))

  expect(button?.attributes('aria-label')).toBe(t('task:abort-requested'))
  expect(button?.props('disabled')).toBe(true)
})

it('emits abort with the id of the task when the abort button is clicked', async () => {
  const wrapper = mountTaskItem()

  await findAbortButton(wrapper)?.trigger('click')

  expect(wrapper.emitted('abort')).toEqual([['task-1']])
})

it('keeps the abort column empty on a task that is not abortable', () => {
  const wrapper = mountTaskItem({ task: { abortable: false } })

  expect(wrapper.find('.abort').exists()).toBe(true)
  expect(findAbortButton(wrapper)).toBeUndefined()
})

it.each(['success', 'failure', 'interrupted'] as const)('keeps the abort column empty on a %s task', status => {
  const wrapper = mountTaskItem({ task: { status, end: 100 } })

  expect(wrapper.find('.abort').exists()).toBe(true)
  expect(findAbortButton(wrapper)).toBeUndefined()
})

it('has no abort column without showAbort', () => {
  const wrapper = mountTaskItem({ showAbort: false })

  expect(wrapper.find('.abort').exists()).toBe(false)
  expect(findAbortButton(wrapper)).toBeUndefined()
})
