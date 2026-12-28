import type { FlatTreeNode } from '@core/packages/tree/types.ts'

export function isInTree(treeItems: FlatTreeNode[], object: { id: string }) {
  return treeItems.some(({ node }) => node.dataId === object.id)
}
