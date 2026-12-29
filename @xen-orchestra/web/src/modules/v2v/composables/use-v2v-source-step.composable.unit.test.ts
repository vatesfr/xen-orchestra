import { useV2vConnection } from '@/modules/v2v/composables/use-v2v-connection.composable.ts'
import { useV2vSourceStep } from '@/modules/v2v/composables/use-v2v-source-step.composable.ts'
import type { V2vRememberedConnection } from '@/modules/v2v/types/v2v-remembered-connection.type.ts'
import { getV2vSourceId } from '@/modules/v2v/utils/v2v-source.util.ts'
import {
  createV2vConnection,
  createV2vHypervConnection,
  createV2vHypervRememberedConnection,
  createV2vRememberedConnection,
} from '@/test/create-v2v-connection.ts'
import { createV2vHypervInventory, createV2vInventory } from '@/test/create-v2v-inventory.ts'
import { createV2vWizardRouter, findV2vRouteQuery } from '@/test/create-v2v-wizard-router.ts'
import { hasRequested } from '@/test/fetch-requests.ts'
import { fillV2vConnectionForm } from '@/test/fill-v2v-connection-form.ts'
import { invalidCredentialsMessage } from '@/test/form-messages.ts'
import { deleteModalMock, mockDeleteModal } from '@/test/mock-delete-modal.ts'
import { v2vStatusMock, mockXoV2vStatus } from '@/test/mock-xo-v2v-status.ts'
import { mountComposableWithI18n } from '@/test/mount-composable.ts'
import { NOW } from '@/test/now.ts'
import { silenceConsoleError } from '@/test/silence-console-error.ts'
import { SERVER_ERROR_MESSAGE, stubFetchResponse, stubFetchServerError } from '@/test/stub-fetch-response.ts'
import { stubV2vInvalidCredentialsResponse } from '@/test/stub-v2v-invalid-credentials-response.ts'
import { v2vConnectionProvide } from '@/test/v2v-connection-provide.ts'
import { seedV2vRememberedConnections } from '@/test/v2v-remembered-connections-storage.ts'
import { V2V_PLATFORM, type XoV2vConnection } from '@vates/types'
import { flushPromises } from '@vue/test-utils'
import { omit } from 'lodash-es'

mockXoV2vStatus()

mockDeleteModal()

beforeEach(() => {
  v2vStatusMock.reset()
  deleteModalMock.reset()
  vi.useFakeTimers({ now: NOW, toFake: ['Date'] })
})

afterEach(() => {
  vi.useRealTimers()
})

async function mountSourceStep(rememberedConnections?: V2vRememberedConnection[]) {
  if (rememberedConnections !== undefined) {
    seedV2vRememberedConnections(rememberedConnections)
  }

  const router = await createV2vWizardRouter('source')

  const result = mountComposableWithI18n(() => ({ ...useV2vSourceStep(), context: useV2vConnection() }), {
    router,
    provide: v2vConnectionProvide(),
  })

  return { result, router }
}

type SourceStep = Awaited<ReturnType<typeof mountSourceStep>>['result']

async function submitConnection(result: SourceStep, connection: XoV2vConnection = createV2vConnection()) {
  fillV2vConnectionForm(result.form, connection)
  await result.submit()
  await flushPromises()
}

const PREREQUISITE_ERROR = { state: 'error', error: 'not installed' } as const

async function submitHypervConnection(result: SourceStep, connection: XoV2vConnection = createV2vHypervConnection()) {
  result.form.platform = V2V_PLATFORM.HYPERV
  await submitConnection(result, connection)
}

function withAndWithoutPassword(connection: V2vRememberedConnection): [string, V2vRememberedConnection][] {
  return [
    ['one', connection],
    ['none', omit(connection, 'password')],
  ]
}

describe('submit', () => {
  it('does not connect while the form is invalid', async () => {
    const fetchMock = stubFetchResponse(200, createV2vInventory())
    const { result, router } = await mountSourceStep()

    await result.submit()

    expect(fetchMock).not.toHaveBeenCalled()
    expect(findV2vRouteQuery(router).step).toBe('source')
  })

  it('does not connect while the prerequisites are not met', async () => {
    v2vStatusMock.prerequisites.value[V2V_PLATFORM.VMWARE] = PREREQUISITE_ERROR
    const fetchMock = stubFetchResponse(200, createV2vInventory())
    const { result } = await mountSourceStep()

    await submitConnection(result)

    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('keeps the connection and its inventory, then opens the destination step', async () => {
    const inventory = createV2vInventory()
    stubFetchResponse(200, inventory)
    const { result, router } = await mountSourceStep()
    const connection = createV2vConnection()

    await submitConnection(result, connection)

    expect(result.context.platform.value).toBe(V2V_PLATFORM.VMWARE)
    expect(result.context.connection.value).toEqual(connection)
    expect(result.context.inventory.value).toEqual(inventory)
    expect(findV2vRouteQuery(router).step).toBe('destination')
  })

  it('asks the inventory of a Hyper-V host on its platform, and keeps that platform with the connection', async () => {
    const inventory = createV2vHypervInventory()
    stubFetchResponse(200, inventory)
    const { result, router } = await mountSourceStep()
    const connection = createV2vHypervConnection()

    await submitHypervConnection(result, connection)

    expect(hasRequested('POST', 'v2v/inventory', { platform: V2V_PLATFORM.HYPERV, connection })).toBe(true)
    expect(result.context.platform.value).toBe(V2V_PLATFORM.HYPERV)
    expect(result.context.connection.value).toEqual(connection)
    expect(result.context.inventory.value).toEqual(inventory)
    expect(findV2vRouteQuery(router).step).toBe('destination')
  })

  it('remembers a Hyper-V connection with its platform, identified by its address', async () => {
    const inventory = createV2vHypervInventory()
    stubFetchResponse(200, inventory)
    const { result } = await mountSourceStep()
    const connection = createV2vHypervConnection()
    result.form.formData.remember = true

    await submitHypervConnection(result, connection)

    expect(result.rememberedConnections).toEqual([
      {
        ...connection,
        platform: V2V_PLATFORM.HYPERV,
        product: inventory.product,
        version: inventory.version,
        sourceId: `${connection.host}:${connection.port}`,
        vmCount: inventory.vms.length,
        lastUsedAt: NOW,
      },
    ])
  })

  it('remembers the connection with what the inventory told about the source when asked to', async () => {
    const inventory = createV2vInventory()
    stubFetchResponse(200, inventory)
    const { result } = await mountSourceStep()
    const connection = createV2vConnection()
    result.form.formData.remember = true

    await submitConnection(result, connection)

    expect(result.rememberedConnections).toEqual([
      {
        ...connection,
        platform: V2V_PLATFORM.VMWARE,
        product: inventory.product,
        version: inventory.version,
        sourceId: getV2vSourceId(connection, inventory.instanceUuid),
        vmCount: inventory.vms.length,
        lastUsedAt: NOW,
      },
    ])
  })

  it('does not remember a new connection otherwise', async () => {
    stubFetchResponse(200, createV2vInventory())
    const { result } = await mountSourceStep()

    await submitConnection(result)

    expect(result.rememberedConnections).toEqual([])
  })

  it.each(withAndWithoutPassword(createV2vRememberedConnection({ lastUsedAt: 1, vmCount: 1 })))(
    'refreshes an already remembered connection without its password when "remember" is unticked (it had %s)',
    async (_password, remembered) => {
      const inventory = createV2vInventory()
      stubFetchResponse(200, inventory)
      const { result } = await mountSourceStep([remembered])

      await submitConnection(result)

      expect(result.rememberedConnections).toHaveLength(1)
      expect(result.rememberedConnections[0]).toMatchObject({ vmCount: inventory.vms.length, lastUsedAt: NOW })
      expect(result.rememberedConnections[0]).not.toHaveProperty('password')
    }
  )

  it('reports invalid credentials on the form and stays on the source step', async () => {
    stubV2vInvalidCredentialsResponse()
    const { result, router } = await mountSourceStep()

    await submitConnection(result)

    expect(result.form.usernameInputBindings.error).toEqual(invalidCredentialsMessage())
    expect(result.form.passwordInputBindings.error).toEqual(invalidCredentialsMessage())
    expect(result.connectionError).toBeUndefined()
    expect(result.context.connection.value).toBeUndefined()
    expect(findV2vRouteQuery(router).step).toBe('source')
  })

  it('reports the login a Hyper-V host refused as the server explains it, not on the form', async () => {
    const explanation = 'the Hyper-V host refused the login: wrong user name or password, or account not allowed'
    stubV2vInvalidCredentialsResponse(explanation)
    const { result, router } = await mountSourceStep()

    await submitHypervConnection(result)

    expect(result.connectionError).toBe(explanation)
    expect(result.form.usernameInputBindings.error).toBeUndefined()
    expect(result.form.passwordInputBindings.error).toBeUndefined()
    expect(result.context.connection.value).toBeUndefined()
    expect(findV2vRouteQuery(router).step).toBe('source')
  })

  it('reports any other failure as a connection error', async () => {
    silenceConsoleError()
    stubFetchServerError()
    const { result, router } = await mountSourceStep()

    await submitConnection(result)

    expect(result.connectionError).toBe(SERVER_ERROR_MESSAGE)
    expect(findV2vRouteQuery(router).step).toBe('source')
  })

  it('is connecting while the inventory loads', async () => {
    const { result } = await mountSourceStep()
    fillV2vConnectionForm(result.form)

    // The default `fetch` stub never settles: awaiting the submission would hang the test
    void result.submit()
    await flushPromises()

    expect(result.isConnecting).toBe(true)
  })
})

describe('prerequisite', () => {
  it('is the one of the platform the form is on', async () => {
    v2vStatusMock.prerequisites.value[V2V_PLATFORM.HYPERV] = PREREQUISITE_ERROR
    const { result } = await mountSourceStep()

    expect([result.prerequisite, result.canConnect]).toEqual([{ state: 'ok' }, true])

    result.form.platform = V2V_PLATFORM.HYPERV

    expect([result.prerequisite, result.canConnect]).toEqual([PREREQUISITE_ERROR, false])
  })

  it('does not connect to a Hyper-V host while SMB shares cannot be mounted', async () => {
    v2vStatusMock.prerequisites.value[V2V_PLATFORM.HYPERV] = PREREQUISITE_ERROR
    const fetchMock = stubFetchResponse(200, createV2vHypervInventory())
    const { result } = await mountSourceStep()

    await submitHypervConnection(result)

    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('still connects to VMware then', async () => {
    v2vStatusMock.prerequisites.value[V2V_PLATFORM.HYPERV] = PREREQUISITE_ERROR
    stubFetchResponse(200, createV2vInventory())
    const { result, router } = await mountSourceStep()

    await submitConnection(result)

    expect(findV2vRouteQuery(router).step).toBe('destination')
  })
})

describe('connectablePlatforms', () => {
  it('lists every platform while their prerequisites are met', async () => {
    const { result } = await mountSourceStep()

    expect(result.connectablePlatforms).toEqual([V2V_PLATFORM.VMWARE, V2V_PLATFORM.HYPERV])
  })

  it('leaves out a platform whose prerequisite is not met, whatever the platform of the form', async () => {
    v2vStatusMock.prerequisites.value[V2V_PLATFORM.VMWARE] = PREREQUISITE_ERROR
    const { result } = await mountSourceStep()

    expect(result.connectablePlatforms).toEqual([V2V_PLATFORM.HYPERV])
  })
})

describe('connectRemembered', () => {
  it('connects to a remembered Hyper-V host on its platform, and keeps it remembered on it', async () => {
    stubFetchResponse(200, createV2vHypervInventory())
    const remembered = createV2vHypervRememberedConnection()
    const { result } = await mountSourceStep([remembered])

    await result.connectRemembered(remembered)
    await flushPromises()

    expect(result.context.platform.value).toBe(V2V_PLATFORM.HYPERV)
    expect(result.rememberedConnections.map(connection => connection.platform)).toEqual([V2V_PLATFORM.HYPERV])
  })

  it('connects at once with a remembered password', async () => {
    const inventory = createV2vInventory()
    stubFetchResponse(200, inventory)
    const remembered = createV2vRememberedConnection()
    const { result, router } = await mountSourceStep([remembered])

    await result.connectRemembered(remembered)
    await flushPromises()

    expect(result.context.inventory.value).toEqual(inventory)
    expect(findV2vRouteQuery(router).step).toBe('destination')
  })

  it('marks the remembered connection as just used', async () => {
    stubFetchResponse(200, createV2vInventory())
    const remembered = createV2vRememberedConnection({ lastUsedAt: 1 })
    const { result } = await mountSourceStep([remembered])

    await result.connectRemembered(remembered)
    await flushPromises()

    expect(result.rememberedConnections[0].lastUsedAt).toBe(NOW)
  })

  it('does not ask for the password when it was remembered', async () => {
    stubFetchResponse(200, createV2vInventory())
    const { result } = await mountSourceStep()

    expect(await result.connectRemembered(createV2vRememberedConnection())).toEqual({ isPasswordRequired: false })
  })

  it('fills the form and asks for the password when none was remembered', async () => {
    const fetchMock = stubFetchResponse(200, createV2vInventory())
    const remembered = omit(createV2vRememberedConnection(), 'password')
    const { result } = await mountSourceStep()

    const outcome = await result.connectRemembered(remembered)

    expect(fetchMock).not.toHaveBeenCalled()
    expect(result.form.formData).toMatchObject({ host: remembered.host, username: remembered.username, password: '' })
    expect(outcome).toEqual({ isPasswordRequired: true })
  })
})

describe('editRemembered', () => {
  it('fills the form without connecting', async () => {
    const fetchMock = stubFetchResponse(200, createV2vInventory())
    const remembered = createV2vRememberedConnection({ host: 'edited.lab' })
    const { result } = await mountSourceStep()

    result.editRemembered(remembered)

    expect(fetchMock).not.toHaveBeenCalled()
    expect(result.form.formData.host).toBe('edited.lab')
  })

  const EDITED = createV2vRememberedConnection({ host: 'edited.lab' })

  async function mountEditing(edited: V2vRememberedConnection, otherConnections: V2vRememberedConnection[] = []) {
    const { result } = await mountSourceStep([edited, ...otherConnections])
    result.editRemembered(edited)

    return result
  }

  async function connectEdited(edited: V2vRememberedConnection, connection: XoV2vConnection) {
    const result = await mountEditing(edited)
    await submitConnection(result, connection)

    return result
  }

  it.each([
    ['host', { host: 'renamed.lab' }],
    ['port', { host: EDITED.host, port: 8443 }],
    ['username', { host: EDITED.host, username: 'other@vsphere.local' }],
  ])('replaces the edited connection when its %s changed', async (_field, changes) => {
    stubFetchResponse(200, createV2vInventory())

    const result = await connectEdited(EDITED, createV2vConnection(changes))

    expect(result.rememberedConnections).toHaveLength(1)
    expect(result.rememberedConnections[0]).toMatchObject({ ...changes, password: EDITED.password })
  })

  it.each(withAndWithoutPassword(EDITED))(
    'keeps the edited connection remembered without its password when "remember" is unticked (it had %s)',
    async (_password, edited) => {
      stubFetchResponse(200, createV2vInventory())
      const result = await mountEditing(edited)
      result.form.formData.remember = false

      await submitConnection(result, createV2vConnection({ host: 'renamed.lab' }))

      expect(result.rememberedConnections).toHaveLength(1)
      expect(result.rememberedConnections[0].host).toBe('renamed.lab')
      expect(result.rememberedConnections[0]).not.toHaveProperty('password')
    }
  )

  it('updates the edited connection in place when its host, port and username did not change', async () => {
    stubFetchResponse(200, createV2vInventory())

    const result = await connectEdited(EDITED, createV2vConnection({ host: EDITED.host, password: 'new-secret' }))

    expect(result.rememberedConnections).toHaveLength(1)
    expect(result.rememberedConnections[0]).toMatchObject({ host: EDITED.host, password: 'new-secret' })
  })

  it('keeps the edited connection when the connection fails', async () => {
    stubV2vInvalidCredentialsResponse()

    const result = await connectEdited(EDITED, createV2vConnection({ host: 'renamed.lab' }))

    expect(result.rememberedConnections).toEqual([EDITED])
  })

  it('saves the connection as a new one when the edited connection was forgotten meanwhile', async () => {
    stubFetchResponse(200, createV2vInventory())
    deleteModalMock.answer('onConfirm')
    const result = await mountEditing(EDITED)

    await result.forgetRemembered(EDITED)
    await submitConnection(result, createV2vConnection({ host: 'renamed.lab' }))

    expect(result.rememberedConnections.map(connection => connection.host)).toEqual(['renamed.lab'])
  })

  it('stops editing once connected', async () => {
    stubFetchResponse(200, createV2vInventory())
    const result = await connectEdited(EDITED, createV2vConnection({ host: EDITED.host }))
    result.form.formData.remember = false

    await submitConnection(result, createV2vConnection({ host: 'other.lab' }))

    expect(result.rememberedConnections.map(connection => connection.host)).toEqual([EDITED.host])
  })

  it('stops editing on cancel', async () => {
    stubFetchResponse(200, createV2vInventory())
    const result = await mountEditing(EDITED)

    result.cancel()
    await submitConnection(result, createV2vConnection({ host: 'other.lab' }))

    expect(result.rememberedConnections).toEqual([EDITED])
  })

  it('stops editing when another remembered connection is connected', async () => {
    stubFetchResponse(200, createV2vInventory())
    const other = createV2vRememberedConnection({ host: 'other.lab', lastUsedAt: 1 })
    const result = await mountEditing(EDITED, [other])

    await result.connectRemembered(other)
    await flushPromises()

    expect(result.rememberedConnections.map(connection => connection.host).sort()).toEqual([EDITED.host, other.host])
  })
})

describe('forgetRemembered', () => {
  it('forgets the connection once confirmed', async () => {
    deleteModalMock.answer('onConfirm')
    const remembered = createV2vRememberedConnection()
    const { result } = await mountSourceStep([remembered])

    await result.forgetRemembered(remembered)

    expect(deleteModalMock.open).toHaveBeenCalledWith({
      props: { subject: remembered.host, confirmLabel: result.t('action:forget') },
    })
    expect(result.rememberedConnections).toEqual([])
  })

  it('keeps the connection when cancelled', async () => {
    deleteModalMock.answer('onCancel')
    const remembered = createV2vRememberedConnection()
    const { result } = await mountSourceStep([remembered])

    await result.forgetRemembered(remembered)

    expect(result.rememberedConnections).toEqual([remembered])
  })
})

describe('forgetRememberedPassword', () => {
  it('forgets only the password of the connection', async () => {
    const remembered = createV2vRememberedConnection()
    const { result } = await mountSourceStep([remembered])

    result.forgetRememberedPassword(remembered)

    expect(result.rememberedConnections).toEqual([omit(remembered, 'password')])
  })
})

describe('cancel', () => {
  it('resets the form and the connection error', async () => {
    silenceConsoleError()
    stubFetchServerError()
    const { result } = await mountSourceStep()
    await submitConnection(result)

    result.cancel()

    expect(result.form.formData.host).toBe('')
    expect(result.connectionError).toBeUndefined()
  })
})
