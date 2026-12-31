#!/usr/bin/env node

import * as SourceMapSupport from 'source-map-support'
import execPromise from 'exec-promise'
import { catchGlobalErrors } from '@xen-orchestra/log/configure'
import { createCachedLookup } from '@vates/cached-dns.lookup'
import { createLogger } from '@xen-orchestra/log'

import main from './index.mjs'

// ===================================================================

// https://expressjs.com/en/advanced/best-practice-performance.html#set-node_env-to-production
if (process.env.NODE_ENV === undefined) {
  process.env.NODE_ENV = 'production'
}

// Better stack traces if possible.
try {
  SourceMapSupport.install({
    handleUncaughtExceptions: false,
  })
} catch (_) {}

catchGlobalErrors(createLogger('xo:xo-server'))

createCachedLookup().patchGlobal()

execPromise(main)
