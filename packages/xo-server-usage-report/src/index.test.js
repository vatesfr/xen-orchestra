import assert from 'node:assert/strict'
import { after, before, describe, it } from 'node:test'
import { mkdtemp, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { retry } from 'promise-toolbox'
import { tmpdir } from 'node:os'

import createPlugin from './index.js'

// the content of the cells of a table of the report, whose optional closing tags are removed by the minifier
function getCells(html, caption) {
  const [, table] = html.split(`<caption>${caption}`)
  return Array.from(table.split('</table>')[0].matchAll(/<td>([^<]*)/g), ([, cell]) => cell)
}

describe('usage report', () => {
  let dir, plugin, report, users

  // sends a report for these users and returns its HTML
  async function sendReport(emails) {
    users = emails.map(email => ({ email }))
    await plugin.test()
    return report
  }

  before(async () => {
    dir = await mkdtemp(join(tmpdir(), 'xo-server-usage-report-'))
    plugin = createPlugin({
      getDataDir: async () => dir,
      xo: {
        addApiMethod() {},
        getAllUsers: async () => users,
        getObjects: () => ({}),
        sendEmail: async ({ attachments }) => {
          report = attachments[0].content
        },
      },
    })
    plugin.configure({ emails: ['admin@admin.net'], periodicity: 'daily' }, { loaded: false })
    await plugin.load()

    // the template is loaded in the background when the plugin is imported
    await retry(() => sendReport([]), { delay: 10, tries: 500, when: TypeError })
  })

  after(async () => {
    plugin.unload()
    await rm(dir, { recursive: true })
  })

  it('lists the users added and removed since the previous report', async () => {
    await sendReport(['alice@example.org', 'bob@example.org'])
    const html = await sendReport(['alice@example.org', 'carol@example.org'])

    assert.deepEqual(getCells(html, 'Added Users'), ['carol@example.org'])
    assert.deepEqual(getCells(html, 'Removed Users'), ['bob@example.org'])
  })

  it('lists no users when they have not changed', async () => {
    await sendReport(['alice@example.org', 'bob@example.org'])
    const html = await sendReport(['bob@example.org', 'alice@example.org'])

    assert.deepEqual(getCells(html, 'Added Users'), ['No added users!'])
    assert.deepEqual(getCells(html, 'Removed Users'), ['No removed users!'])
  })
})
