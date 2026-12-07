import { EventEmitter } from 'node:events'
import { KubernetesService } from './kubernetes.service.mjs'
import { createLogger } from '@xen-orchestra/log'
import { createSseParser, SseEvent } from './kubernetes.sse.helper.mjs'
import { Readable } from 'node:stream'
import { setTimeout as delay } from 'node:timers/promises'
import type { CollectionRegistration, XoCollection } from '../events/event.type.mjs'

const log = createLogger('xo:rest-api:kubernetes-event')

const COLLECTION_EVENTS: readonly string[] = ['add', 'update', 'remove']
const RETRY_MIN = 1000
const RETRY_MAX = 30000
const HEALTHY_CONNECTION = 10000

export const KUBERNETES_COLLECTIONS = ['kubernetes-cluster', 'kubernetes-node'] as const
export type KubernetesCollections = (typeof KUBERNETES_COLLECTIONS)[number]

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export class KubernetesEventService {
  #kubernetesService: KubernetesService
  #collections: Map<KubernetesCollections, XoCollection>
  #watcher: { abortController: AbortController; knownIds: Map<KubernetesCollections, Set<string>> } | undefined

  constructor(kubernetesService: KubernetesService) {
    this.#kubernetesService = kubernetesService
    this.#collections = new Map()

    for (const type of KUBERNETES_COLLECTIONS) {
      const collection: XoCollection = Object.assign(new EventEmitter(), {
        // nothing is read at registration: the objects are fetched by the resynchronisation,
        // when the first subscriber starts the watcher
        get: async () => [],
        first: async (id: string) =>
          type === 'kubernetes-cluster' ? this.#kubernetesService.getCluster(id) : this.#kubernetesService.getNode(id),
      })

      this.#collections.set(type, collection)
    }

    process.on('SIGTERM', () => {
      this.#stopWatching()
    })
  }

  start(): void {
    if (this.#watcher !== undefined) return

    // a restart is needed after configuring CAPI
    if (!this.#kubernetesService.isConfigured()) {
      log.debug('no kubernetes proxy configured, the collections stay empty')
      return
    }

    this.#startWatching().catch(error => log.warn('Kubernetes watcher failed to start', { error }))
  }

  stop(): void {
    this.#stopWatching()
  }

  registrations(): CollectionRegistration[] {
    return KUBERNETES_COLLECTIONS.map(type => ({
      type,
      collection: this.collectionFor(type),
      start: () => this.start(),
    }))
  }

  collectionFor(collection: KubernetesCollections): XoCollection {
    const emitter = this.#collections.get(collection)
    if (!emitter) {
      throw new Error(`collection ${collection} has no emitter`)
    }

    return emitter
  }

  async #startWatching(): Promise<void> {
    const abortController = new AbortController()

    const knownIds = new Map()
    for (const collection of KUBERNETES_COLLECTIONS) knownIds.set(collection, new Set())

    this.#watcher = { abortController, knownIds }

    this.#watch(abortController).catch(error => log.warn('CAPI watcher stopped', { error }))
  }

  #stopWatching(): void {
    if (this.#watcher) {
      this.#watcher.abortController.abort()
    }

    this.#watcher = undefined
  }

  async #watch(abortController: AbortController) {
    let attempt = 0

    while (!abortController.signal.aborted) {
      let openedAt: number | undefined
      try {
        const path = `kubernetes/events`
        const stream = await this.#kubernetesService.openEventStream(path, { signal: abortController.signal })

        openedAt = Date.now()

        try {
          await this.#resync()
        } catch (error) {
          log.warn('could not resynchronise the kubernetes collections', { error })
        }

        const parser = createSseParser()
        for await (const chunk of Readable.fromWeb(stream)) {
          this.#handleEvents(parser.push(chunk as Uint8Array))
        }

        this.#handleEvents(parser.end())

        log.debug('Stream ended')
      } catch (error) {
        if (!abortController.signal.aborted) {
          log.warn('Kubernetes event stream failed', { error })
        }
      }

      if (abortController.signal.aborted) break

      if (openedAt !== undefined && Date.now() - openedAt > HEALTHY_CONNECTION) {
        attempt = 0
      }

      let reconnectionDelay = Math.min(RETRY_MAX, RETRY_MIN * 2 ** attempt)
      reconnectionDelay = reconnectionDelay / 2 + (Math.random() * reconnectionDelay) / 2

      try {
        await delay(reconnectionDelay, undefined, { signal: abortController.signal })
      } catch {
        break
      }

      attempt++
    }
  }

  #handleEvents(events: SseEvent[]): void {
    for (const event of events) {
      this.#handleEvent(event)
    }
  }

  /**
   * Turns an event of the kubernetes API into an event of the collection it belongs to
   *
   * The name of the event gives both the kind of the object (`cluster.created` -> `cluster`)
   * and what happened to it, and the object itself is nested under a key named after its kind
   */
  #handleEvent({ data, event }: SseEvent): void {
    if (event === 'ping') {
      return
    }

    if (event === 'error') {
      log.warn('the kubernetes API answered an error on the event stream', { data })
      return
    }

    const match = /^(?<payloadKey>[^.]+)\.(?<action>.+)$/.exec(event)
    if (match === null) {
      log.debug('ignoring an event which is not named after an object', { event })
      return
    }

    const { action = '', payloadKey = '' } = match.groups ?? {}

    const type = this.#getCollectionType(payloadKey)
    if (type === undefined) {
      log.debug('ignoring an event of an object which is not exposed by XO', { event })
      return
    }

    if (!isRecord(data)) {
      log.warn('ignoring an event whose data is not an object', { data, event })
      return
    }

    const { id } = data
    if (typeof id !== 'string') {
      log.warn('ignoring an event whose object has no identifier', { data, event })
      return
    }

    const collection = this.collectionFor(type)

    // the objects are kept to work out what disappeared whild the stream was down
    const knownIds = this.#watcher?.knownIds.get(type)

    if (action === 'deleted') {
      collection.emit('remove', [id])
      knownIds?.delete(id)
      return
    }

    const object = data[payloadKey]
    if (!isRecord(object)) {
      // e.g. `cluster.kubeconfig.available` only describes a change of context
      log.debug('ignoring an event which does not carry its object', { event })
      return
    }

    // `add` and `update` are handled identically by `registerCollection`, which knows whether
    // the object was already in the collection: we only announce its current state
    collection.emit('update', [object])
    knownIds?.add(id)
  }

  async #resync() {
    const [clusters, nodes] = await Promise.all([
      this.#kubernetesService.listClusters(),
      this.#kubernetesService.listNodes(),
    ])

    if (Array.isArray(clusters)) {
      this.#resyncCollection('kubernetes-cluster', clusters)
    }

    if (Array.isArray(nodes)) {
      this.#resyncCollection('kubernetes-node', nodes)
    }
  }

  #resyncCollection(type: KubernetesCollections, records: unknown[]) {
    const collection = this.collectionFor(type)
    const knownIds = this.#watcher?.knownIds.get(type)

    const objects: unknown[] = []
    const ids = new Set<string>()
    for (const record of records) {
      if (isRecord(record) && typeof record.id === 'string') {
        objects.push(record)
        ids.add(record.id)
      }
    }

    const removedIds = knownIds === undefined ? [] : [...knownIds].filter(id => !ids.has(id))

    if (objects.length > 0) {
      collection.emit('update', objects)
    }
    if (removedIds.length > 0) {
      collection.emit('remove', removedIds)
    }

    if (knownIds !== undefined) {
      knownIds.clear()
      for (const id of ids) {
        knownIds.add(id)
      }
    }
  }

  #getCollectionType(type: string): KubernetesCollections | undefined {
    switch (type) {
      case 'node':
        return 'kubernetes-node'
      case 'cluster':
        return 'kubernetes-cluster'
    }

    return undefined
  }
}
