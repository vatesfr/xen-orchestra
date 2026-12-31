import assert from 'node:assert/strict'
import { it } from 'node:test'

import messages from '../packages/xo-web/src/common/intl/messages.js'

it('labels the full replication backup mode without changing the message ID', () => {
  assert.deepEqual(messages.disasterRecovery, {
    id: 'disasterRecovery',
    defaultMessage: 'Full Replication',
  })
})
