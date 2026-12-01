import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'
import { configure } from '@xen-orchestra/log/configure'
import createMemoryTransport from '@xen-orchestra/log/transports/memory'

import { KubernetesEventService } from './kubernetes.event.mjs'
import type { KubernetesService } from './kubernetes.service.mjs'

// the logs are kept in memory instead of being printed while the tests run
configure({ level: 'WARN', transport: createMemoryTransport() })

// each service registers a handler on `SIGTERM` to stop its watcher: the tests create
// many of them, which node would report as a leak
process.setMaxListeners(0)

const encoder = new TextEncoder()

const CLUSTER = { id: 'cluster-1', name: 'first', phase: 'Provisioned' }
const OTHER_CLUSTER = { id: 'cluster-2', name: 'second', phase: 'Provisioned' }
const NODE = { id: 'node-1', name: 'first-node', $cluster: 'cluster-1' }

const sseFrame = (event: string, data: unknown) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`

// the kubernetes API sends its objects in an envelope which identifies them, nested under
// a key named after their kind
const clusterFrame = (action: string, cluster: { id: string; name?: string }) =>
  sseFrame(`cluster.${action}`, {
    observed_at: '2026-10-26T10:00:00Z',
    namespace: 'default',
    id: cluster.id,
    name: cluster.name,
    cluster,
  })

// `registerCollection` decides itself whether an object is added or updated, and resolves
// the previous version of an object from its own cache: the collections only announce the
// current state of a batch of objects (`update`) or the ids which are gone (`remove`)
type Emission = { collection: string; event: 'update' | 'remove'; payload: unknown }

async function waitFor(predicate: () => boolean, message: string, timeout = 1000) {
  const deadline = Date.now() + timeout

  while (!predicate()) {
    if (Date.now() > deadline) {
      assert.fail(message)
    }

    await delay(5)
  }
}

// A service whose event stream is driven by the test: `send` pushes raw SSE frames into
// the stream the watcher is currently reading, and `endStream` ends it, which makes the
// watcher reconnect
function createWatcher({
  clusters = [],
  nodes = [],
  configured = true,
}: { clusters?: unknown[]; nodes?: unknown[]; configured?: boolean } = {}) {
  let controller: ReadableStreamDefaultController<Uint8Array> | undefined

  const state = { clusters, nodes, openCount: 0, paths: [] as string[] }

  const kubernetesService = {
    isConfigured: () => configured,
    listClusters: async () => state.clusters,
    listNodes: async () => state.nodes,
    openEventStream: async (path: string, { signal }: { signal: AbortSignal }) => {
      state.paths.push(path)
      state.openCount++

      return new ReadableStream<Uint8Array>({
        start(streamController) {
          controller = streamController

          // mimics the body of the request being destroyed when the watcher stops
          signal.addEventListener('abort', () => {
            try {
              streamController.close()
            } catch {
              // the stream has already been ended by the test
            }
          })
        },
      })
    },
  }

  const service = new KubernetesEventService(kubernetesService as unknown as KubernetesService)

  const emissions: Emission[] = []
  for (const collection of ['kubernetes-cluster', 'kubernetes-node'] as const) {
    for (const event of ['update', 'remove'] as const) {
      service.collectionFor(collection).on(event, (payload: unknown) => {
        emissions.push({ collection, event, payload })
      })
    }
  }

  return {
    emissions,
    service,
    state,

    send: (...frames: string[]) => {
      for (const frame of frames) {
        controller!.enqueue(encoder.encode(frame))
      }
    },

    endStream: () => {
      controller!.close()
      controller = undefined
    },

    stop: () => service.stop(),
  }
}

let watcher: ReturnType<typeof createWatcher> | undefined

afterEach(() => {
  watcher?.stop()
  watcher = undefined
})

async function startWatcher(options?: { clusters?: unknown[]; nodes?: unknown[] }) {
  const started = (watcher = createWatcher(options))

  started.service.start()
  await waitFor(() => started.state.openCount === 1, 'the event stream has not been opened')

  return started
}

describe('KubernetesEventService#start', () => {
  it('opens a single stream for every collection', async () => {
    const watcher = await startWatcher()

    assert.deepEqual(watcher.state.paths, ['kubernetes/events'])
  })

  it('does not watch when no kubernetes proxy is configured', async () => {
    const notConfigured = (watcher = createWatcher({ configured: false, clusters: [CLUSTER] }))

    notConfigured.service.start()
    await delay(50)

    assert.equal(notConfigured.state.openCount, 0)
    assert.deepEqual(notConfigured.emissions, [])
  })
})

describe('KubernetesEventService#collectionFor', () => {
  const service = () => new KubernetesEventService({} as unknown as KubernetesService)

  it('returns the same collection for a type', () => {
    const kubernetesEventService = service()

    assert.equal(
      kubernetesEventService.collectionFor('kubernetes-cluster'),
      kubernetesEventService.collectionFor('kubernetes-cluster')
    )
  })

  it('returns a distinct collection for each type', () => {
    const kubernetesEventService = service()

    assert.notEqual(
      kubernetesEventService.collectionFor('kubernetes-cluster'),
      kubernetesEventService.collectionFor('kubernetes-node')
    )
  })

  it('throws for a collection which is not watched', () => {
    assert.throws(() => service().collectionFor('kubernetes-pool' as 'kubernetes-node'), /no emitter/)
  })

  it('reads nothing at registration, so a boot never waits on CAPI', async () => {
    assert.deepEqual(await service().collectionFor('kubernetes-cluster').get(), [])
  })
})

describe('the events of the kubernetes API', () => {
  it('announces a created object', async () => {
    const watcher = await startWatcher()

    watcher.send(clusterFrame('created', CLUSTER))

    await waitFor(() => watcher.emissions.length === 1, 'the created cluster has not been announced')
    assert.deepEqual(watcher.emissions, [{ collection: 'kubernetes-cluster', event: 'update', payload: [CLUSTER] }])
  })

  it('announces an updated object the same way', async () => {
    const watcher = await startWatcher()
    const updated = { ...CLUSTER, phase: 'Running' }

    watcher.send(clusterFrame('created', CLUSTER), clusterFrame('updated', updated))

    await waitFor(() => watcher.emissions.length === 2, 'the updated cluster has not been announced')
    assert.deepEqual(watcher.emissions[1], {
      collection: 'kubernetes-cluster',
      event: 'update',
      payload: [updated],
    })
  })

  it('removes a deleted object by its id', async () => {
    const watcher = await startWatcher()

    // the object of a deleted event is not sent by the kubernetes API, only its id
    watcher.send(clusterFrame('created', CLUSTER), sseFrame('cluster.deleted', { id: CLUSTER.id, name: CLUSTER.name }))

    await waitFor(() => watcher.emissions.length === 2, 'the deleted cluster has not been announced')
    assert.deepEqual(watcher.emissions[1], {
      collection: 'kubernetes-cluster',
      event: 'remove',
      payload: [CLUSTER.id],
    })
  })

  it('announces the events of a node on its own collection', async () => {
    const watcher = await startWatcher()

    watcher.send(sseFrame('node.created', { id: NODE.id, name: NODE.name, node: NODE }))

    await waitFor(() => watcher.emissions.length === 1, 'the created node has not been announced')
    assert.deepEqual(watcher.emissions, [{ collection: 'kubernetes-node', event: 'update', payload: [NODE] }])
  })

  describe('ignores', () => {
    // the events are handled in the order they are received: a known event sent after the
    // ignored ones tells that they have been handled
    const assertIgnored = async (...frames: string[]) => {
      const watcher = await startWatcher()

      watcher.send(...frames, clusterFrame('created', OTHER_CLUSTER))

      await waitFor(() => watcher.emissions.length > 0, 'nothing has been announced at all')
      assert.deepEqual(watcher.emissions, [
        { collection: 'kubernetes-cluster', event: 'update', payload: [OTHER_CLUSTER] },
      ])
    }

    it('the heartbeats', () => assertIgnored(sseFrame('ping', {})))

    it('the errors of the stream', () => assertIgnored(sseFrame('error', { detail: 'something went wrong' })))

    it('the events of an object which is not exposed by XO', () =>
      assertIgnored(sseFrame('machine.created', { id: 'machine-1', machine: { id: 'machine-1' } })))

    it('the events which do not carry their object', () =>
      // `cluster.kubeconfig.available` only describes a change of context
      assertIgnored(sseFrame('cluster.kubeconfig.available', { id: CLUSTER.id, context: 'admin@first' })))

    it('the events whose object has no identifier', () => assertIgnored(sseFrame('cluster.created', { cluster: {} })))

    it('the events which are not named after an object', () => assertIgnored(sseFrame('shutdown', { id: CLUSTER.id })))
  })
})

describe('the resynchronisation of the collections', () => {
  it('announces the objects it fetches when it connects', async () => {
    const watcher = await startWatcher({ clusters: [CLUSTER, OTHER_CLUSTER], nodes: [NODE] })

    // the cache of `registerCollection` starts empty, so the objects which are already
    // there have to be announced, or it would take them for new ones later on
    await waitFor(() => watcher.emissions.length === 2, 'the fetched objects have not been announced')
    assert.deepEqual(watcher.emissions, [
      { collection: 'kubernetes-cluster', event: 'update', payload: [CLUSTER, OTHER_CLUSTER] },
      { collection: 'kubernetes-node', event: 'update', payload: [NODE] },
    ])
  })

  it('stays silent when there is nothing to announce', async () => {
    const watcher = await startWatcher()

    await delay(50)

    assert.deepEqual(watcher.emissions, [])
  })

  it('announces the changes which happened while the stream was interrupted', async () => {
    const watcher = await startWatcher({ clusters: [CLUSTER, OTHER_CLUSTER] })
    const updated = { ...OTHER_CLUSTER, phase: 'Running' }
    const created = { id: 'cluster-3', name: 'third' }

    await waitFor(() => watcher.emissions.length === 1, 'the fetched clusters have not been announced')

    // while disconnected, a cluster has been deleted, another has changed and a third one
    // has appeared
    watcher.state.clusters = [updated, created]
    watcher.endStream()

    await waitFor(() => watcher.state.openCount === 2, 'the watcher has not reconnected', 5000)
    await waitFor(() => watcher.emissions.length === 3, 'the differences have not been announced')

    assert.deepEqual(watcher.emissions.slice(1), [
      { collection: 'kubernetes-cluster', event: 'update', payload: [updated, created] },
      { collection: 'kubernetes-cluster', event: 'remove', payload: [CLUSTER.id] },
    ])
  })

  it('does not remove again an object it has already forgotten', async () => {
    const watcher = await startWatcher({ clusters: [CLUSTER] })

    watcher.send(sseFrame('cluster.deleted', { id: CLUSTER.id }))
    await waitFor(() => watcher.emissions.length === 2, 'the deleted cluster has not been announced')

    // the cluster is gone from CAPI as well: the resynchronisation must not report it as
    // removed a second time, as the event has already done it
    watcher.state.clusters = []
    watcher.endStream()

    await waitFor(() => watcher.state.openCount === 2, 'the watcher has not reconnected', 5000)
    await delay(50)

    assert.equal(watcher.emissions.length, 2)
  })

  it('keeps handling the events after a reconnection', async () => {
    const watcher = await startWatcher()

    watcher.endStream()

    await waitFor(() => watcher.state.openCount === 2, 'the watcher has not reconnected', 5000)

    watcher.send(clusterFrame('created', CLUSTER))

    await waitFor(() => watcher.emissions.length === 1, 'the created cluster has not been announced')
    assert.deepEqual(watcher.emissions, [{ collection: 'kubernetes-cluster', event: 'update', payload: [CLUSTER] }])
  })
})
