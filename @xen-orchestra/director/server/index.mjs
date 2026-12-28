import { createServer } from 'node:http'
import express from 'express'

import { apiRouter } from './api.mjs'
import { callback, login, logout, requireSession } from './auth.mjs'
import { startCollector } from './collector.mjs'
import { config } from './config.mjs'
import { attachConsoleRelay } from './console.mjs'
import { migrate } from './db.mjs'

await migrate()

const app = express()
app.disable('x-powered-by')
app.set('trust proxy', false)

const wrap = fn => (req, res, next) => fn(req, res).catch(next)
app.get('/auth/login', wrap(login))
app.get('/auth/callback', wrap(callback))
app.get('/auth/logout', wrap(logout))
app.get('/healthz', (req, res) => res.send('ok'))
app.use('/api', requireSession, apiRouter())

if (config.portalDir !== '') {
  app.use(express.static(config.portalDir))
  app.get(/^\/(?!api\/|auth\/).*/, (req, res) => res.sendFile('index.html', { root: config.portalDir }))
}

const server = createServer(app)
attachConsoleRelay(server)
server.listen(config.port, () => console.info(`director listening on :${config.port}`))
startCollector()
