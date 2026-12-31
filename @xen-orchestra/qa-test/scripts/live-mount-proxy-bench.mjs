#!/usr/bin/env node
/**
 * Bench of the live mount of a backup disk served by a proxy, scenario by scenario.
 *
 * For each scenario it starts an xo-proxy from this checkout, with a configuration making the
 * mounts succeed or fail in a given way, registers it in XO, runs `tests/backup.live-mount-proxy.test.js`
 * against it, then unregisters and stops it. The output of the proxy is kept, and the lines about
 * the mounts are printed: the point is to see what a failed mount leaves in the task and in the
 * logs of the proxy.
 *
 * Needs the `.env` of the suite, plus `PROXY_BACKUP_REPOSITORY_URL`: a repository the proxy, which
 * runs here as the current user, can read and write.
 */
import '../logSetup.js'
import { createLogger } from '@xen-orchestra/log'
import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { createWriteStream } from 'node:fs'
import { mkdir, readFile, rm } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { setTimeout as delay } from 'node:timers/promises'

import { DispatchClient } from '../client/dispatchClient.js'
import { getRequiredEnv } from '../utils/index.js'

const log = createLogger('qa:bench:live-mount-proxy')

const QA_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const PROXY_BIN = resolve(QA_DIR, '../proxy/index.mjs')
const TEST_FILE = 'tests/backup.live-mount-proxy.test.js'

// lines of the proxy output worth reading after a run
const PROXY_LOG_FILTER = /LiveMount|xo:proxy:backups|xo:proxy:bootstrap|WARN|ERROR|FATAL/

/**
 * Each scenario is an `[iscsi]` section of the proxy configuration, and the error the suite must
 * then see on every mount (`LIVE_MOUNT_EXPECTED_ERROR`), or none when the mounts must succeed.
 */
const SCENARIOS = {
  nominal: {
    description: 'the host reaches the proxy: the mounts succeed, a host of another pool is refused',
    iscsi: {},
  },
  'unreachable-iscsi': {
    // TEST-NET-1 is never routed: the host times out logging in, SR.probe reports no target
    description: 'the proxy advertises an iSCSI address the host cannot reach (packets dropped)',
    iscsi: { advertisedAddress: '192.0.2.1' },
    expectedError: String.raw`cannot reach the iSCSI target at 192\.0\.2\.1:\d+`,
  },
  'closed-iscsi-port': {
    // the target only listens on the loopback: the host is refused right away, as by a firewall
    // rejecting the port
    description: 'the host reaches the proxy but its iSCSI port is closed (connection refused)',
    iscsi: { bindAddress: '127.0.0.1' },
    expectedError: String.raw`cannot reach the iSCSI target at \S+:\d+`,
  },
}

const { values: opts } = parseArgs({
  options: {
    help: { type: 'boolean', short: 'h', default: false },
    scenario: { type: 'string', multiple: true, short: 's' },
    port: { type: 'string', default: '48444' },
    'output-dir': { type: 'string', default: join(QA_DIR, 'bench-results', 'live-mount-proxy') },
    'keep-proxy': { type: 'boolean', default: false },
  },
})

if (opts.help) {
  // eslint-disable-next-line no-console
  console.log(`Usage: live-mount-proxy-bench.mjs [options]

  -s, --scenario <name>   scenario to run, repeatable (default: all): ${Object.keys(SCENARIOS).join(', ')}
      --port <port>       HTTPS port of the proxy started here, on 127.0.0.1 (default: 48444)
      --output-dir <dir>  where the configuration, data and output of each proxy are kept
      --keep-proxy        leave the proxy of the last scenario running and registered
`)
  process.exit(0)
}

const scenarioNames = opts.scenario ?? Object.keys(SCENARIOS)
for (const name of scenarioNames) {
  if (SCENARIOS[name] === undefined) {
    throw new Error(`unknown scenario ${name}, expected one of ${Object.keys(SCENARIOS).join(', ')}`)
  }
}

const port = Number(opts.port)
const outputDir = resolve(opts['output-dir'])
const repositoryUrl = getRequiredEnv('PROXY_BACKUP_REPOSITORY_URL')

// a file:// repository is read by the proxy itself, which runs here: make sure it exists
if (repositoryUrl.startsWith('file://')) {
  await mkdir(new URL(repositoryUrl).pathname, { recursive: true })
}

const toml = value => (typeof value === 'number' ? String(value) : `'${value}'`)

function proxyConfig({ dir, token, iscsi }) {
  const lines = [
    `authenticationToken = ${toml(token)}`,
    `datadir = ${toml(join(dir, 'data'))}`,
    '',
    // same key as the vendor configuration, so that this listener replaces the one on port 443
    '[http.listen.https]',
    "hostname = '127.0.0.1'",
    `port = ${port}`,
    'autoCert = true',
    `cert = ${toml(join(dir, 'certs', 'cert.pem'))}`,
    `key = ${toml(join(dir, 'certs', 'key.pem'))}`,
    '',
    '[iscsi]',
    // no ufw here, and the proxy does not run as root: nothing to open
    'manageFirewall = false',
    ...Object.entries(iscsi).map(([key, value]) => `${key} = ${toml(value)}`),
    '',
    // an appliance refuses file:// repositories, a bench on a workstation lives on one
    '[remotes]',
    'disableFileRemotes = false',
    '',
    '[logs]',
    "level = 'info'",
    '',
  ]
  return lines.join('\n')
}

/** start a proxy from the checkout, its output going to `<dir>/proxy.log`, and wait for it to listen */
async function startProxy({ dir, iscsi }) {
  const configDir = join(dir, 'config')
  await mkdir(join(configDir, 'xo-proxy'), { recursive: true })
  await mkdir(join(dir, 'data'), { recursive: true })
  // created by the proxy otherwise, with the mode of the key: unwritable, so the write fails. Fresh
  // on every run: the files of a previous one are read-only too
  await rm(join(dir, 'certs'), { force: true, recursive: true })
  await mkdir(join(dir, 'certs'), { recursive: true })
  const token = randomBytes(32).toString('hex')
  const { writeFile } = await import('node:fs/promises')
  await writeFile(join(configDir, 'xo-proxy', 'config.toml'), proxyConfig({ dir, token, iscsi }))

  const logPath = join(dir, 'proxy.log')
  const output = createWriteStream(logPath, { flags: 'w' })
  const child = spawn(process.execPath, [PROXY_BIN], {
    cwd: dirname(PROXY_BIN),
    // app-conf reads `$XDG_CONFIG_HOME/xo-proxy/config.toml` on top of the vendor configuration
    env: {
      ...process.env,
      // `losetup`, used at start to release the loop devices of the file restores
      PATH: `${process.env.PATH}:/usr/sbin:/sbin`,
      XDG_CONFIG_HOME: configDir,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  child.stdout.pipe(output)
  child.stderr.pipe(output)
  const exited = new Promise(resolve => child.once('exit', (code, signal) => resolve({ code, signal })))

  const deadline = Date.now() + 60_000
  while (Date.now() < deadline) {
    const content = await readFile(logPath, 'utf8').catch(() => '')
    if (content.includes('Web server listening on')) {
      log.info('Proxy started', { pid: child.pid, logPath, port })
      return { child, exited, logPath, token }
    }
    if (content.includes('could not listen')) {
      break
    }
    await delay(500)
  }
  child.kill('SIGTERM')
  throw new Error(`the proxy did not start, see ${logPath}`)
}

async function stopProxy(proxy) {
  if (proxy.child.exitCode === null && proxy.child.signalCode === null) {
    proxy.child.kill('SIGTERM')
    const result = await Promise.race([proxy.exited, delay(15_000).then(() => undefined)])
    if (result === undefined) {
      log.warn('The proxy did not stop on SIGTERM, killing it', { pid: proxy.child.pid })
      proxy.child.kill('SIGKILL')
      await proxy.exited
    }
  }
}

/** register the proxy in XO, after unregistering a stale entry at the same address */
async function registerProxy(xoClient, { address, token, name }) {
  for (const proxy of await xoClient.call('proxy.getAll')) {
    if (proxy.address === address) {
      log.warn('Unregistering a stale proxy at the same address', { id: proxy.id, name: proxy.name })
      await xoClient.call('proxy.unregister', { id: proxy.id })
    }
  }
  return xoClient.call('proxy.register', { address, authenticationToken: token, name })
}

/** run the suite as `yarn qa:backup:live-mount-proxy` would, its output going to the console and `<dir>/qa.log` */
function runSuite({ dir, env }) {
  const output = createWriteStream(join(dir, 'qa.log'), { flags: 'w' })
  // force exit: a setup failure leaves the XO connection of the suite open, which would hang here
  const child = spawn(process.execPath, ['--env-file-if-exists=.env', '--test', '--test-force-exit', TEST_FILE], {
    cwd: QA_DIR,
    env: { ...process.env, ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  for (const [stream, target] of [
    [child.stdout, process.stdout],
    [child.stderr, process.stderr],
  ]) {
    stream.on('data', chunk => {
      target.write(chunk)
      output.write(chunk)
    })
  }
  return new Promise(resolve => child.once('exit', code => resolve(code)))
}

async function printProxyLog(logPath) {
  const content = await readFile(logPath, 'utf8').catch(() => '')
  const lines = content.split('\n').filter(line => PROXY_LOG_FILTER.test(line))
  // eslint-disable-next-line no-console
  console.log(
    `\n--- proxy log, ${lines.length} lines about the mounts (full output: ${logPath})\n${lines.join('\n')}\n`
  )
}

const dispatchClient = new DispatchClient()
await dispatchClient.initialize()
const { xoClient } = dispatchClient

const summary = []
try {
  for (const [i, name] of scenarioNames.entries()) {
    const scenario = SCENARIOS[name]
    const dir = join(outputDir, name)
    await mkdir(dir, { recursive: true })
    log.info(`Scenario ${name}: ${scenario.description}`, { dir })

    const proxy = await startProxy({ dir, iscsi: scenario.iscsi })
    const address = `127.0.0.1:${port}`
    let proxyId
    const started = Date.now()
    let exitCode
    try {
      proxyId = await registerProxy(xoClient, { address, token: proxy.token, name: `QA live mount bench (${name})` })
      log.info('Proxy registered', { proxyId, address })

      exitCode = await runSuite({
        dir,
        env: {
          PROXY_ID: proxyId,
          ...(scenario.expectedError === undefined ? {} : { LIVE_MOUNT_EXPECTED_ERROR: scenario.expectedError }),
        },
      })
    } finally {
      const keep = opts['keep-proxy'] && i === scenarioNames.length - 1
      if (keep) {
        log.info('Proxy kept running and registered', { pid: proxy.child.pid, proxyId, address })
      } else {
        if (proxyId !== undefined) {
          await xoClient
            .call('proxy.unregister', { id: proxyId })
            .catch(error => log.warn('unregister failed', { error }))
        }
        await stopProxy(proxy)
      }
      await printProxyLog(proxy.logPath)
    }
    summary.push({ scenario: name, exitCode, duration: Math.round((Date.now() - started) / 1000) + ' s' })
  }
} finally {
  await dispatchClient.close().catch(() => {})
}

// eslint-disable-next-line no-console
console.table(summary)
process.exitCode = summary.some(({ exitCode }) => exitCode !== 0) ? 1 : 0
