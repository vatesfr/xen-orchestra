import type { BranchDefinition } from '@core/packages/tree/branch-definition.ts'
import type { Branch } from '@core/packages/tree/branch.ts'
import type { LeafDefinition } from '@core/packages/tree/leaf-definition.ts'
import type { Leaf } from '@core/packages/tree/leaf.ts'
import type { TreeNodeBase } from '@core/packages/tree/tree-node-base.ts'
import { useTree } from '@core/packages/tree/use-tree.ts'
import type { MaybeRefOrGetter, Ref } from 'vue'

export type TreeNodeId = string | number

export type Identifiable = { id: TreeNodeId }

export type Labeled = { label: string }

export const TREE_ITEM_SMALL_HEIGHT = 32

type AcceptableKeys<TData, TAccepted> = {
  [K in keyof TData]: TData[K] extends TAccepted ? K : never
}[keyof TData]

type AcceptableGetter<TData, TAccepted> = AcceptableKeys<TData, TAccepted> | ((data: TData) => TAccepted)

export type TreeNode<
  TData extends object = any,
  TChildNode extends TreeNode = TreeNode<any, any>,
  TDiscriminator = any,
> = Leaf<TData, TDiscriminator> | Branch<TData, TChildNode, TDiscriminator>

export type FlatTreeNode<TNode extends TreeNode = TreeNode> = {
  id: TreeNodeId
  node: TNode
  depth: number
  isRemoved: boolean
}

export type BaseTreeNodeOptions<TData extends object, TDiscriminator> = {
  discriminator?: TDiscriminator
  predicate?: (node: TreeNodeBase<TData, TDiscriminator>) => boolean | undefined
  selectable?: (data: TData) => boolean
  collapsedByDefault?: (data: TData) => boolean
  meta?: any
}

type GetIdOption<TData extends object> = TData extends Identifiable
  ? { getId?: AcceptableGetter<TData, TreeNodeId> }
  : { getId: AcceptableGetter<TData, TreeNodeId> }

type GetLabelOption<TData extends object> = TData extends Labeled
  ? { getLabel?: AcceptableGetter<TData, string> }
  : { getLabel: AcceptableGetter<TData, string> }

export type TreeNodeOptions<TData extends object, TDiscriminator> = BaseTreeNodeOptions<TData, TDiscriminator> &
  GetIdOption<TData> &
  GetLabelOption<TData>

export type TreeNodeDefinition = LeafDefinition | BranchDefinition

export type DefinitionToTreeNode<TDefinition> =
  TDefinition extends BranchDefinition<infer TData, infer TChildDefinition, infer TDiscriminator>
    ? Branch<TData, DefinitionToTreeNode<TChildDefinition>, TDiscriminator>
    : TDefinition extends LeafDefinition<infer TData, infer TDiscriminator>
      ? Leaf<TData, TDiscriminator>
      : never

export type ChildTreeGetter<TData extends object, TChildNode extends TreeNode, TDiscriminator> = (
  thisBranch: Branch<TData, TChildNode, TDiscriminator>
) => TChildNode[]

export type ChildTreeDefinitionGetter<TData extends object, TChildDefinition extends TreeNodeDefinition> = (
  data: TData
) => TChildDefinition[]

export type TreeContext = {
  allowMultiSelect: boolean
  selectedIds: Set<TreeNodeId>
  collapsedIds: Set<TreeNodeId>
  activeId: TreeNodeId | undefined
}

export type UseTreeOptions = {
  allowMultiSelect?: boolean
  collapse?: boolean
  collapsedIds?: Ref<Set<TreeNodeId>>
  frozen?: MaybeRefOrGetter<boolean>
  keepRemoved?: (node: TreeNode) => boolean
  selectedLabel?:
    | ((nodes: TreeNode[]) => string)
    | {
        max: number
        fn: (count: number) => string
      }
}

export type Tree = ReturnType<typeof useTree>

export type LeafStatuses = {
  active: boolean
  selected: boolean
  matches: boolean
}

export type BranchStatuses = LeafStatuses & {
  'selected-partial': boolean
  'selected-full': boolean
  collapsed: boolean
}
