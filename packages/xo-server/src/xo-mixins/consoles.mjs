import { createLogger } from '@xen-orchestra/log'
import { fromCallback } from 'promise-toolbox'
import { ProxyAgent } from 'proxy-agent'
import { WebSocketServer } from 'ws'

import proxyConsole from '../proxy-console.mjs'

const log = createLogger('xo:consoles')

export default class Consoles {
  #app
  #webSockets = new WebSocketServer({ noServer: true })

  constructor(app) {
    this.#app = app
    app.hooks.on('stop', () => fromCallback.call(this.#webSockets, 'close'))
  }

  /**
   * Proxy the console (VNC) of a VM, or of a host through its control domain, on a WebSocket upgrade, and audit it.
   *
   * The caller checks the permissions, and answers the upgrade if this rejects, e.g. for a halted VM.
   *
   * @param {import('@vates/types').XoVm['id'] | import('@vates/types').XoVmController['id']} id
   * @param {object} upgrade
   * @param {import('node:http').IncomingMessage} upgrade.req
   * @param {import('node:stream').Duplex} upgrade.socket
   * @param {Buffer} upgrade.head
   * @param {import('@vates/types').XoUser} upgrade.user
   * @param {string} upgrade.ip - of the client, as resolved by the web server
   * @returns {Promise<void>}
   */
  async openConsole(id, { req, socket, head, user, ip }) {
    const app = this.#app
    const vm = app.getXapiObject(id, ['VM', 'VM-controller'])
    const xapi = vm.$xapi
    const vmConsole = xapi.getVmConsole(id)

    const server = await app.getXenServer(app.getXenServerIdByObject(id, ['VM', 'VM-controller']))
    const agent =
      server.httpProxy &&
      new ProxyAgent({
        getProxyForUrl: () => server.httpProxy,
        rejectUnauthorized: !server.allowUnauthorized,
      })

    const data = { userId: user.id, userIp: ip, userName: user.name }
    if (vm.is_control_domain) {
      const host = vm.$resident_on
      data.hostDescription = host.name_description
      data.hostName = host.name_label
      data.hostUuid = host.uuid
    } else {
      data.vmDescription = vm.name_description
      data.vmName = vm.name_label
      data.vmUuid = vm.uuid
    }

    // FIXME: lost connection due to VM restart is not detected.
    // not called if the handshake is refused, e.g. an invalid `Sec-WebSocket-Key`
    this.#webSockets.handleUpgrade(req, socket, head, connection => {
      log.info(`+ Console proxy (${user.name} - ${ip})`)
      app.emit('xo:audit', 'consoleOpened', { timestamp: Date.now(), ...data })

      connection.on('close', () => {
        app.emit('xo:audit', 'consoleClosed', { timestamp: Date.now(), ...data })
        log.info(`- Console proxy (${user.name} - ${ip})`)
      })

      proxyConsole(connection, vmConsole, xapi.sessionId, agent).catch(error => {
        log.warn('console proxy failed', { error })
        connection.close(1011, 'console proxy failed')
      })
    })
  }
}
