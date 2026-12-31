export const ENABLED_AT_CUSTOMER = '[enabled at customer] '

// name of the fake proxy, shown by XO for the backup repositories which had no proxy
export const NO_PROXY_AT_CUSTOMER = 'No proxy at customer (backup archives of the support bundle)'

// the fake proxy does not check it
const ARCHIVES_PROXY_TOKEN = 'support-bundle'

/**
 * Prevents the configuration of a support bundle from acting on the customer infrastructure once imported
 *
 * - backup repositories and schedules are disabled: no mounts, no backup runs, the names of the schedules
 *   enabled by the customer are prefixed by ENABLED_AT_CUSTOMER to keep this information visible
 * - proxies and plugin configurations (placeholders which would fail the validation) are dropped
 * - with a fake proxy serving the lists of backup archives, the backup repositories it knows are instead enabled
 *   and attached to it: XO never opens such a backup repository, it only asks its proxy. The proxies of the
 *   customer are then imported as other names of the fake one, to keep visible what was attached to them.
 * - servers point to the fake XAPIs and never learn the addresses of the original pool members,
 *   those without fake XAPI are disabled
 * - the user doing the import is kept over an imported one, since imported passwords are placeholders
 *
 * @param {Record<string, unknown[]>} config exported config entries
 * @param {object} opts
 * @param {{ id: string, address: string, backupRepositoryIds: Set<string> }} [opts.archivesProxy] the fake proxy
 * and the backup repositories it knows the archives of
 * @param {{ id: string, email: string }} opts.currentUser
 * @param {Map<string, string>} opts.urlsByPool
 * @returns {Record<string, unknown[]>}
 */
export function neutralizeConfig(config, { archivesProxy, currentUser, urlsByPool }) {
  const customerProxies = config.proxies ?? []
  const customerProxyIds = new Set(customerProxies.map(proxy => proxy.id))
  const neutralizedConfig = {}
  for (const [entry, data] of Object.entries(config)) {
    if (entry === 'proxies') {
      continue
    }
    neutralizedConfig[entry] = Array.isArray(data)
      ? data.map(item => neutralizeItem(entry, item, { archivesProxy, customerProxyIds, urlsByPool }))
      : data
  }
  if (archivesProxy !== undefined) {
    const { address, id } = archivesProxy
    // of the proxies of the customer, only the id and the name are kept
    neutralizedConfig.proxies = [{ id, name: NO_PROXY_AT_CUSTOMER }, ...customerProxies].map(proxy => ({
      id: proxy.id,
      name: proxy.name,
      address,
      authenticationToken: ARCHIVES_PROXY_TOKEN,
    }))
  }
  if (Array.isArray(neutralizedConfig.users)) {
    neutralizedConfig.users = neutralizedConfig.users.filter(
      user => user.id !== currentUser.id && user.email !== currentUser.email
    )
  }
  return neutralizedConfig
}

function neutralizeRemote(remote, { archivesProxy, customerProxyIds }) {
  if (!archivesProxy?.backupRepositoryIds.has(remote.id)) {
    return { ...remote, enabled: false }
  }
  // stays attached to the proxy of the customer when it had one, which is another name of the fake proxy
  return { ...remote, enabled: true, proxy: customerProxyIds.has(remote.proxy) ? remote.proxy : archivesProxy.id }
}

function neutralizeItem(entry, item, { archivesProxy, customerProxyIds, urlsByPool }) {
  switch (entry) {
    case 'plugins': {
      const { configuration: _, ...plugin } = item
      return plugin
    }
    case 'remotes':
      return neutralizeRemote(item, { archivesProxy, customerProxyIds })
    case 'schedules':
      return item.enabled
        ? { ...item, enabled: false, name: ENABLED_AT_CUSTOMER + (item.name ?? '') }
        : { ...item, enabled: false }
    case 'xenServers': {
      const { poolMembersAddresses: _, ...server } = item
      const url = urlsByPool.get(server.poolId)
      return url === undefined ? { ...server, enabled: false } : { ...server, host: url, allowUnauthorized: true }
    }
    default:
      return item
  }
}
