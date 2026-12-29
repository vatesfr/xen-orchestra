// Runs against a real Hyper-V host reached through SSH (the WinRM channel is another package):
//
//   HYPERV_TEST_SSH=Administrator@192.168.1.66 yarn test-integration
//
// With HYPERV_TEST_GUEST_ISO, the path on the host of a live ISO whose system runs the shutdown integration
// service without any setup (e.g. `alpine-virt`), the clean shut down of a guest is tested too.
//
// Creates VMs prefixed `xo-hvx-` with their files in `C:\xo-hvx`, and removes them at the end. Does not
// change any other VM, but connects a network adapter to the first virtual switch of the host, if any.

import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { after, before, describe, it } from 'node:test'

import { HypervError, HypervExplorer, toSmbLocation } from './index.mjs'
import type { HypervVm, HypervVmMetadata, PowerShellHost, PowerShellResult } from './index.mjs'

const SSH_TARGET = process.env.HYPERV_TEST_SSH
const GUEST_ISO = process.env.HYPERV_TEST_GUEST_ISO

const GEN1_NAME = 'xo-hvx-gen1-éà日本'
const GEN2_NAME = 'xo-hvx-gen2'
const PASS_THROUGH_NAME = 'xo-hvx-passthrough'
const GUEST_NAME = 'xo-hvx-guest'
const MIB = 1024 * 1024

function ssh(target: string, script: string): Promise<PowerShellResult> {
  // the script travels as base64 in a single ASCII line: `-Command -` reads stdin with the OEM code page
  // and expects interactive-like input; the preamble is the one the real channel applies
  const encodedScript = Buffer.from(script, 'utf8').toString('base64')
  const bootstrap =
    "[Console]::OutputEncoding = [Text.Encoding]::UTF8; $ProgressPreference = 'SilentlyContinue'; " +
    `& ([scriptblock]::Create([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${encodedScript}'))))\n`
  return new Promise((resolve, reject) => {
    const child = spawn('ssh', [
      '-o',
      'BatchMode=yes',
      '-o',
      'ConnectTimeout=60',
      target,
      'powershell -NoProfile -NonInteractive -Command -',
    ])
    let stdout = ''
    let stderr = ''
    child.stdout.setEncoding('utf8').on('data', (chunk: string) => (stdout += chunk))
    child.stderr.setEncoding('utf8').on('data', (chunk: string) => (stderr += chunk))
    child.on('error', reject)
    child.on('close', code => resolve({ exitCode: code ?? -1, stdout, stderr }))
    child.stdin.end(bootstrap)
  })
}

const CLEANUP = String.raw`
Get-VM -Name 'xo-hvx-*' -ErrorAction SilentlyContinue | ForEach-Object {
  if ($_.State -ne 'Off') { Stop-VM -VM $_ -TurnOff -Force }
  Remove-VM -VM $_ -Force
}
if (Test-Path 'C:\xo-hvx\passthrough.vhdx') { Dismount-VHD -Path 'C:\xo-hvx\passthrough.vhdx' -ErrorAction SilentlyContinue }
if (Test-Path 'C:\xo-hvx') { Remove-Item -Recurse -Force 'C:\xo-hvx' }
`

const SETUP = String.raw`
$root = 'C:\xo-hvx'
$null = New-Item -ItemType Directory -Path $root

# generation 2, two disks with a chain of two checkpoints, boots on the second disk
$gen2 = New-VM -Name '${GEN2_NAME}' -Generation 2 -MemoryStartupBytes 64MB -Path $root -NewVHDPath "$root\gen2-os.vhdx" -NewVHDSizeBytes 1GB
Set-VM -VM $gen2 -ProcessorCount 2 -Notes "first line, 'quoted'" -CheckpointType Standard -AutomaticCheckpointsEnabled $false
$null = New-VHD -Path "$root\gen2-data.vhdx" -SizeBytes 512MB -Dynamic -BlockSizeBytes 1MB -LogicalSectorSizeBytes 4096
Add-VMHardDiskDrive -VM $gen2 -ControllerType SCSI -ControllerNumber 0 -ControllerLocation 3 -Path "$root\gen2-data.vhdx"
Set-VMFirmware -VM $gen2 -FirstBootDevice (Get-VMHardDiskDrive -VM $gen2 -ControllerLocation 3)
Checkpoint-VM -VM $gen2 -SnapshotName 'first'
Checkpoint-VM -VM $gen2 -SnapshotName 'second'

# generation 1, non-ASCII name, a .vhd and a fixed .vhdx, a disconnected NIC and one with a static MAC
$gen1 = New-VM -Name '${GEN1_NAME}' -Generation 1 -MemoryStartupBytes 32MB -Path $root
Set-VM -VM $gen1 -AutomaticCheckpointsEnabled $false
$null = New-VHD -Path "$root\gen1-fixed.vhdx" -SizeBytes 16MB -Fixed
Add-VMHardDiskDrive -VM $gen1 -ControllerType SCSI -ControllerNumber 0 -ControllerLocation 0 -Path "$root\gen1-fixed.vhdx"
$null = New-VHD -Path "$root\gen1-os.vhd" -SizeBytes 256MB -Dynamic
Add-VMHardDiskDrive -VM $gen1 -ControllerType IDE -ControllerNumber 0 -ControllerLocation 0 -Path "$root\gen1-os.vhd"
Add-VMNetworkAdapter -VM $gen1 -Name 'static' -StaticMacAddress '00155DAABB01'
$nic = Get-VMNetworkAdapter -VM $gen1 -Name 'static'
Set-VMNetworkAdapterVlan -VMNetworkAdapter $nic -Access -VlanId 42
$switch = Get-VMSwitch | Select-Object -First 1
if ($null -ne $switch) { Connect-VMNetworkAdapter -VMNetworkAdapter $nic -VMSwitch $switch }

# a disk of the host attached as such: a mounted VHDX stands for the physical disk
$null = New-VHD -Path "$root\passthrough.vhdx" -SizeBytes 16MB -Dynamic
$disk = Mount-VHD -Path "$root\passthrough.vhdx" -NoDriveLetter -Passthru | Get-Disk
if (-not $disk.IsOffline) { Set-Disk -Number $disk.Number -IsOffline $true }
$passThrough = New-VM -Name '${PASS_THROUGH_NAME}' -Generation 2 -MemoryStartupBytes 32MB -Path $root -NoVHD
Add-VMHardDiskDrive -VM $passThrough -DiskNumber $disk.Number
`

describe('HypervExplorer on a real host', { skip: SSH_TARGET === undefined && 'HYPERV_TEST_SSH is not set' }, () => {
  const target = SSH_TARGET as string
  const powerShell: PowerShellHost = { runPowerShell: script => ssh(target, script) }
  const explorer = new HypervExplorer({ powerShell })

  // runs a script of the test itself, which must reach its last line
  async function run(script: string): Promise<void> {
    const { exitCode, stdout, stderr } = await ssh(target, `$ErrorActionPreference = 'Stop'\n${script}\n'xo-done'\n`)
    assert.match(stdout, /xo-done\s*$/, `script failed with code ${exitCode}: ${stdout}${stderr}`)
  }

  let vmsByName: Map<string, HypervVm>
  function getVm(name: string): HypervVm {
    const vm = vmsByName.get(name)
    assert.ok(vm, `VM ${name} not in the inventory`)
    return vm
  }

  before(
    async () => {
      await run(CLEANUP)
      await run(SETUP)
    },
    { timeout: 15 * 60e3 }
  )
  after(() => run(CLEANUP), { timeout: 10 * 60e3 })

  it('lists the host, its switches and its VMs', async t => {
    const startedAt = Date.now()
    const inventory = await explorer.getInventory()
    t.diagnostic(`inventory of ${inventory.vms.length} VMs in ${Date.now() - startedAt} ms`)

    assert.notEqual(inventory.host.computerName, '')
    assert.match(inventory.host.caption, /Windows/)
    assert.match(inventory.host.version, /^\d+\.\d+\.\d+$/)
    assert.equal(inventory.host.version.endsWith(inventory.host.build), true)
    assert.equal(typeof inventory.host.isClusterNode, 'boolean')
    for (const virtualSwitch of inventory.switches) {
      assert.match(virtualSwitch.type, /^(External|Internal|Private)$/)
    }

    vmsByName = new Map(inventory.vms.map(vm => [vm.name, vm]))

    const gen2 = getVm(GEN2_NAME)
    assert.equal(gen2.state, 'Off')
    assert.equal(gen2.powerState, 'poweredOff')
    assert.equal(gen2.generation, 2)
    assert.equal(gen2.firmware, 'uefi')
    assert.equal(gen2.secureBoot, true)
    assert.equal(gen2.cpus, 2)
    assert.equal(gen2.memory, 64 * MIB)
    assert.equal(gen2.notes, "first line, 'quoted'")
    assert.equal(gen2.checkpointCount, 2)
    assert.match(gen2.currentCheckpointId ?? '', /^[0-9a-f-]{36}$/)
    // the firmware boots on the data disk
    assert.deepEqual(
      gen2.disks.map(disk => disk.key),
      ['scsi0:3', 'scsi0:0']
    )
    const [dataDisk, osDisk] = gen2.disks
    assert.equal(osDisk.capacity, 1024 * MIB)
    assert.equal(osDisk.format, 'vhdx')
    assert.equal(osDisk.isPassThrough, false)
    assert.equal(osDisk.isShared, false)
    assert.equal(osDisk.error, undefined)
    assert.equal(osDisk.chainPaths.length, 3)
    assert.equal(osDisk.chainPaths[0], 'C:\\xo-hvx\\gen2-os.vhdx')
    assert.match(osDisk.chainPaths[1], /^C:\\xo-hvx\\gen2-os_[0-9A-F-]{36}\.avhdx$/)
    assert.match(osDisk.chainPaths[2], /^C:\\xo-hvx\\gen2-os_[0-9A-F-]{36}\.avhdx$/)
    assert.equal(dataDisk.capacity, 512 * MIB)
    assert.equal(dataDisk.chainPaths.length, 3)
    assert.deepEqual(toSmbLocation(osDisk.chainPaths[0], 'hyperv.example'), {
      host: 'hyperv.example',
      share: 'C$',
      path: 'xo-hvx/gen2-os.vhdx',
    })
    assert.equal(gen2.nics.length, 1)
    assert.equal(gen2.nics[0].macAddress, undefined)
    assert.equal(gen2.nics[0].isDynamicMac, true)
    assert.equal(gen2.nics[0].switchId, undefined)

    const gen1 = getVm(GEN1_NAME)
    assert.equal(gen1.generation, 1)
    assert.equal(gen1.firmware, 'bios')
    assert.equal(gen1.secureBoot, false)
    assert.equal(gen1.memory, 32 * MIB)
    assert.equal(gen1.checkpointCount, 0)
    assert.equal(gen1.currentCheckpointId, undefined)
    assert.deepEqual(
      gen1.disks.map(({ key, format, capacity, chainPaths }) => ({ key, format, capacity, chainPaths })),
      [
        { key: 'ide0:0', format: 'vhd', capacity: 256 * MIB, chainPaths: ['C:\\xo-hvx\\gen1-os.vhd'] },
        { key: 'scsi0:0', format: 'vhdx', capacity: 16 * MIB, chainPaths: ['C:\\xo-hvx\\gen1-fixed.vhdx'] },
      ]
    )
    assert.equal(gen1.nics.length, 2)
    const staticNic = gen1.nics.find(nic => nic.label === 'static')
    assert.ok(staticNic)
    assert.equal(staticNic.macAddress, '00:15:5d:aa:bb:01')
    assert.equal(staticNic.isDynamicMac, false)
    assert.equal(staticNic.vlan, 42)
    assert.equal(staticNic.switchId, inventory.switches[0]?.id)
    assert.equal(staticNic.switchName, inventory.switches[0]?.name)
    assert.deepEqual(staticNic.ipAddresses, [])
    const disconnectedNic = gen1.nics.find(nic => nic !== staticNic)
    assert.equal(disconnectedNic?.switchId, undefined)
    assert.equal(disconnectedNic?.vlan, undefined)
    assert.notEqual(disconnectedNic?.key, staticNic.key)

    const [passThroughDisk] = getVm(PASS_THROUGH_NAME).disks
    assert.equal(passThroughDisk.isPassThrough, true)
    assert.deepEqual(passThroughDisk.chainPaths, [])
    assert.equal(passThroughDisk.capacity, undefined)
    assert.equal(passThroughDisk.format, undefined)
    assert.equal(passThroughDisk.error, undefined)
  })

  let metadata: HypervVmMetadata
  it('describes the chains and the checkpoints of a VM', async () => {
    const gen2 = getVm(GEN2_NAME)
    metadata = await explorer.getVmMetadata(gen2.id)

    const { checkpoints, disks, ...vm } = metadata
    const { disks: inventoryDisks, ...inventoryVm } = gen2
    assert.deepEqual(vm, inventoryVm)
    assert.deepEqual(
      disks.map(disk => ({ ...disk, chain: undefined })),
      inventoryDisks.map(disk => ({ ...disk, chain: undefined }))
    )

    const dataDisk = disks[0]
    assert.deepEqual(
      dataDisk.chain.map(file => file.path),
      dataDisk.chainPaths
    )
    assert.deepEqual(
      dataDisk.chain.map(file => file.vhdType),
      ['Dynamic', 'Differencing', 'Differencing']
    )
    assert.deepEqual(
      dataDisk.chain.map(file => file.parentPath),
      [undefined, dataDisk.chainPaths[0], dataDisk.chainPaths[1]]
    )
    // the files a checkpoint creates do not inherit the block size of their parent
    assert.equal(dataDisk.chain[0].blockSize, MIB)
    for (const file of dataDisk.chain) {
      assert.equal(file.size, 512 * MIB)
      assert.equal(file.logicalSectorSize, 4096)
      assert.equal(file.physicalSectorSize, 4096)
      assert.ok(file.fileSize > 0)
      assert.match(file.diskIdentifier, /^[0-9A-F-]{36}$/i)
    }

    assert.deepEqual(
      checkpoints.map(checkpoint => checkpoint.name),
      ['first', 'second']
    )
    const [first, second] = checkpoints
    assert.equal(first.parentCheckpointId, undefined)
    assert.equal(second.parentCheckpointId, first.id)
    assert.equal(metadata.currentCheckpointId, second.id)
    assert.equal(first.checkpointType, 'Standard')
    assert.ok(Math.abs(Date.parse(first.creationTime) - Date.now()) < 24 * 3600e3)
    assert.match(first.creationTime, /Z$/)
  })

  it('refuses a VM which does not exist', async () => {
    const isNotFound = (error: unknown): boolean => error instanceof HypervError && error.code === 'VM_NOT_FOUND'
    await assert.rejects(explorer.getVmMetadata('00000000-0000-0000-0000-00000000dead'), isNotFound)
    // neither a GUID, nor run as a script
    await assert.rejects(explorer.getVmMetadata(`'; Remove-VM -Name '${PASS_THROUGH_NAME}' -Force; '`), isNotFound)
    await assert.rejects(explorer.createCheckpoint(`$(Remove-VM -Name '${PASS_THROUGH_NAME}' -Force)`, 'x'), isNotFound)
    await assert.rejects(explorer.shutdownVm('00000000-0000-0000-0000-00000000dead'), isNotFound)
    assert.equal((await explorer.getVmMetadata(getVm(PASS_THROUGH_NAME).id)).name, PASS_THROUGH_NAME)
  })

  it('takes a checkpoint of a VM which is off', async () => {
    const name = `xo "quoted" 'single' $env:COMPUTERNAME \`tick\`; été 日本`
    const checkpoint = await explorer.createCheckpoint(metadata.id, name)
    assert.equal(checkpoint.name, name)

    const updated = await explorer.getVmMetadata(metadata.id)
    assert.equal(updated.currentCheckpointId, checkpoint.id)
    assert.equal(updated.checkpointCount, 3)
    assert.deepEqual(
      updated.checkpoints.find(({ id }) => id === checkpoint.id)?.parentCheckpointId,
      metadata.currentCheckpointId
    )
    // the file which was attached is now frozen, a new one is attached
    for (const [index, disk] of updated.disks.entries()) {
      assert.deepEqual(disk.chainPaths.slice(0, 3), metadata.disks[index].chainPaths)
      assert.equal(disk.chainPaths.length, 4)
    }
  })

  it('takes a checkpoint of a running VM, then turns off this VM whose guest cannot shut down', async t => {
    // production checkpoints, the default of a new VM, need a guest: without one Hyper-V takes a standard one
    await run(`Set-VM -Name '${GEN2_NAME}' -CheckpointType Production; Start-VM -Name '${GEN2_NAME}'`)

    const running = await explorer.getVmMetadata(metadata.id)
    assert.equal(running.state, 'Running')
    assert.equal(running.powerState, 'poweredOn')
    assert.equal(running.disks[0].chainPaths.length, 4)
    assert.match(running.nics[0].macAddress ?? '', /^([0-9a-f]{2}:){5}[0-9a-f]{2}$/)

    let startedAt = Date.now()
    const checkpoint = await explorer.createCheckpoint(metadata.id, 'running')
    t.diagnostic(`checkpoint of a running VM in ${Date.now() - startedAt} ms`)
    const checkpointed = await explorer.getVmMetadata(metadata.id)
    assert.equal(checkpointed.state, 'Running')
    assert.equal(checkpointed.currentCheckpointId, checkpoint.id)
    assert.equal(checkpointed.disks[0].chainPaths.length, 5)
    assert.equal(checkpointed.disks[0].error, undefined)
    t.diagnostic(`type: ${checkpointed.checkpoints.find(({ id }) => id === checkpoint.id)?.checkpointType}`)

    startedAt = Date.now()
    assert.equal(await explorer.shutdownVm(metadata.id), 'turnOff')
    t.diagnostic(`turned off in ${Date.now() - startedAt} ms`)
    assert.equal((await explorer.getVmMetadata(metadata.id)).state, 'Off')

    // nothing to do
    assert.equal(await explorer.shutdownVm(metadata.id), 'shutdown')
  })

  it(
    'shuts down a guest which runs the integration services',
    { skip: GUEST_ISO === undefined && 'HYPERV_TEST_GUEST_ISO is not set', timeout: 10 * 60e3 },
    async t => {
      // the path is the one of the tester, on its own host
      await run(`
$guest = New-VM -Name '${GUEST_NAME}' -Generation 1 -MemoryStartupBytes 256MB -Path 'C:\\xo-hvx' -NoVHD
Set-VMDvdDrive -VMName '${GUEST_NAME}' -Path '${GUEST_ISO}'
Start-VM -VM $guest
# until the guest has booted and answers
while ((Get-VMIntegrationService -VM $guest -Name 'Heartbeat').PrimaryStatusDescription -ne 'OK') { Start-Sleep -Seconds 2 }
`)
      const { vms } = await explorer.getInventory()
      const guest = vms.find(vm => vm.name === GUEST_NAME)
      assert.ok(guest)
      assert.equal(guest.state, 'Running')

      const startedAt = Date.now()
      assert.equal(await explorer.shutdownVm(guest.id, { pollInterval: 2e3, timeout: 5 * 60e3 }), 'shutdown')
      t.diagnostic(`guest shut down in ${Date.now() - startedAt} ms`)
      assert.equal((await explorer.getVmMetadata(guest.id)).state, 'Off')
    }
  )
})
