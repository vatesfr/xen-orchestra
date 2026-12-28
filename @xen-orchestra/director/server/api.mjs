// Portal API. Every XO call is made with the user's own token: XO alone decides (périmètre v1 §2.1).
// The only access Director checks itself is the usage aggregates (§7.6).
import express from 'express'

import { catalog, currentGrid, pool } from './db.mjs'
import { adminImages, publishedImages, saveProfile } from './images.mjs'
import { asService, asUser, parseGroupName, XoError } from './xo.mjs'

const GIB = 1024 ** 3
const ACTIONS = new Set(['start', 'clean_shutdown', 'clean_reboot', 'hard_shutdown', 'hard_reboot', 'snapshot'])
const VM_FIELDS = 'id,name_label,power_state,CPUs,memory,creation,mainIpAddress,addresses,$VBDs,startTime,tags'

const wrap = fn => (req, res, next) => fn(req, res).catch(next)

async function me(session) {
  // `/users/me` is a redirect that XO only matches without a query string
  const user = await asUser(session.accessToken, 'GET', '/users/me')
  const names = new Map((await asService('/groups?fields=id,name')).map(group => [group.id, group.name]))
  const groups = (user.groups ?? [])
    .filter(id => names.has(id))
    .map(id => ({ id, name: names.get(id), ...parseGroupName(names.get(id)) }))
  return { id: user.id, name: session.name, email: session.email, groups, isProviderAdmin: isProviderAdmin(session) }
}

// Provider administrators of Director (catalog, prices) are a Keycloak group, distinct from XO admins whom the
// XO plugin refuses anyway
const PROVIDER_ADMINS = '/director/admins'
const isProviderAdmin = session => (session.groups ?? []).includes(PROVIDER_ADMINS)

function requireProviderAdmin(req, res, next) {
  if (!isProviderAdmin(req.session)) {
    return res.status(403).json({ error: 'réservé aux administrateurs du fournisseur' })
  }
  next()
}

function cloudConfig({ hostname, login, sshKeys, password }) {
  const lines = [
    '#cloud-config',
    `hostname: ${hostname}`,
    'users:',
    `  - name: ${login}`,
    '    sudo: ALL=(ALL) NOPASSWD:ALL',
    '    shell: /bin/bash',
  ]
  if (sshKeys.length > 0) {
    lines.push('    ssh_authorized_keys:', ...sshKeys.map(key => `      - ${JSON.stringify(key)}`))
  }
  if (password !== undefined && password !== '') {
    lines.push(
      'chpasswd:',
      '  expire: false',
      '  users:',
      `    - name: ${login}`,
      `      password: ${JSON.stringify(password)}`,
      '      type: text'
    )
  }
  return lines.join('\n') + '\n'
}

export function apiRouter() {
  const router = express.Router()
  router.use(express.json({ limit: '64kb' }))

  router.get(
    '/me',
    wrap(async (req, res) => res.json(await me(req.session)))
  )

  router.get(
    '/catalog',
    wrap(async (req, res) => {
      const [grid, items, images] = await Promise.all([currentGrid(), catalog(), publishedImages()])
      res.json({
        ...items,
        images: images.map(({ copies, ...image }) => image),
        pricing: { version: grid.version, currency: grid.currency, rates: grid.rates },
      })
    })
  )

  router.get(
    '/instances',
    wrap(async (req, res) => {
      const filter =
        typeof req.query.group === 'string' ? `&filter=${encodeURIComponent(`creation:group:${req.query.group}`)}` : ''
      res.json(await asUser(req.session.accessToken, 'GET', `/vms?fields=${VM_FIELDS}${filter}`))
    })
  )

  router.get(
    '/instances/:id',
    wrap(async (req, res) =>
      res.json(
        await asUser(req.session.accessToken, 'GET', `/vms/${encodeURIComponent(req.params.id)}?fields=${VM_FIELDS}`)
      )
    )
  )

  router.get(
    '/instances/:id/stats',
    wrap(async (req, res) =>
      res.json(
        await asUser(
          req.session.accessToken,
          'GET',
          `/vms/${encodeURIComponent(req.params.id)}/stats?granularity=${req.query.granularity === 'hours' ? 'hours' : 'minutes'}`
        )
      )
    )
  )

  router.post(
    '/instances/:id/actions/:action',
    wrap(async (req, res) => {
      if (!ACTIONS.has(req.params.action)) {
        return res.status(404).json({ error: 'unknown action' })
      }
      res.json(
        await asUser(
          req.session.accessToken,
          'POST',
          `/vms/${encodeURIComponent(req.params.id)}/actions/${req.params.action}?sync=true`,
          {}
        )
      )
    })
  )

  router.delete(
    '/instances/:id',
    wrap(async (req, res) =>
      res.json(await asUser(req.session.accessToken, 'DELETE', `/vms/${encodeURIComponent(req.params.id)}`))
    )
  )

  // Creation from the catalog: the user picks high level choices, Director builds the XO request
  router.post(
    '/instances',
    wrap(async (req, res) => {
      const {
        name,
        group,
        image: imageId,
        size: sizeId,
        tier: tierId,
        network: networkId,
        sshKeys = [],
        login,
        password,
      } = req.body ?? {}
      if (typeof name !== 'string' || !/^[a-z0-9][a-z0-9-]{0,62}$/.test(name)) {
        return res.status(422).json({ error: 'nom invalide : lettres minuscules, chiffres et tirets' })
      }
      const [{ sizes = [], tiers = [], networks = [] }, images] = await Promise.all([catalog(), publishedImages()])
      const image = images.find(item => item.id === imageId)
      const size = sizes.find(item => item.id === sizeId)
      const tier = tiers.find(item => item.id === tierId)
      const network = networks.find(item => item.id === networkId)
      if (image === undefined || size === undefined || tier === undefined || network === undefined) {
        return res.status(422).json({ error: 'choix hors catalogue' })
      }

      // Placement: the user picks a tier, never an SR (périmètre v1 §5.2). The system disk is a fast clone on the
      // image's SR: it stays there when that SR is of the tier, else XO moves it to the SR of the tier with the most
      // free space. A capacity check, not a quota.
      const srs = await asService('/srs?fields=id,uuid,tags,size,physical_usage,$pool')
      const tierSrs = srs
        .filter(sr => (sr.tags ?? []).includes(`director:tier=${tier.id}`))
        .map(sr => ({ id: sr.id, pool: sr.$pool, free: sr.size - sr.physical_usage }))
        .filter(sr => sr.free >= size.diskGiB * GIB)
        .sort((a, b) => b.free - a.free)
      // prefer a copy of the image whose disk already sits on an SR of the tier (no copy), else any copy with an SR
      // of the tier in its pool
      let copy = image.copies.find(item => tierSrs.some(sr => sr.id === item.templateSr))
      copy ??= image.copies.find(item => tierSrs.some(sr => sr.pool === item.pool))
      if (copy === undefined) {
        return res.status(409).json({ error: `espace insuffisant sur le niveau ${tier.name}` })
      }
      const targetSr = tierSrs.find(sr => sr.id === copy.templateSr) ?? tierSrs.find(sr => sr.pool === copy.pool)

      const body = {
        name_label: name,
        template: copy.template,
        group,
        cpus: size.vcpus,
        memory: Math.max(size.memoryGiB, image.minMemoryGiB ?? 0) * GIB,
        vifs: [{ network: network.network }],
        vdis: [
          {
            userdevice: '0',
            size: size.diskGiB * GIB,
            ...(targetSr.id === copy.templateSr ? {} : { sr: targetSr.id }),
          },
        ],
        cloud_config: cloudConfig({ hostname: name, login: login || image.defaultUser, sshKeys, password }),
        boot: true,
        destroy_cloud_config_vdi: true,
      }
      res
        .status(201)
        .json(await asUser(req.session.accessToken, 'POST', `/pools/${copy.pool}/actions/create_vm?sync=true`, body))
    })
  )

  // Provider administration: images published in XO and their presentation
  router.get(
    '/admin/images',
    requireProviderAdmin,
    wrap(async (req, res) => res.json(await adminImages()))
  )
  router.put(
    '/admin/images/:image',
    requireProviderAdmin,
    wrap(async (req, res) => {
      const { name, description, defaultUser, minMemoryGiB, order, enabled } = req.body ?? {}
      if (typeof name !== 'string' || name.trim() === '') {
        return res.status(422).json({ error: 'le nom est obligatoire' })
      }
      if (!/^[a-z][a-z0-9_-]{0,31}$/.test(String(defaultUser ?? 'debian'))) {
        return res.status(422).json({ error: 'utilisateur par défaut invalide' })
      }
      await saveProfile(req.params.image, {
        name: name.trim(),
        description: String(description ?? ''),
        defaultUser,
        minMemoryGiB: Number(minMemoryGiB ?? 1),
        order: Number(order ?? 0),
        enabled: enabled === true,
      })
      res.json((await adminImages()).find(item => item.image === req.params.image) ?? null)
    })
  )

  // Showback aggregates: a user only sees the groups they are in; an unknown and a forbidden group answer alike
  router.get(
    '/usage',
    wrap(async (req, res) => {
      const group = String(req.query.group ?? '')
      const month = /^\d{4}-\d{2}$/.test(String(req.query.month))
        ? String(req.query.month)
        : new Date().toISOString().slice(0, 7)
      const { groups } = await me(req.session)
      if (!groups.some(item => item.id === group)) {
        return res.status(404).json({ error: 'not found' })
      }
      const from = new Date(`${month}-01T00:00:00Z`)
      const to = new Date(from)
      to.setUTCMonth(to.getUTCMonth() + 1)

      const byInstance = await pool.query(
        `SELECT vm_uuid, max(vm_name) AS vm_name, sum(running_hours) AS running_hours, sum(vcpu_hours) AS vcpu_hours,
                sum(memory_gib_hours) AS memory_gib_hours, sum(cost) AS cost,
                (SELECT coalesce(jsonb_object_agg(k, v), '{}') FROM (
                   SELECT k, sum((s.storage_gib_hours->>k)::float8) AS v
                   FROM usage_hourly s, jsonb_object_keys(s.storage_gib_hours) AS k
                   WHERE s.vm_uuid = u.vm_uuid AND s.group_id = $1 AND s.hour >= $2 AND s.hour < $3 GROUP BY k) t) AS storage_gib_hours
         FROM usage_hourly u WHERE group_id = $1 AND hour >= $2 AND hour < $3
         GROUP BY vm_uuid ORDER BY sum(cost) DESC`,
        [group, from, to]
      )
      const daily = await pool.query(
        `SELECT date_trunc('day', hour) AS day, sum(cost) AS cost FROM usage_hourly
         WHERE group_id = $1 AND hour >= $2 AND hour < $3 GROUP BY 1 ORDER BY 1`,
        [group, from, to]
      )
      const grid = await pool.query('SELECT currency FROM price_grid ORDER BY version DESC LIMIT 1')
      res.json({ group, month, currency: grid.rows[0]?.currency, instances: byInstance.rows, daily: daily.rows })
    })
  )

  router.use((error, req, res, next) => {
    if (error instanceof XoError) {
      // XO's refusal is shown as such, without fallback (périmètre v1 §6.3)
      return res.status(error.status).json({ error: error.body?.error ?? 'refusé par Xen Orchestra' })
    }
    console.error('api', error)
    res.status(500).json({ error: 'erreur interne' })
  })

  return router
}
