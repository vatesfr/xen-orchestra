import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  getOverallPercentage,
  isSecurityRelease,
  parseAptSize,
  parseDescriptions,
  parsePrintUris,
  parseStatusFdLine,
  parseUpgradableList,
} from './parse.mjs'

// =============================================================================
// parseUpgradableList
// =============================================================================

describe('parseUpgradableList', () => {
  it('returns empty array for empty input', () => {
    assert.deepStrictEqual(parseUpgradableList(''), [])
  })

  it('returns empty array for "Listing..." only', () => {
    assert.deepStrictEqual(parseUpgradableList('Listing...\n'), [])
  })

  it('parses a single upgradable package', () => {
    const input = `Listing...
libgnutls30/stable 3.7.1-5+deb12u6 amd64 [upgradable from: 3.7.1-5+deb12u5]
`
    const result = parseUpgradableList(input)
    assert.equal(result.length, 1)
    assert.deepStrictEqual(result[0], {
      name: 'libgnutls30',
      release: 'stable',
      version: '3.7.1-5+deb12u6',
      installedVersion: '3.7.1-5+deb12u5',
    })
  })

  it('parses multiple upgradable packages', () => {
    const input = `Listing...
libgnutls30/stable 3.7.1-5+deb12u6 amd64 [upgradable from: 3.7.1-5+deb12u5]
curl/stable-security 7.88.1-10+deb12u8 amd64 [upgradable from: 7.88.1-10+deb12u7]
`
    const result = parseUpgradableList(input)
    assert.equal(result.length, 2)
    assert.equal(result[0]!.name, 'libgnutls30')
    assert.equal(result[1]!.name, 'curl')
  })

  it('handles multiple sources (comma-separated release)', () => {
    const input = `Listing...
linux-image-amd64/stable,stable-security 6.1.119-1 amd64 [upgradable from: 6.1.112-1]
`
    const result = parseUpgradableList(input)
    assert.equal(result.length, 1)
    assert.equal(result[0]!.release, 'stable,stable-security')
    assert.equal(result[0]!.version, '6.1.119-1')
  })

  it('skips malformed lines gracefully', () => {
    const input = `Listing...
this is not a valid line
libgnutls30/stable 3.7.1-5+deb12u6 amd64 [upgradable from: 3.7.1-5+deb12u5]
another bad line
`
    const result = parseUpgradableList(input)
    assert.equal(result.length, 1)
    assert.equal(result[0]!.name, 'libgnutls30')
  })

  it('skips WARNING lines', () => {
    const input = `WARNING: apt does not have a stable CLI interface. Use with caution in scripts.
Listing...
curl/stable 7.88.1-10+deb12u8 amd64 [upgradable from: 7.88.1-10+deb12u7]
`
    const result = parseUpgradableList(input)
    assert.equal(result.length, 1)
    assert.equal(result[0]!.name, 'curl')
  })
})

// =============================================================================
// parseDescriptions
// =============================================================================

describe('parseDescriptions', () => {
  it('returns empty map for empty input', () => {
    assert.equal(parseDescriptions('').size, 0)
  })

  it('parses multiple packages', () => {
    const input = `Package: curl
Version: 7.88.1-10+deb12u8
Description: command line tool for transferring data
Size: 443824

Package: libgnutls30
Version: 3.7.1-5+deb12u6
Description: GNU TLS library
`
    assert.deepStrictEqual(
      parseDescriptions(input),
      new Map([
        ['curl', 'command line tool for transferring data'],
        ['libgnutls30', 'GNU TLS library'],
      ])
    )
  })

  it('defaults to an empty description', () => {
    assert.equal(parseDescriptions('Package: minimal-pkg\nVersion: 1.0\n').get('minimal-pkg'), '')
  })

  it('handles Description-en field (Debian 13+)', () => {
    const input = `Package: curl
Version: 8.14.1-2+deb13u2
Description-en: command line tool for transferring data with URL syntax
`
    assert.equal(parseDescriptions(input).get('curl'), 'command line tool for transferring data with URL syntax')
  })

  it('keeps only first entry when package appears multiple times', () => {
    const input = `Package: curl
Version: 7.88.1-10+deb12u8
Description: newer version

Package: curl
Version: 7.88.1-10+deb12u7
Description: older version
`
    assert.deepStrictEqual(parseDescriptions(input), new Map([['curl', 'newer version']]))
  })
})

// =============================================================================
// parseStatusFdLine
// =============================================================================

describe('parseStatusFdLine', () => {
  it('returns undefined for other lines', () => {
    assert.equal(parseStatusFdLine('pmconffile:/etc/foo:bar:baz'), undefined)
    assert.equal(parseStatusFdLine(''), undefined)
    assert.equal(parseStatusFdLine('some random text'), undefined)
  })

  it('parses the download progress', () => {
    assert.deepStrictEqual(parseStatusFdLine('dlstatus:3:21.4667:Retrieving file 3 of 4'), {
      phase: 'download',
      percentage: 21.47,
      item: '3',
      message: 'Retrieving file 3 of 4',
      isError: false,
    })
  })

  it('parses the installation progress', () => {
    assert.deepStrictEqual(parseStatusFdLine('pmstatus:zlib1g:7.6923:Unpacking zlib1g (amd64)'), {
      phase: 'install',
      percentage: 7.69,
      item: 'zlib1g',
      message: 'Unpacking zlib1g (amd64)',
      isError: false,
    })
    assert.deepStrictEqual(parseStatusFdLine('pmstatus:dpkg-exec:0.0000:Running dpkg'), {
      phase: 'install',
      percentage: 0,
      item: 'dpkg-exec',
      message: 'Running dpkg',
      isError: false,
    })
  })

  it('names a package of a foreign architecture without its architecture', () => {
    assert.equal(parseStatusFdLine('pmstatus:libc6:35.8491:Unpacking libc6 (i386)')?.item, 'libc6')
  })

  it('parses the failure of the installation of a package', () => {
    assert.deepStrictEqual(
      parseStatusFdLine(
        'pmerror:xo-failing-test:60.0000:installed xo-failing-test package post-installation script subprocess returned error exit status 1'
      ),
      {
        phase: 'install',
        percentage: 60,
        item: 'xo-failing-test',
        message: 'installed xo-failing-test package post-installation script subprocess returned error exit status 1',
        isError: true,
      }
    )
  })

  it('keeps the colons of the message', () => {
    assert.equal(parseStatusFdLine('pmstatus:curl:50.0000:a: b')?.message, 'a: b')
  })

  it('returns undefined for malformed lines', () => {
    assert.equal(parseStatusFdLine('pmstatus:curl'), undefined)
    assert.equal(parseStatusFdLine('dlstatus:1:notanumber:msg'), undefined)
  })
})

// =============================================================================
// getOverallPercentage
// =============================================================================

describe('getOverallPercentage', () => {
  it('maps the download to the first half', () => {
    assert.equal(getOverallPercentage({ phase: 'download', percentage: 0 }, true), 0)
    assert.equal(getOverallPercentage({ phase: 'download', percentage: 100 }, true), 50)
  })

  it('maps the installation to the second half after a download', () => {
    assert.equal(getOverallPercentage({ phase: 'install', percentage: 0 }, true), 50)
    assert.equal(getOverallPercentage({ phase: 'install', percentage: 100 }, true), 100)
  })

  it('maps the installation to the whole progress without download', () => {
    assert.equal(getOverallPercentage({ phase: 'install', percentage: 40 }, false), 40)
  })
})

// =============================================================================
// isSecurityRelease
// =============================================================================

describe('isSecurityRelease', () => {
  it('detects the security releases of Debian', () => {
    assert.equal(isSecurityRelease('stable-security'), true)
    assert.equal(isSecurityRelease('bookworm-security'), true)
    assert.equal(isSecurityRelease('oldstable-security'), true)
  })

  it('detects a security release among several releases', () => {
    assert.equal(isSecurityRelease('stable,stable-security'), true)
  })

  it('ignores the other releases', () => {
    assert.equal(isSecurityRelease('stable'), false)
    assert.equal(isSecurityRelease('stable-updates,stable'), false)
    assert.equal(isSecurityRelease('bookworm'), false)
  })
})

// =============================================================================
// parseAptSize
// =============================================================================

describe('parseAptSize', () => {
  it('converts the SI units of apt', () => {
    assert.equal(parseAptSize('189 kB'), 189_000)
    assert.equal(parseAptSize('23.3 MB'), 23_300_000)
    assert.equal(parseAptSize('1,234 kB'), 1_234_000)
    assert.equal(parseAptSize('512 B'), 512)
    assert.equal(parseAptSize('1.5 GB'), 1_500_000_000)
  })

  it('returns undefined for anything else', () => {
    assert.equal(parseAptSize('many'), undefined)
    assert.equal(parseAptSize('12 KiB'), undefined)
  })
})

// =============================================================================
// parsePrintUris
// =============================================================================

describe('parsePrintUris', () => {
  const EMPTY_PLAN = { upgraded: [], newlyInstalled: [], downloadSize: 0, additionalDiskSpace: 0 }

  it('returns an empty plan when there is nothing to do', () => {
    const input = `Reading package lists...
Building dependency tree...
Reading state information...
Calculating upgrade...
0 upgraded, 0 newly installed, 0 to remove and 0 not upgraded.
`
    assert.deepStrictEqual(parsePrintUris(input), EMPTY_PLAN)
  })

  it('parses the package lists, the download size and the disk space', () => {
    const input = `Reading package lists...
Building dependency tree...
Reading state information...
The following NEW packages will be installed:
  libfoo1
The following packages will be upgraded:
  libc6 libpam0g
  patch
2 upgraded, 1 newly installed, 0 to remove and 45 not upgraded.
Need to get 2,857 kB of archives.
After this operation, 189 kB of additional disk space will be used.
'http://security.debian.org/debian-security/pool/updates/main/g/glibc/libc6_2.36-9%2bdeb12u15_amd64.deb' libc6_2.36-9+deb12u15_amd64.deb 2733956 SHA256:abc
'http://deb.debian.org/debian/pool/main/p/patch/patch_2.7.6-7%2bdeb12u1_amd64.deb' patch_2.7.6-7+deb12u1_amd64.deb 123080 MD5Sum:def
`
    assert.deepStrictEqual(parsePrintUris(input), {
      upgraded: ['libc6', 'libpam0g', 'patch'],
      newlyInstalled: ['libfoo1'],
      downloadSize: 2733956 + 123080,
      additionalDiskSpace: 189_000,
    })
  })

  it('reports freed disk space as a negative number', () => {
    const input = `The following packages will be upgraded:
  foo
After this operation, 1,024 kB disk space will be freed.
`
    assert.deepStrictEqual(parsePrintUris(input), {
      ...EMPTY_PLAN,
      upgraded: ['foo'],
      additionalDiskSpace: -1_024_000,
    })
  })

  it('counts no download for a package already in the cache', () => {
    const input = `The following packages will be upgraded:
  foo
1 upgraded, 0 newly installed, 0 to remove and 0 not upgraded.
Need to get 0 B/123 kB of archives.
After this operation, 0 B of additional disk space will be used.
`
    assert.deepStrictEqual(parsePrintUris(input), { ...EMPTY_PLAN, upgraded: ['foo'] })
  })
})
