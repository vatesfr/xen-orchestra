import pg from 'pg'

import { config } from './config.mjs'

export const pool = new pg.Pool({ connectionString: config.databaseUrl })

// PoC schema. In the product usage_hourly is partitioned by month (périmètre v1 §7.4).
const SCHEMA = `
CREATE TABLE IF NOT EXISTS price_grid (
  version serial PRIMARY KEY,
  currency text NOT NULL,
  effective_from timestamptz NOT NULL,
  rates jsonb NOT NULL
);

-- presentation of an image published in XO by a director:image=<image> tag on its templates
CREATE TABLE IF NOT EXISTS image_profile (
  image text PRIMARY KEY,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  default_user text NOT NULL DEFAULT 'debian',
  min_memory_gib integer NOT NULL DEFAULT 1,
  sort_order integer NOT NULL DEFAULT 0,
  enabled boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS catalog (
  kind text NOT NULL,
  id text NOT NULL,
  data jsonb NOT NULL,
  PRIMARY KEY (kind, id)
);

-- last state seen for each VM, to account the time between two scrapes
CREATE TABLE IF NOT EXISTS vm_last_state (
  vm_uuid uuid PRIMARY KEY,
  seen_at timestamptz NOT NULL,
  state jsonb NOT NULL
);

CREATE TABLE IF NOT EXISTS usage_hourly (
  hour timestamptz NOT NULL,
  vm_uuid uuid NOT NULL,
  group_id uuid NOT NULL,
  user_id uuid,
  vm_name text NOT NULL,
  grid_version integer NOT NULL REFERENCES price_grid(version),
  running_hours double precision NOT NULL DEFAULT 0,
  vcpu_hours double precision NOT NULL DEFAULT 0,
  memory_gib_hours double precision NOT NULL DEFAULT 0,
  storage_gib_hours jsonb NOT NULL DEFAULT '{}',
  cost double precision NOT NULL DEFAULT 0,
  PRIMARY KEY (hour, vm_uuid)
);
CREATE INDEX IF NOT EXISTS usage_hourly_group_hour ON usage_hourly (group_id, hour);
`

const SEED_GRID = {
  currency: 'EUR',
  rates: { vcpuHour: 0.0055, memoryGibHour: 0.0028, storageGibHour: { standard: 0.04 / 730, rapide: 0.08 / 730 } },
}

const SEED_CATALOG = [
  // sizes calibrated for the lab hosts (a few GiB of free memory)
  ['size', 'petite', { name: 'Petite', vcpus: 1, memoryGiB: 2, diskGiB: 10, order: 1 }],
  ['size', 'moyenne', { name: 'Moyenne', vcpus: 2, memoryGiB: 2, diskGiB: 20, order: 2 }],
  ['size', 'grande', { name: 'Grande', vcpus: 2, memoryGiB: 4, diskGiB: 40, order: 3 }],
  ['tier', 'standard', { name: 'Standard', description: 'Pour les sites, les outils et les archives.', order: 1 }],
  [
    'tier',
    'rapide',
    { name: 'Rapide', description: 'Pour les bases de données et les traitements intensifs.', order: 2 },
  ],
  ['network', 'lab', { name: 'Réseau du labo', network: '58b615d8-b897-3ad5-529d-1a4c2ac40865', dhcp: true, order: 1 }],
]

export async function migrate() {
  await pool.query(SCHEMA)
  const { rowCount } = await pool.query('SELECT 1 FROM price_grid LIMIT 1')
  if (rowCount === 0) {
    await pool.query('INSERT INTO price_grid (currency, effective_from, rates) VALUES ($1, $2, $3)', [
      SEED_GRID.currency,
      new Date('2026-01-01T00:00:00Z'),
      SEED_GRID.rates,
    ])
  }
  // PoC: sizes, tiers and networks are seeded until they have an admin page; images come from XO (images.mjs)
  await pool.query("DELETE FROM catalog WHERE kind = 'image'")
  for (const [kind, id, data] of SEED_CATALOG) {
    await pool.query(
      'INSERT INTO catalog (kind, id, data) VALUES ($1, $2, $3) ON CONFLICT (kind, id) DO UPDATE SET data = EXCLUDED.data',
      [kind, id, data]
    )
  }
}

export async function currentGrid(at = new Date()) {
  const { rows } = await pool.query(
    'SELECT version, currency, rates FROM price_grid WHERE effective_from <= $1 ORDER BY effective_from DESC, version DESC LIMIT 1',
    [at]
  )
  return rows[0]
}

export async function catalog() {
  const { rows } = await pool.query(
    "SELECT kind, id, data FROM catalog ORDER BY kind, coalesce((data->>'order')::int, 0), id"
  )
  const result = {}
  for (const { kind, id, data } of rows) {
    ;(result[kind + 's'] ??= []).push({ id, ...data })
  }
  return result
}
