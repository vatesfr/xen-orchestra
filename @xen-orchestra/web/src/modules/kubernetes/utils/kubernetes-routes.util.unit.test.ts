import { isKubernetesRootRoute } from '@/modules/kubernetes/utils/kubernetes-routes.util.ts'
import { createTestRouter } from '@/test/create-test-router.ts'

const router = createTestRouter()

describe('isKubernetesRootRoute', () => {
  it.each(['/kubernetes', '/kubernetes/clusters', '/kubernetes/nodes'])('is true on %s', path => {
    expect(isKubernetesRootRoute(router.resolve(path))).toBe(true)
  })

  it.each(['/kubernetes/cluster/cluster-1', '/kubernetes/node/node-1', '/pool/pool-1'])('is false on %s', path => {
    expect(isKubernetesRootRoute(router.resolve(path))).toBe(false)
  })
})
