import { createServer } from 'node:https'
import { once } from 'node:events'
import { createLogger } from '@xen-orchestra/log'

const { warn } = createLogger('xo:virtual-support-twin:fake-proxy')

// JSON-RPC code, XO expects it from a proxy which is too old to know one of its methods
const METHOD_NOT_FOUND = -32601

/**
 * XO prefixes the id of an archive listed by a proxy by the id of its backup repository, followed by a `/` for a VM
 * backup
 */
function getProxyArchiveId({ backupRepository, id, type }) {
  return id.slice(backupRepository.length + (type === 'xo-vm-backup' ? 1 : 0))
}

/**
 * Read-only XO proxy serving the lists of backup archives over JSON-RPC, enough for XO to display them
 *
 * XO never opens by itself a backup repository attached to a proxy: it asks the proxy. Unknown methods fail with
 * `Method not found`, and the authentication token is not checked.
 *
 * @param {object[]} backupArchives as returned by `GET /rest/v0/backup-archives`
 * @param {{ cert: string, key: string, host?: string, port?: number }} opts XO only calls a proxy over HTTPS,
 * without checking its certificate
 * @returns {Promise<{ address: string, close(): Promise<void> }>}
 */
export async function createFakeProxy(backupArchives, { cert, key, host = '127.0.0.1', port = 0 }) {
  // by backup repository, in the shape returned by the method listing them
  const vmArchives = {}
  const xoConfigArchives = {}
  const poolMetadataArchives = {}
  for (const archive of backupArchives) {
    const { backupRepository, type } = archive
    const proxyArchive = { ...archive, id: getProxyArchiveId(archive) }
    if (type === 'xo-vm-backup') {
      ;((vmArchives[backupRepository] ??= {})[archive.vm.uuid] ??= []).push(proxyArchive)
    } else if (type === 'xo-config-backup') {
      ;(xoConfigArchives[backupRepository] ??= []).push(proxyArchive)
    } else if (type === 'xo-pool-metadata-backup') {
      // /xo-pool-metadata-backups/<schedule id>/<pool UUID>/<timestamp>
      const poolUuid = proxyArchive.id.split('/')[3]
      ;((poolMetadataArchives[backupRepository] ??= {})[poolUuid] ??= []).push(proxyArchive)
    }
  }

  // XO expects an entry for each backup repository it asks for, even without archive
  const list =
    (archivesByRepository, getEmpty) =>
    ({ remotes }) =>
      Object.fromEntries(Object.keys(remotes).map(id => [id, archivesByRepository[id] ?? getEmpty()]))
  const methods = {
    __proto__: null,

    // `vmId` is ignored: XO picks the VM it asked for
    'backup.listVmBackups': list(vmArchives, () => ({})),
    'backup.listXoMetadataBackups': list(xoConfigArchives, () => []),
    'backup.listPoolMetadataBackups': list(poolMetadataArchives, () => ({})),
  }

  async function handleRequest(req, res) {
    if (req.method !== 'POST' || req.url !== '/api/v1') {
      res.writeHead(404).end()
      return
    }

    let body = ''
    for await (const chunk of req) {
      body += chunk
    }
    const { id, method, params } = JSON.parse(body)

    const handler = methods[method]
    const response =
      handler === undefined
        ? { jsonrpc: '2.0', id, error: { code: METHOD_NOT_FOUND, message: `Method not found: ${method}` } }
        : { jsonrpc: '2.0', id, result: handler(params) }
    res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(response))
  }

  const server = createServer({ cert, key }, (req, res) => {
    handleRequest(req, res).catch(error => {
      warn('request failed', { error })
      res.destroy()
    })
  })
  server.listen(port, host)
  await once(server, 'listening')

  return {
    address: `${host}:${server.address().port}`,
    async close() {
      server.closeAllConnections()
      server.close()
      await once(server, 'close')
    },
  }
}
