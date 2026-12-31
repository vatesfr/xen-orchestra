import type { FrontXoTask } from '@/modules/task/remote-resources/use-xo-task-collection.ts'
import { convertXoTaskToCore } from '@/modules/task/utils/convert-xo-task-to-core.util.ts'
import { createTask } from '@/test/create-task.ts'

const VM_LINK = { text: 'My VM', icon: 'object:vm', to: '/vm/vm-1' } as const

function resolveFromName({ name }: FrontXoTask['properties']) {
  return name === 'start VM' ? { nameParts: [{ text: 'start ' }, { text: 'VM' }], object: VM_LINK } : {}
}

describe('convertXoTaskToCore', () => {
  it('takes the name parts and the object the name resolver gives', () => {
    const task = convertXoTaskToCore(createTask({ properties: { name: 'start VM' } }), {
      nameResolver: resolveFromName,
    })

    expect(task).toMatchObject({ nameParts: [{ text: 'start ' }, { text: 'VM' }], object: VM_LINK })
  })

  it('leaves out the name parts and the object when the name resolver gives none', () => {
    const task = convertXoTaskToCore(createTask({ properties: { name: 'backup' } }), { nameResolver: resolveFromName })

    expect(task).not.toHaveProperty('nameParts')
    expect(task).not.toHaveProperty('object')
  })

  it('resolves the name of the subtasks too', () => {
    const parent = createTask({
      properties: { name: 'backup' },
      tasks: [createTask({ properties: { name: 'start VM' } })],
    })

    expect(convertXoTaskToCore(parent, { nameResolver: resolveFromName }).subtasks?.[0].object).toEqual(VM_LINK)
  })
})
