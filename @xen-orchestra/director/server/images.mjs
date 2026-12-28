// Images: an XO admin publishes a template by tagging it `director:image=<image>` (one tag per image, on each copy
// of the template, e.g. one per pool). The project roles allow `instantiate` on templates carrying such a tag, so
// XO refuses an unpublished template whatever the caller. Director only adds the presentation (image_profile).
import { pool } from './db.mjs'
import { asService } from './xo.mjs'

const TAG_PREFIX = 'director:image='
const FILTER = encodeURIComponent('tags:/^director:image=/')

/** Templates published in XO, grouped by image, with the pool and the SR of each copy's system disk */
export async function discoverImages() {
  const templates = await asService(`/vm-templates?fields=id,name_label,name_description,tags,$pool&filter=${FILTER}`)
  const images = new Map()
  for (const template of templates) {
    const tags = (template.tags ?? []).filter(tag => tag.startsWith(TAG_PREFIX))
    if (tags.length !== 1) {
      // a template published as two images is an admin error: never guess
      console.warn('images: template ignored, it must carry exactly one image tag', { template: template.id, tags })
      continue
    }
    const image = tags[0].slice(TAG_PREFIX.length)
    const disks = await asService(`/vm-templates/${template.id}/vdis?fields=id,size,$SR,VDI_type`)
    const system = disks.find(disk => disk.VDI_type === 'user') ?? disks[0]
    let entry = images.get(image)
    if (entry === undefined) {
      entry = { image, copies: [] }
      images.set(image, entry)
    }
    entry.copies.push({
      template: template.id,
      templateName: template.name_label,
      pool: template.$pool,
      templateSr: system?.$SR,
      diskBytes: system?.size,
    })
  }
  return [...images.values()]
}

export async function profiles() {
  const { rows } = await pool.query('SELECT * FROM image_profile')
  return new Map(rows.map(row => [row.image, row]))
}

/** Catalog for tenants: published in XO AND described and enabled in Director */
export async function publishedImages() {
  const [discovered, byImage] = await Promise.all([discoverImages(), profiles()])
  return discovered
    .filter(({ image }) => byImage.get(image)?.enabled)
    .map(({ image, copies }) => {
      const profile = byImage.get(image)
      return {
        id: image,
        name: profile.name,
        description: profile.description,
        defaultUser: profile.default_user,
        minMemoryGiB: profile.min_memory_gib,
        order: profile.sort_order,
        copies,
      }
    })
    .sort((a, b) => a.order - b.order || a.name.localeCompare(b.name))
}

/** Admin view: every image tagged in XO with its profile, or none yet */
export async function adminImages() {
  const [discovered, byImage] = await Promise.all([discoverImages(), profiles()])
  return discovered.map(({ image, copies }) => {
    const profile = byImage.get(image)
    return {
      image,
      copies,
      profile:
        profile === undefined
          ? undefined
          : {
              name: profile.name,
              description: profile.description,
              defaultUser: profile.default_user,
              minMemoryGiB: profile.min_memory_gib,
              order: profile.sort_order,
              enabled: profile.enabled,
            },
    }
  })
}

export async function saveProfile(
  image,
  { name, description = '', defaultUser = 'debian', minMemoryGiB = 1, order = 0, enabled = false }
) {
  await pool.query(
    `INSERT INTO image_profile (image, name, description, default_user, min_memory_gib, sort_order, enabled, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, now())
     ON CONFLICT (image) DO UPDATE SET name = $2, description = $3, default_user = $4, min_memory_gib = $5,
       sort_order = $6, enabled = $7, updated_at = now()`,
    [image, name, description, defaultUser, minMemoryGiB, order, enabled]
  )
}
