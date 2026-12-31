export type SmbLocation = {
  host: string
  share: string
  /** path in the share, `/` separated, without leading nor trailing separator */
  path: string
}

function invalidPath(windowsPath: string): TypeError {
  return new TypeError(`cannot map the Windows path ${JSON.stringify(windowsPath)} to a SMB location`)
}

/**
 * Maps a path of a file of a Windows host to where SMB serves it: the administrative share of its drive
 * (`C:\dir\file.vhdx` → `C$`), or the share a UNC path already names.
 *
 * @param windowsPath - absolute path, as the host reports it
 * @param host - address of the host, used for the paths on its own drives
 */
export function toSmbLocation(windowsPath: string, host: string): SmbLocation {
  const segments = windowsPath.split(/[\\/]/)

  // `\\server\share\dir\file`, but not the device paths `\\?\…` and `\\.\…`
  if (segments.length >= 4 && segments[0] === '' && segments[1] === '') {
    const [, , server, share, ...rest] = segments
    if (server === '' || server === '?' || server === '.' || share === '') {
      throw invalidPath(windowsPath)
    }
    return { host: server, share, path: joinSegments(rest, windowsPath) }
  }

  // `C:\dir\file`
  if (segments.length >= 2 && /^[A-Za-z]:$/.test(segments[0])) {
    const [drive, ...rest] = segments
    return { host, share: drive[0].toUpperCase() + '$', path: joinSegments(rest, windowsPath) }
  }

  throw invalidPath(windowsPath)
}

function joinSegments(segments: readonly string[], windowsPath: string): string {
  // trailing separators are ignored
  let end = segments.length
  while (end > 0 && segments[end - 1] === '') {
    end--
  }
  const kept = segments.slice(0, end)
  if (kept.some(segment => segment === '' || segment === '.' || segment === '..')) {
    throw invalidPath(windowsPath)
  }
  return kept.join('/')
}
