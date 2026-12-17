import { type Node, NumberOrString, parse, Property, RegExp as RegExpNode } from 'complex-matcher'

export type RunSelection = {
  monthDays: number[]
  weekDays: number[]
  hours: number[]
}

const RUN_SELECTION_PROPERTIES: Record<string, keyof RunSelection> = {
  dayOfMonth: 'monthDays',
  dayOfWeek: 'weekDays',
  hour: 'hours',
}

function parseExpression(expression: string): Node | undefined {
  try {
    return parse(expression)
  } catch {
    return undefined
  }
}

function getChildren(node: Node): Node[] {
  if ('children' in node) {
    return node.children as Node[]
  }

  return 'child' in node ? [node.child as Node] : []
}

function findProperty(node: Node, name: string): Node | undefined {
  if (node instanceof Property && node.name === name) {
    return node.child
  }

  for (const child of getChildren(node)) {
    const found = findProperty(child, name)

    if (found !== undefined) {
      return found
    }
  }

  return undefined
}

function collectRunSelection(node: Node, selection: RunSelection): RunSelection {
  if (node instanceof Property && node.name in RUN_SELECTION_PROPERTIES && node.child instanceof NumberOrString) {
    selection[RUN_SELECTION_PROPERTIES[node.name]].push(Number(node.child.value))

    return selection
  }

  getChildren(node).forEach(child => collectRunSelection(child, selection))

  return selection
}

function collectTags(node: Node, tags: string[]): string[] {
  if (node instanceof RegExpNode) {
    tags.push(node.re.source.replace(/^\^/, '').replace(/\$$/, '').replace(/\\(.)/g, '$1'))

    return tags
  }

  getChildren(node).forEach(child => collectTags(child, tags))

  return tags
}

export function parseRunSelection(expression: string): RunSelection {
  const selection: RunSelection = { monthDays: [], weekDays: [], hours: [] }
  const node = parseExpression(expression)
  const run = node === undefined ? undefined : findProperty(node, 'run')

  return run === undefined ? selection : collectRunSelection(run, selection)
}

export function parseHealthCheckVmTags(expression: string): string[] {
  const node = parseExpression(expression)
  const tags = node === undefined ? undefined : findProperty(node, 'vm')

  return tags === undefined ? [] : collectTags(tags, [])
}
