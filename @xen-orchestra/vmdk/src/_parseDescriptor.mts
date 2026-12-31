export interface VmdkExtent {
  /** `RW`, `RDONLY` or `NOACCESS` */
  readonly access: string
  readonly sizeSectors: number
  /** `SPARSE`, `FLAT`, `VMFS`, `VMFSSPARSE`, `SESPARSE`, `ZERO`... */
  readonly type: string
  /** as written by the tool that created the disk, a renamed or exported file has another name */
  readonly fileName: string | undefined
  readonly offsetSectors: number | undefined
}

export interface VmdkDescriptor {
  /** content id, in lower case */
  readonly cid: string
  /** content id of the parent, in lower case, `ffffffff` when there is none */
  readonly parentCid: string | undefined
  readonly parentFileNameHint: string | undefined
  readonly createType: string
  readonly extents: VmdkExtent[]
}

const EXTENT_REGEX = /^([a-z]+)\s+(\d+)\s+([a-z]+)(?:\s+"(.*)"(?:\s+(\d+))?)?$/i

/**
 * Parses the text descriptor of a VMDK, either embedded in an extent or in its own file.
 *
 * The keywords are accepted in any case, the values are returned as they are written.
 *
 * @param content the descriptor, an embedded one can still have its padding
 */
export function parseDescriptor(content: string): VmdkDescriptor {
  // an embedded descriptor is padded with zeros up to the size of its area
  const [text] = content.split('\0', 1)
  const properties = new Map<string, string>()
  const extents: VmdkExtent[] = []

  for (const rawLine of text.split('\n')) {
    const line = rawLine.trim()
    if (line === '' || line.startsWith('#')) {
      continue
    }

    const extent = EXTENT_REGEX.exec(line)
    if (extent !== null) {
      const [, access, size, type, fileName, offset] = extent
      extents.push({
        access: access.toUpperCase(),
        sizeSectors: Number(size),
        type: type.toUpperCase(),
        fileName,
        offsetSectors: offset === undefined ? undefined : Number(offset),
      })
      continue
    }

    // a value can contain other `=`, a path for instance
    const separator = line.indexOf('=')
    if (separator !== -1) {
      const key = line.slice(0, separator).trim().toLowerCase()
      const value = line.slice(separator + 1).trim()
      properties.set(key, value.replace(/^"(.*)"$/, '$1'))
    }
  }

  const getRequired = (name: string): string => {
    const value = properties.get(name.toLowerCase())
    if (value === undefined || value === '') {
      throw new Error(`invalid VMDK descriptor, ${name} is missing`)
    }
    return value
  }

  const cid = getRequired('CID').toLowerCase()
  const createType = getRequired('createType')
  if (extents.length === 0) {
    throw new Error('invalid VMDK descriptor, the description of the extent is missing')
  }
  return {
    cid,
    parentCid: properties.get('parentcid')?.toLowerCase(),
    parentFileNameHint: properties.get('parentfilenamehint'),
    createType,
    extents,
  }
}
