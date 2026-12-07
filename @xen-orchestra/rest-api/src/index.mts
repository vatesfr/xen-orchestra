import * as swaggerUi from 'swagger-ui-express'
import { createRequire } from 'module'
import type { Express } from 'express'
import type { XoApp } from '@vates/types/xo-app'

import genericErrorHandler from './middlewares/generic-error-handler.middleware.mjs'
import tsoaToXoErrorHandler from './middlewares/tsoa-to-xo-error.middleware.mjs'
import { RegisterRoutes } from './open-api/routes/routes.js'
import { iocContainer, setupContainer } from './ioc/ioc.mjs'
import { setupApiContext } from './middlewares/authentication.middleware.mjs'
import { logMiddleware } from './middlewares/log.middleware.mjs'
import { mcpGateMiddleware } from './middlewares/mcp-gate.middleware.mjs'
import { type OpenAPIV3 } from 'openapi-types'
import { createExternalRouter, sendObjects } from './router/external-router.mjs'
import { BASE_URL } from './helpers/utils.helper.mjs'
import { rejectCrossSiteMutation } from './middlewares/csrf.middleware.mjs'
import { KUBERNETES_WILDCARD_ENDPOINT, kubernetesRoutes } from './kubernetes/kubernetes.routes.mjs'
import { KubernetesOpenApiService } from './kubernetes/kubernetes.openapi.mjs'
import { createLogger } from '@xen-orchestra/log'
import { KubernetesEventService } from './kubernetes/kubernetes.event.mjs'
import { CollectionRegistration } from './events/event.type.mjs'

export { sendObjects }

const log = createLogger('xo:rest-api')

// Avoid using "import from" to import a json file as this requires assert/with and will break compatibility with recent node versions
// https://github.com/nodejs/node/issues/51622
const require = createRequire(import.meta.url)
const swaggerOpenApiSpec = require('../open-api/spec/swagger.json') as OpenAPIV3.Document

const SWAGGER_UI_OPTIONS = {
  swaggerOptions: {
    url: `${BASE_URL}/docs/swagger.json`,
    displayRequestDuration: true,
    docExpansion: 'none', // collapse all tags by default
    filter: true, // add a tags searchbar,
    tagsSorter: 'alpha',
    operationsSorter: (prev: Map<string, string>, next: Map<string, string>) => {
      // sort endpoints inside a tag alphabetically > HTTP verb

      const pathComparison = prev.get('path')!.localeCompare(next.get('path')!)
      if (pathComparison !== 0) {
        return pathComparison
      }

      const METHOD_ORDER = { get: 1, post: 2, put: 3, delete: 4, patch: 5 }
      const prevMethod = METHOD_ORDER[prev.get('method')!]
      const nextMethod = METHOD_ORDER[next.get('method')!]

      return prevMethod - nextMethod
    },
    requestSnippetsEnabled: true, // add more snippets (bash, PowerShell, CMD)
  },
}

export default function setupRestApi(express: Express, xoApp: XoApp) {
  setupContainer(xoApp)

  // Create dynamic router so it can be used by plugin to register rest routes
  const { mountExternalRoute, externalRouter } = createExternalRouter(swaggerOpenApiSpec)

  kubernetesRoutes.forEach(kubernetesRoute => {
    mountExternalRoute(kubernetesRoute)
  })
  delete swaggerOpenApiSpec.paths[KUBERNETES_WILDCARD_ENDPOINT]

  express.use(BASE_URL, setupApiContext(xoApp))
  express.use(BASE_URL, logMiddleware)
  express.use(BASE_URL, mcpGateMiddleware)
  express.use(BASE_URL, rejectCrossSiteMutation)

  RegisterRoutes(express)

  express.use(BASE_URL, externalRouter)

  express.get(`${BASE_URL}/docs/swagger.json`, async (_req, res) => {
    try {
      await iocContainer.get(KubernetesOpenApiService).apply(swaggerOpenApiSpec)
    } catch (error) {
      log.warn("An error occurred while fetching the kubernetes proxy's schema", { error })
    }
    res.setHeader('Content-Type', 'application/json')
    res.json(swaggerOpenApiSpec)
  })

  // do not register the doc at the root level, or it may lead to unwanted behaviour
  express.get('/rest/v0', (_req, res) => res.redirect('/rest/v0/docs'))
  express.use(
    `${BASE_URL}/docs`,
    swaggerUi.serveFiles(undefined, SWAGGER_UI_OPTIONS),
    swaggerUi.setup(null, SWAGGER_UI_OPTIONS)
  )

  express.use(BASE_URL, tsoaToXoErrorHandler)
  express.use(BASE_URL, genericErrorHandler)

  const collections: CollectionRegistration[] = iocContainer.get(KubernetesEventService).registrations()

  return { mountExternalRoute, collections }
}
