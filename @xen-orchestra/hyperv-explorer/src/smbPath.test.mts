import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { toSmbLocation } from './smbPath.mjs'

const HOST = '192.168.1.66'

describe('toSmbLocation', () => {
  it('maps a path on a drive to the administrative share of this drive', () => {
    assert.deepEqual(toSmbLocation('C:\\dir\\file.vhdx', HOST), { host: HOST, share: 'C$', path: 'dir/file.vhdx' })
    assert.deepEqual(toSmbLocation('d:\\file.vhdx', HOST), { host: HOST, share: 'D$', path: 'file.vhdx' })
    assert.deepEqual(toSmbLocation('E:\\Hyper-V\\Virtual Hard Disks\\vm 1_0A1B.avhdx', HOST), {
      host: HOST,
      share: 'E$',
      path: 'Hyper-V/Virtual Hard Disks/vm 1_0A1B.avhdx',
    })
  })

  it('maps a cluster shared volume like any path of the system drive', () => {
    assert.deepEqual(toSmbLocation('C:\\ClusterStorage\\Volume1\\vm\\disk.vhdx', HOST), {
      host: HOST,
      share: 'C$',
      path: 'ClusterStorage/Volume1/vm/disk.vhdx',
    })
  })

  it('maps a UNC path to its own server and share', () => {
    assert.deepEqual(toSmbLocation('\\\\server\\share\\dir\\file.vhdx', HOST), {
      host: 'server',
      share: 'share',
      path: 'dir/file.vhdx',
    })
    assert.deepEqual(toSmbLocation('\\\\sofs.lab.local\\vms$\\file.vhdx', HOST), {
      host: 'sofs.lab.local',
      share: 'vms$',
      path: 'file.vhdx',
    })
  })

  it('ignores trailing separators', () => {
    assert.deepEqual(toSmbLocation('C:\\dir\\', HOST), { host: HOST, share: 'C$', path: 'dir' })
    assert.deepEqual(toSmbLocation('C:\\', HOST), { host: HOST, share: 'C$', path: '' })
    assert.deepEqual(toSmbLocation('\\\\server\\share\\dir\\\\', HOST), { host: 'server', share: 'share', path: 'dir' })
    assert.deepEqual(toSmbLocation('\\\\server\\share\\', HOST), { host: 'server', share: 'share', path: '' })
  })

  it('accepts mixed separators', () => {
    assert.deepEqual(toSmbLocation('C:/dir\\sub/file.vhdx', HOST), {
      host: HOST,
      share: 'C$',
      path: 'dir/sub/file.vhdx',
    })
    assert.deepEqual(toSmbLocation('//server/share\\file.vhdx', HOST), {
      host: 'server',
      share: 'share',
      path: 'file.vhdx',
    })
  })

  it('refuses what is not an absolute path of a file system', () => {
    for (const path of [
      '',
      'file.vhdx',
      'dir\\file.vhdx',
      '\\dir\\file.vhdx',
      'C:',
      'C:file.vhdx',
      'CD:\\file.vhdx',
      '\\\\server',
      '\\\\server\\',
      '\\\\\\share\\file.vhdx',
      '\\\\?\\C:\\file.vhdx',
      '\\\\.\\PhysicalDrive1',
      'C:\\dir\\..\\file.vhdx',
      'C:\\dir\\\\file.vhdx',
      // `Path` of a pass-through disk
      'Disk 2 16.00 MB Bus 0 Lun 0 Target 1',
    ]) {
      assert.throws(() => toSmbLocation(path, HOST), TypeError, path)
    }
  })
})
