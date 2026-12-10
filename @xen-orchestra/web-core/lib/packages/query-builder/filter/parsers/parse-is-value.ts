import { RegExpNode } from 'complex-matcher'
import { escapeRegExp } from 'lodash-es'

export function parseIsValue(value: string = '') {
  return new RegExpNode(escapeRegExp(value)).toString().replace(/^\/(.*)\/$/, '/^$1$/')
}
