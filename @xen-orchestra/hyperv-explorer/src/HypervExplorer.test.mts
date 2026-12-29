import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { CHECKPOINT_STDOUT, INVENTORY_STDOUT, VM_NOT_FOUND_STDOUT } from './fixtures/inventory.fixture.mjs'
import { HypervExplorer } from './HypervExplorer.mjs'
import { buildScript, HypervError } from './powershell.mjs'
import { CREATE_CHECKPOINT, GET_VM_METADATA, GET_VM_STATE, REQUEST_SHUTDOWN, TURN_OFF } from './scripts.mjs'
import type { PowerShellHost } from './types.mjs'

const VM_ID = '8084f4a1-fc2f-47ad-beed-f6cedb79365a'

function explorerAnswering(stdout: string): HypervExplorer {
  return new HypervExplorer({ powerShell: { runPowerShell: async () => ({ exitCode: 0, stdout, stderr: '' }) } })
}

type RawObject = Record<string, unknown>
type RawVm = RawObject & { disks: Array<RawObject & { chain: RawObject[] }>; nics: RawObject[] }

// the VMs of the recorded inventory, which a test may alter
function rawVms(): RawVm[] {
  return JSON.parse(INVENTORY_STDOUT).result.vms
}
function rawVm(name: string): RawVm {
  const vm = rawVms().find(vm => vm.name === name)
  assert.ok(vm)
  return vm
}
function explorerOfVm(vm: unknown): HypervExplorer {
  return explorerAnswering(JSON.stringify({ ok: true, result: vm }))
}

describe('HypervExplorer#getInventory', () => {
  it('shapes the inventory of a real host', async () => {
    const inventory = await explorerAnswering(INVENTORY_STDOUT).getInventory()

    assert.deepEqual(inventory.host, {
      computerName: 'XO-HYPERV-01',
      caption: 'Microsoft Windows Server 2022 Datacenter Evaluation',
      version: '10.0.20348',
      build: '20348',
      isClusterNode: false,
      clusterName: undefined,
    })
    assert.deepEqual(inventory.switches, [
      { id: '5d745ecf-993d-4e6c-93c9-e65b704c3ccb', name: 'xo-external', type: 'External' },
    ])
    assert.deepEqual(
      inventory.vms.map(vm => vm.name),
      ['xo-hv-linux', 'xo-hvx-gen1-éà日本', 'xo-hvx-gen2']
    )

    const [linux, gen1, gen2] = inventory.vms
    assert.deepEqual(linux, {
      id: '1e8398fc-336c-4f87-a41a-287049c48c5f',
      name: 'xo-hv-linux',
      notes: '',
      state: 'Running',
      powerState: 'poweredOn',
      generation: 2,
      firmware: 'uefi',
      secureBoot: true,
      cpus: 2,
      memory: 1073741824,
      checkpointCount: 0,
      currentCheckpointId: undefined,
      disks: [
        {
          key: 'scsi0:0',
          label: 'Hard Drive on SCSI controller number 0 at location 0',
          controllerType: 'SCSI',
          controllerNumber: 0,
          controllerLocation: 0,
          capacity: 8589934592,
          chainPaths: ['C:\\HyperV\\xo-hv-linux\\xo-hv-linux-os.vhdx'],
          format: 'vhdx',
          isPassThrough: false,
          isShared: false,
          error: undefined,
        },
        {
          key: 'scsi0:1',
          label: 'Hard Drive on SCSI controller number 0 at location 1',
          controllerType: 'SCSI',
          controllerNumber: 0,
          controllerLocation: 1,
          capacity: 2147483648,
          chainPaths: ['C:\\HyperV\\xo-hv-linux\\xo-hv-linux-data.vhdx'],
          format: 'vhdx',
          isPassThrough: false,
          isShared: false,
          error: undefined,
        },
      ],
      nics: [
        {
          key: '034E22FB-2B6B-403F-A70C-ACED5CEC5955',
          label: 'Network Adapter',
          macAddress: '00:15:5d:01:42:01',
          isDynamicMac: true,
          switchId: '5d745ecf-993d-4e6c-93c9-e65b704c3ccb',
          switchName: 'xo-external',
          vlan: undefined,
          ipAddresses: ['192.168.1.10', '2a01:e0a:e6a:9500:215:5dff:fe01:4201', 'fe80::215:5dff:fe01:4201'],
        },
      ],
    })

    assert.equal(gen1.firmware, 'bios')
    assert.equal(gen1.powerState, 'poweredOff')
    assert.deepEqual(
      gen1.disks.map(disk => [disk.key, disk.format]),
      [
        ['ide0:0', 'vhd'],
        ['scsi0:0', 'vhdx'],
      ]
    )
    assert.deepEqual(
      gen1.nics.map(({ macAddress, isDynamicMac, switchName, vlan }) => ({
        macAddress,
        isDynamicMac,
        switchName,
        vlan,
      })),
      [
        // never started: its dynamic address is not assigned yet
        { macAddress: undefined, isDynamicMac: true, switchName: undefined, vlan: undefined },
        { macAddress: '00:15:5d:aa:bb:01', isDynamicMac: false, switchName: 'xo-external', vlan: 42 },
      ]
    )

    assert.equal(gen2.notes, 'line one\nline "two" with \'quotes\'')
    assert.equal(gen2.checkpointCount, 2)
    assert.equal(gen2.currentCheckpointId, 'd7e2688f-a055-41ba-bda8-05edc3c1f97e')
    // base first, attached file last
    assert.deepEqual(gen2.disks[0].chainPaths, [
      'C:\\xo-hvx\\gen2-os.vhdx',
      'C:\\xo-hvx\\gen2-os_39EDED0D-E942-459B-9C37-6A880154B882.avhdx',
      'C:\\xo-hvx\\gen2-os_04EE9BB8-9893-40B3-892B-47EBF0253221.avhdx',
    ])
    assert.equal('chain' in gen2.disks[0], false)
    assert.equal('checkpoints' in gen2, false)
  })

  it('accepts the single values PowerShell 5.1 may output in place of arrays of one element', async () => {
    const [vm] = rawVms()
    const result = {
      host: { computerName: 'h', caption: 'c', version: '10.0.1', build: '1', clusterName: 'cluster1' },
      switches: { id: 's', name: 'switch', type: 'Private' },
      vms: { ...vm, disks: { ...vm.disks[0], chain: vm.disks[0].chain[0] }, nics: vm.nics[0], checkpoints: null },
    }
    const inventory = await explorerOfVm(result).getInventory()
    assert.equal(inventory.host.isClusterNode, true)
    assert.equal(inventory.host.clusterName, 'cluster1')
    assert.deepEqual(inventory.switches, [{ id: 's', name: 'switch', type: 'Private' }])
    assert.equal(inventory.vms.length, 1)
    assert.deepEqual(inventory.vms[0].disks[0].chainPaths, ['C:\\HyperV\\xo-hv-linux\\xo-hv-linux-os.vhdx'])
    assert.equal(inventory.vms[0].nics.length, 1)
    assert.equal(inventory.vms[0].checkpointCount, 0)
  })
})

describe('HypervExplorer#getVmMetadata', () => {
  it('details the files of the chains and the checkpoints', async () => {
    const metadata = await explorerOfVm(rawVm('xo-hvx-gen2')).getVmMetadata(VM_ID)

    const [osDisk] = metadata.disks
    assert.deepEqual(
      osDisk.chain.map(file => file.path),
      osDisk.chainPaths
    )
    assert.deepEqual(osDisk.chain[0], {
      path: 'C:\\xo-hvx\\gen2-os.vhdx',
      parentPath: undefined,
      vhdType: 'Dynamic',
      fileSize: 4194304,
      size: 1073741824,
      blockSize: 33554432,
      logicalSectorSize: 512,
      physicalSectorSize: 4096,
      diskIdentifier: osDisk.chain[0].diskIdentifier,
    })
    assert.equal(osDisk.chain[1].vhdType, 'Differencing')
    assert.equal(osDisk.chain[1].parentPath, osDisk.chainPaths[0])
    assert.equal(osDisk.chain[2].parentPath, osDisk.chainPaths[1])

    assert.equal(metadata.checkpoints.length, 2)
    const [first, second] = metadata.checkpoints
    assert.equal(first.name, 'first')
    assert.equal(first.parentCheckpointId, undefined)
    assert.equal(first.checkpointType, 'Standard')
    assert.ok(Number.isFinite(Date.parse(first.creationTime)))
    assert.equal(second.parentCheckpointId, first.id)
  })

  it('puts the boot disk of the firmware first, then orders by controller', async () => {
    const vm = rawVm('xo-hvx-gen2')
    const [disk] = vm.disks
    const diskAt = (controllerType: string, controllerNumber: number, controllerLocation: number): RawObject => ({
      ...disk,
      key: `${controllerType.toLowerCase()}${controllerNumber}:${controllerLocation}`,
      controllerType,
      controllerNumber,
      controllerLocation,
    })
    const disks = [
      diskAt('SCSI', 1, 0),
      diskAt('SCSI', 0, 10),
      diskAt('SCSI', 0, 2),
      diskAt('IDE', 1, 0),
      diskAt('IDE', 0, 1),
    ]

    const keys = async (bootDiskKey: string | null): Promise<string[]> =>
      (await explorerOfVm({ ...vm, disks, bootDiskKey }).getVmMetadata(VM_ID)).disks.map(disk => disk.key)

    assert.deepEqual(await keys('scsi0:10'), ['scsi0:10', 'ide0:1', 'ide1:0', 'scsi0:2', 'scsi1:0'])
    // generation 1, or no disk in the boot order
    assert.deepEqual(await keys(null), ['ide0:1', 'ide1:0', 'scsi0:2', 'scsi0:10', 'scsi1:0'])
  })

  it('reports the disks which cannot be imported as they are', async () => {
    const vm = rawVm('xo-hvx-gen2')
    const [disk] = vm.disks
    const [attachedFile, parentFile] = disk.chain
    const disks = [
      { ...disk, key: 'scsi0:0', isPassThrough: true, chain: [] },
      { ...disk, key: 'scsi0:1', isShared: true, chain: [{ ...attachedFile, parentPath: null, vhdFormat: 'VHDSet' }] },
      // the base of the chain could not be read
      {
        ...disk,
        key: 'scsi0:2',
        chain: [attachedFile, parentFile],
        failedPath: '\\\\nas\\share\\base.vhdx',
        error: 'Access is denied.',
      },
    ]
    const metadata = await explorerOfVm({ ...vm, disks, bootDiskKey: null }).getVmMetadata(VM_ID)

    assert.equal(metadata.disks[0].isPassThrough, true)
    assert.deepEqual(metadata.disks[0].chainPaths, [])
    assert.equal(metadata.disks[0].capacity, undefined)
    assert.equal(metadata.disks[0].format, undefined)

    assert.equal(metadata.disks[1].isShared, true)
    assert.equal(metadata.disks[1].format, 'vhdset')

    assert.equal(metadata.disks[2].error, 'Access is denied.')
    assert.deepEqual(metadata.disks[2].chainPaths, ['\\\\nas\\share\\base.vhdx', parentFile.path, attachedFile.path])
    assert.equal(metadata.disks[2].chain.length, 2)
    assert.equal(metadata.disks[2].capacity, 1073741824)
  })

  it('normalizes the states which are neither running nor off', async () => {
    const vm = rawVm('xo-hvx-gen2')
    for (const [state, powerState] of [
      ['Saved', 'suspended'],
      ['Paused', 'suspended'],
      ['FastSaved', 'suspended'],
      ['OffCritical', 'poweredOff'],
      ['Starting', 'poweredOn'],
      ['Stopping', 'poweredOn'],
      ['RunningCritical', 'poweredOn'],
    ]) {
      const metadata = await explorerOfVm({ ...vm, state }).getVmMetadata(VM_ID)
      assert.equal(metadata.state, state)
      assert.equal(metadata.powerState, powerState, state)
    }
  })

  it('throws VM_NOT_FOUND, and sends the id as data', async () => {
    const vmId = `'; Remove-VM * -Force; '`
    const scripts: string[] = []
    const powerShell: PowerShellHost = {
      async runPowerShell(script) {
        scripts.push(script)
        return { exitCode: 0, stdout: VM_NOT_FOUND_STDOUT, stderr: '' }
      },
    }
    await assert.rejects(
      new HypervExplorer({ powerShell }).getVmMetadata(vmId),
      (error: unknown) => error instanceof HypervError && error.code === 'VM_NOT_FOUND' && error.vmId === vmId
    )
    assert.deepEqual(scripts, [buildScript(GET_VM_METADATA, { vmId })])
    assert.equal(scripts[0].includes('Remove-VM'), false)
  })
})

describe('HypervExplorer#createCheckpoint', () => {
  it('returns the id and the name of the checkpoint, and sends the name as data', async () => {
    const name = '$(Remove-VM * -Force) `"; \'x'
    const scripts: string[] = []
    const powerShell: PowerShellHost = {
      async runPowerShell(script) {
        scripts.push(script)
        return { exitCode: 0, stdout: CHECKPOINT_STDOUT, stderr: '' }
      },
    }
    assert.deepEqual(await new HypervExplorer({ powerShell }).createCheckpoint(VM_ID, name), {
      id: '042581ac-c1e7-486e-aeb1-a23618414eb4',
      name: 'x',
    })
    assert.deepEqual(scripts, [buildScript(CREATE_CHECKPOINT, { vmId: VM_ID, name })])
    assert.equal(scripts[0].includes('Remove-VM'), false)
  })
})

describe('HypervExplorer#shutdownVm', () => {
  const SCRIPT_NAMES = new Map([
    [buildScript(REQUEST_SHUTDOWN, { vmId: VM_ID }), 'request'],
    [buildScript(GET_VM_STATE, { vmId: VM_ID }), 'state'],
    [buildScript(TURN_OFF, { vmId: VM_ID }), 'turnOff'],
  ])

  // a host which answers each script with the next of its recorded answers, the last one being repeated
  function scriptedHost(answers: Readonly<Record<string, ReadonlyArray<string | Error>>>): {
    powerShell: PowerShellHost
    calls: string[]
  } {
    const calls: string[] = []
    const counts: Record<string, number> = {}
    const powerShell: PowerShellHost = {
      async runPowerShell(script) {
        const name = SCRIPT_NAMES.get(script)
        assert.ok(name, 'unexpected script')
        calls.push(name)
        const index = counts[name] ?? 0
        counts[name] = index + 1
        const answer = answers[name][Math.min(index, answers[name].length - 1)]
        if (answer instanceof Error) {
          throw answer
        }
        return { exitCode: 0, stdout: JSON.stringify({ ok: true, result: answer }) + '\r\n', stderr: '' }
      },
    }
    return { powerShell, calls }
  }
  const OPTIONS = { pollInterval: 1, timeout: 10e3 }

  it('has nothing to do for a VM which is off', async () => {
    const { powerShell, calls } = scriptedHost({ request: ['off'] })
    assert.equal(await new HypervExplorer({ powerShell }).shutdownVm(VM_ID, OPTIONS), 'shutdown')
    assert.deepEqual(calls, ['request'])
  })

  it('waits for the guest to shut down', async () => {
    const { powerShell, calls } = scriptedHost({ request: ['requested'], state: ['Running', 'Stopping', 'Off'] })
    assert.equal(await new HypervExplorer({ powerShell }).shutdownVm(VM_ID, OPTIONS), 'shutdown')
    assert.deepEqual(calls, ['request', 'state', 'state', 'state'])
  })

  it('keeps waiting when a read of the state fails', async () => {
    const { powerShell, calls } = scriptedHost({
      request: ['requested'],
      state: ['Running', new Error('connection reset'), 'Off'],
    })
    assert.equal(await new HypervExplorer({ powerShell }).shutdownVm(VM_ID, OPTIONS), 'shutdown')
    assert.deepEqual(calls, ['request', 'state', 'state', 'state'])
  })

  it('turns off the VM whose guest cannot be asked to shut down', async () => {
    const { powerShell, calls } = scriptedHost({ request: ['unavailable'], turnOff: ['turnedOff'] })
    assert.equal(await new HypervExplorer({ powerShell }).shutdownVm(VM_ID, OPTIONS), 'turnOff')
    assert.deepEqual(calls, ['request', 'turnOff'])
  })

  it('turns off the VM whose guest does not shut down in time', async () => {
    const { powerShell, calls } = scriptedHost({ request: ['requested'], state: ['Running'], turnOff: ['turnedOff'] })
    assert.equal(
      await new HypervExplorer({ powerShell }).shutdownVm(VM_ID, { pollInterval: 1, timeout: 20 }),
      'turnOff'
    )
    assert.equal(calls.at(-1), 'turnOff')
    assert.ok(calls.includes('state'))
  })

  it('reports a shut down when the guest is off just after the timeout', async () => {
    const { powerShell } = scriptedHost({ request: ['requested'], state: ['Running'], turnOff: ['off'] })
    assert.equal(
      await new HypervExplorer({ powerShell }).shutdownVm(VM_ID, { pollInterval: 1, timeout: 20 }),
      'shutdown'
    )
  })

  it('stops waiting when aborted', async () => {
    const { powerShell } = scriptedHost({ request: ['requested'], state: ['Running'] })
    const controller = new AbortController()
    const promise = new HypervExplorer({ powerShell }).shutdownVm(VM_ID, { ...OPTIONS, signal: controller.signal })
    controller.abort()
    await assert.rejects(promise, { name: 'AbortError' })
  })
})
