import { randomUUID } from 'node:crypto'

import { XMLParser } from 'fast-xml-parser'

import type { WinrmFault } from './WinrmError.mjs'

// The WS-Management operations of the Windows Remote Shell ([MS-WSMV] 3.1.4):
// SOAP envelopes of the requests, and what is read from the answers.

const SHELL_URI = 'http://schemas.microsoft.com/wbem/wsman/1/windows/shell'
const RESOURCE_URI = `${SHELL_URI}/cmd`
const TRANSFER_URI = 'http://schemas.xmlsoap.org/ws/2004/09/transfer'
const COMMAND_STATE_DONE = `${SHELL_URI}/CommandState/Done`

/** Limit of the answers, the one pywinrm announces: the server splits the output of a command accordingly */
const MAX_ENVELOPE_SIZE = 153600

/**
 * How long the server keeps a shell which receives no request, before closing it and terminating its processes: a
 * script whose client has disappeared (crash, network) does not run for the 2 hours of the default.
 */
const SHELL_IDLE_TIMEOUT_SECONDS = 120

/** Code of the `WSManFault` answered to a Receive when the command wrote nothing during the operation timeout */
export const WSMAN_FAULT_OPERATION_TIMEOUT = 2150858793

export interface EnvelopeOptions {
  /** URL of the WinRM endpoint */
  readonly to: string
  readonly operationTimeoutSeconds: number
  /** unique per request; default: a random one */
  readonly messageId?: string
}

export interface ShellTarget extends EnvelopeOptions {
  readonly shellId: string
}

export interface CommandTarget extends ShellTarget {
  readonly commandId: string
}

function escapeXml(value: string): string {
  return value.replace(/[&<>"']/g, char => `&#${char.charCodeAt(0)};`)
}

function buildEnvelope(
  { to, operationTimeoutSeconds, messageId = `uuid:${randomUUID()}` }: EnvelopeOptions,
  {
    action,
    shellId,
    options = {},
    body,
  }: {
    readonly action: string
    readonly shellId?: string
    readonly options?: Readonly<Record<string, string>>
    readonly body: string
  }
): string {
  const optionSet = Object.entries(options)
    .map(([name, value]) => `<w:Option Name="${name}">${value}</w:Option>`)
    .join('')
  return (
    '<?xml version="1.0" encoding="utf-8"?>\n' +
    '<env:Envelope xmlns:env="http://www.w3.org/2003/05/soap-envelope"' +
    ' xmlns:a="http://schemas.xmlsoap.org/ws/2004/08/addressing"' +
    ' xmlns:w="http://schemas.dmtf.org/wbem/wsman/1/wsman.xsd"' +
    ' xmlns:p="http://schemas.microsoft.com/wbem/wsman/1/wsman.xsd"' +
    ` xmlns:rsp="${SHELL_URI}">` +
    '<env:Header>' +
    `<a:To>${escapeXml(to)}</a:To>` +
    '<a:ReplyTo><a:Address mustUnderstand="true">http://schemas.xmlsoap.org/ws/2004/08/addressing/role/anonymous</a:Address></a:ReplyTo>' +
    `<w:MaxEnvelopeSize mustUnderstand="true">${MAX_ENVELOPE_SIZE}</w:MaxEnvelopeSize>` +
    `<a:MessageID>${escapeXml(messageId)}</a:MessageID>` +
    // the language of the messages of the faults
    '<w:Locale mustUnderstand="false" xml:lang="en-US"></w:Locale>' +
    '<p:DataLocale mustUnderstand="false" xml:lang="en-US"></p:DataLocale>' +
    `<w:OperationTimeout>PT${operationTimeoutSeconds}S</w:OperationTimeout>` +
    `<w:ResourceURI mustUnderstand="true">${RESOURCE_URI}</w:ResourceURI>` +
    `<a:Action mustUnderstand="true">${action}</a:Action>` +
    (shellId === undefined
      ? ''
      : `<w:SelectorSet><w:Selector Name="ShellId">${escapeXml(shellId)}</w:Selector></w:SelectorSet>`) +
    (optionSet === '' ? '' : `<w:OptionSet>${optionSet}</w:OptionSet>`) +
    '</env:Header>' +
    `<env:Body>${body}</env:Body>` +
    '</env:Envelope>'
  )
}

/** Opens a shell whose console uses UTF-8 (code page 65001). */
export function buildCreateShell(envelope: EnvelopeOptions): string {
  return buildEnvelope(envelope, {
    action: `${TRANSFER_URI}/Create`,
    options: { WINRS_NOPROFILE: 'FALSE', WINRS_CODEPAGE: '65001' },
    body:
      '<rsp:Shell><rsp:InputStreams>stdin</rsp:InputStreams><rsp:OutputStreams>stdout stderr</rsp:OutputStreams>' +
      `<rsp:IdleTimeOut>PT${SHELL_IDLE_TIMEOUT_SECONDS}S</rsp:IdleTimeOut></rsp:Shell>`,
  })
}

/** Starts a process (without `cmd.exe` in between) whose standard input is a pipe fed by `buildSend`. */
export function buildCommand(
  { shellId, ...envelope }: ShellTarget,
  { command, args }: { readonly command: string; readonly args: string }
): string {
  return buildEnvelope(envelope, {
    action: `${SHELL_URI}/Command`,
    shellId,
    options: { WINRS_CONSOLEMODE_STDIN: 'FALSE', WINRS_SKIP_CMD_SHELL: 'TRUE' },
    body:
      '<rsp:CommandLine>' +
      `<rsp:Command>${escapeXml(command)}</rsp:Command><rsp:Arguments>${escapeXml(args)}</rsp:Arguments>` +
      '</rsp:CommandLine>',
  })
}

/** Writes `data` on the standard input of the command, and closes it when `end` is set. */
export function buildSend(
  { shellId, commandId, ...envelope }: CommandTarget,
  { data, end }: { readonly data: Buffer; readonly end: boolean }
): string {
  return buildEnvelope(envelope, {
    action: `${SHELL_URI}/Send`,
    shellId,
    body:
      `<rsp:Send><rsp:Stream CommandId="${escapeXml(commandId)}" Name="stdin" End="${end}">` +
      `${data.toString('base64')}</rsp:Stream></rsp:Send>`,
  })
}

/** Waits for the next output of the command, at most for the operation timeout. */
export function buildReceive({ shellId, commandId, ...envelope }: CommandTarget): string {
  return buildEnvelope(envelope, {
    action: `${SHELL_URI}/Receive`,
    shellId,
    body: `<rsp:Receive><rsp:DesiredStream CommandId="${escapeXml(commandId)}">stdout stderr</rsp:DesiredStream></rsp:Receive>`,
  })
}

/** Closes the shell, which terminates its processes. */
export function buildDeleteShell({ shellId, ...envelope }: ShellTarget): string {
  return buildEnvelope(envelope, { action: `${TRANSFER_URI}/Delete`, shellId, body: '' })
}

// ---------------------------------------------------------------------------

type XmlNode = Readonly<Record<string, unknown>>

const TEXT = '#text'
const ATTRIBUTE_PREFIX = '@'

const parser = new XMLParser({
  attributeNamePrefix: ATTRIBUTE_PREFIX,
  ignoreAttributes: false,
  // every element is an array of objects, even when it only has a text: reading does not depend on the content
  alwaysCreateTextNode: true,
  isArray: (_name, _jPath, _isLeafNode, isAttribute) => !isAttribute,
  parseAttributeValue: false,
  parseTagValue: false,
  removeNSPrefix: true,
  textNodeName: TEXT,
})

function children(node: XmlNode | undefined, name: string): XmlNode[] {
  const value = node?.[name]
  return Array.isArray(value) ? (value as XmlNode[]) : []
}

function descendant(node: XmlNode | undefined, ...path: string[]): XmlNode | undefined {
  return path.reduce<XmlNode | undefined>((current, name) => children(current, name)[0], node)
}

function text(node: XmlNode | undefined): string | undefined {
  const value = node?.[TEXT]
  return typeof value === 'string' ? value : undefined
}

function attribute(node: XmlNode | undefined, name: string): string | undefined {
  const value = node?.[ATTRIBUTE_PREFIX + name]
  return typeof value === 'string' ? value : undefined
}

/** `Body` element of a SOAP envelope; throws when `xml` is not one. */
function parseBody(xml: string): XmlNode {
  const body = descendant(parser.parse(xml) as XmlNode, 'Envelope', 'Body')
  if (body === undefined) {
    throw new Error('not a SOAP envelope')
  }
  return body
}

function required(value: string | undefined, what: string): string {
  if (value === undefined || value === '') {
    throw new Error(`no ${what} in the answer`)
  }
  return value
}

export function parseCreateShellResponse(xml: string): string {
  const selectors = children(
    descendant(parseBody(xml), 'ResourceCreated', 'ReferenceParameters', 'SelectorSet'),
    'Selector'
  )
  return required(text(selectors.find(selector => attribute(selector, 'Name') === 'ShellId')), 'shell id')
}

export function parseCommandResponse(xml: string): string {
  return required(text(descendant(parseBody(xml), 'CommandResponse', 'CommandId')), 'command id')
}

export interface ReceivedOutput {
  readonly stdout: Buffer
  readonly stderr: Buffer
  /** set once the command has exited */
  readonly exitCode?: number
}

export function parseReceiveResponse(xml: string): ReceivedOutput {
  const response = descendant(parseBody(xml), 'ReceiveResponse')
  if (response === undefined) {
    throw new Error('no ReceiveResponse in the answer')
  }
  const output: Record<'stdout' | 'stderr', Buffer[]> = { stdout: [], stderr: [] }
  for (const stream of children(response, 'Stream')) {
    const name = attribute(stream, 'Name')
    if (name === 'stdout' || name === 'stderr') {
      output[name].push(Buffer.from(text(stream) ?? '', 'base64'))
    }
  }

  const state = descendant(response, 'CommandState')
  let exitCode: number | undefined
  if (attribute(state, 'State') === COMMAND_STATE_DONE) {
    exitCode = Number(required(text(descendant(state, 'ExitCode')), 'exit code'))
  }
  return { stdout: Buffer.concat(output.stdout), stderr: Buffer.concat(output.stderr), exitCode }
}

/** The fault of an answer, `undefined` when it is not a SOAP fault. */
export function parseFault(xml: string): WinrmFault | undefined {
  let fault: XmlNode | undefined
  try {
    fault = descendant(parseBody(xml), 'Fault')
  } catch {
    // not XML, or not a SOAP envelope: not a fault
    return undefined
  }
  if (fault === undefined) {
    return undefined
  }
  const wsmanFault = descendant(fault, 'Detail', 'WSManFault')
  const wsmanCode = Number(attribute(wsmanFault, 'Code'))
  const message = text(descendant(wsmanFault, 'Message')) ?? text(descendant(fault, 'Reason', 'Text'))
  return {
    code: text(descendant(fault, 'Code', 'Subcode', 'Value')) ?? text(descendant(fault, 'Code', 'Value')) ?? 'unknown',
    wsmanCode: Number.isNaN(wsmanCode) ? undefined : wsmanCode,
    message: message?.trim() ?? 'no message in the fault',
  }
}
