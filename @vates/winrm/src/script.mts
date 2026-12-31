// How a script travels: a command line cannot carry it (a 64 KiB script, once
// in UTF-16 and base64 for `-EncodedCommand`, is far beyond the 32767
// characters of a Windows command line), so the command line is a small, fixed
// bootstrap which reads the script from the standard input of the process.

/**
 * - the progress records are disabled before anything else: PowerShell would
 *   write them on stderr
 * - the standard input is read as bytes and decoded as UTF-8, whatever the
 *   input encoding of the console is
 * - `exit` in the script ends the process: its exit code is the one of the
 *   command; an uncaught terminating error ends it with 1
 */
export const BOOTSTRAP = [
  "$ProgressPreference = 'SilentlyContinue'",
  'Invoke-Expression (New-Object System.IO.StreamReader([Console]::OpenStandardInput(), [Text.Encoding]::UTF8)).ReadToEnd()',
  '',
].join('\n')

export const POWERSHELL_COMMAND = 'powershell.exe'

/** `-EncodedCommand` takes the base64 of the UTF-16LE command */
export const POWERSHELL_ARGUMENTS = `-NoProfile -NonInteractive -EncodedCommand ${Buffer.from(BOOTSTRAP, 'utf16le').toString('base64')}`

/**
 * Bytes of standard input per Send operation. In base64 in the envelope, they
 * fit in the smallest default limit of a request (`MaxEnvelopeSizekb`: 150
 * before Windows Server 2012, 500 since).
 */
export const STDIN_CHUNK_SIZE = 64 * 1024

/** The standard input of the bootstrap: the script in UTF-8, in at least one chunk. */
export function encodeScript(script: string, chunkSize: number = STDIN_CHUNK_SIZE): Buffer[] {
  const bytes = Buffer.from(script, 'utf8')
  const chunks: Buffer[] = []
  let offset = 0
  do {
    chunks.push(bytes.subarray(offset, offset + chunkSize))
    offset += chunkSize
  } while (offset < bytes.length)
  return chunks
}
