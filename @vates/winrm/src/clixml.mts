import { XMLParser } from 'fast-xml-parser'

// Windows PowerShell, when its output is not a console, serializes what it
// writes on stderr (errors, warnings…) as CLIXML:
//
//   #< CLIXML
//   <Objs Version="1.1.0.1" xmlns="…"><S S="Error">message_x000D__x000A_</S>…<Obj S="progress">…</Obj></Objs>
//
// Text written directly on stderr (native commands, `[Console]::Error`) is not
// serialized and may surround it.

const HEADER = /#< CLIXML\r?\n/g
const DOCUMENT = /<Objs [^>]*>.*?<\/Objs>/gs
// characters which are not allowed in XML, and `_` itself when ambiguous, are escaped as `_xHHHH_` (UTF-16 code unit)
const ESCAPED_CHARACTER = /_x([0-9A-Fa-f]{4})_/g

const TEXT = '#text'
const STREAM = '@S'

const parser = new XMLParser({
  attributeNamePrefix: '@',
  ignoreAttributes: false,
  alwaysCreateTextNode: true,
  isArray: (_name, jPath) => jPath === 'Objs.S',
  parseAttributeValue: false,
  parseTagValue: false,
  textNodeName: TEXT,
  // the messages are indented
  trimValues: false,
})

function decodeDocument(xml: string): string {
  const strings: unknown = (parser.parse(xml) as { Objs?: { S?: unknown } }).Objs?.S
  if (!Array.isArray(strings)) {
    // only records which are not messages (progress, information)
    return ''
  }
  return (strings as Record<string, unknown>[])
    .map(string => {
      const message = String(string[TEXT] ?? '').replace(ESCAPED_CHARACTER, (_, code: string) =>
        String.fromCharCode(Number.parseInt(code, 16))
      )
      const stream = String(string[STREAM])
      // the lines of an error carry their line break, the messages of the other streams (warning, verbose, debug) do not
      return stream === 'Error' ? message : `${stream.toUpperCase()}: ${message}\r\n`
    })
    .join('')
}

/**
 * Makes the stderr of PowerShell readable: the CLIXML documents are replaced
 * by the messages they contain, the rest is kept as is.
 */
export function decodeClixml(stderr: string): string {
  return stderr.replace(HEADER, '').replace(DOCUMENT, decodeDocument)
}
