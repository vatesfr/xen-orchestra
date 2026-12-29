// The PowerShell scripts run on the Hyper-V host (Windows PowerShell 5.1).
//
// They are bodies given to `buildScript()`, which makes the parameters available as `$xoParams` and
// serializes what the body outputs. They must contain neither a backtick nor `${`, which would end or
// interpolate the JavaScript template literal, and never embed a value coming from the caller.

// resolves `$xoParams.vmId` to a VM of this host
const GET_VM = String.raw`
function Get-XoVm {
  $id = [guid]::Empty
  if (-not [guid]::TryParse([string]$xoParams.vmId, [ref]$id)) { throw 'VM_NOT_FOUND' }
  $vm = Get-VM -Id $id -ErrorAction SilentlyContinue
  if ($null -eq $vm) { throw 'VM_NOT_FOUND' }
  $vm
}
`

const DESCRIBE_VM = String.raw`
function Get-XoDiskKey($drive) {
  '{0}{1}:{2}' -f $drive.ControllerType.ToString().ToLower(), $drive.ControllerNumber, $drive.ControllerLocation
}

function Get-XoDisk($drive) {
  $isPassThrough = $null -ne $drive.DiskNumber
  $chain = New-Object Collections.ArrayList
  $failedPath = $null
  $failure = $null
  if (-not $isPassThrough) {
    # from the attached file up to its base: Get-VHD also reads the files a running VM holds open
    $path = [string]$drive.Path
    while ($path) {
      try {
        $vhd = Get-VHD -Path $path
      } catch {
        $failedPath = $path
        $failure = $_.Exception.Message
        break
      }
      $null = $chain.Add([pscustomobject]@{
        path = [string]$vhd.Path
        parentPath = if ($vhd.ParentPath) { [string]$vhd.ParentPath } else { $null }
        vhdFormat = $vhd.VhdFormat.ToString()
        vhdType = $vhd.VhdType.ToString()
        fileSize = $vhd.FileSize
        size = $vhd.Size
        blockSize = $vhd.BlockSize
        logicalSectorSize = $vhd.LogicalSectorSize
        physicalSectorSize = $vhd.PhysicalSectorSize
        diskIdentifier = [string]$vhd.DiskIdentifier
      })
      $path = [string]$vhd.ParentPath
    }
  }
  [pscustomobject]@{
    key = Get-XoDiskKey $drive
    label = [string]$drive.Name
    controllerType = $drive.ControllerType.ToString()
    controllerNumber = $drive.ControllerNumber
    controllerLocation = $drive.ControllerLocation
    isPassThrough = $isPassThrough
    isShared = [bool]$drive.SupportPersistentReservations
    chain = $chain.ToArray()
    failedPath = $failedPath
    error = $failure
  }
}

function Get-XoNic($nic) {
  $vlan = $nic.VlanSetting
  [pscustomobject]@{
    key = ([string]$nic.Id).Split('\')[-1]
    label = [string]$nic.Name
    macAddress = [string]$nic.MacAddress
    isDynamicMac = [bool]$nic.DynamicMacAddressEnabled
    switchId = if ($nic.SwitchName) { $nic.SwitchId.ToString() } else { $null }
    switchName = if ($nic.SwitchName) { [string]$nic.SwitchName } else { $null }
    vlan = if ($null -ne $vlan -and $vlan.OperationMode.ToString() -eq 'Access') { $vlan.AccessVlanId } else { $null }
    ipAddresses = @($nic.IPAddresses | ForEach-Object { [string]$_ })
  }
}

function Get-XoVmDescription($vm) {
  $secureBoot = $false
  $bootDiskKey = $null
  if ($vm.Generation -eq 2) {
    $firmware = Get-VMFirmware -VM $vm
    $secureBoot = $firmware.SecureBoot.ToString() -eq 'On'
    $bootDrive = $firmware.BootOrder |
      Where-Object { $_.Device -is [Microsoft.HyperV.PowerShell.HardDiskDrive] } |
      Select-Object -First 1
    if ($null -ne $bootDrive) { $bootDiskKey = Get-XoDiskKey $bootDrive.Device }
  }
  [pscustomobject]@{
    id = $vm.Id.ToString()
    name = [string]$vm.Name
    notes = [string]$vm.Notes
    state = $vm.State.ToString()
    generation = $vm.Generation
    secureBoot = $secureBoot
    cpus = $vm.ProcessorCount
    memory = $vm.MemoryStartup
    currentCheckpointId = if ($null -ne $vm.ParentCheckpointId) { $vm.ParentCheckpointId.ToString() } else { $null }
    bootDiskKey = $bootDiskKey
    disks = @(Get-VMHardDiskDrive -VM $vm | ForEach-Object { Get-XoDisk $_ })
    nics = @(Get-VMNetworkAdapter -VM $vm | ForEach-Object { Get-XoNic $_ })
    checkpoints = @(Get-VMSnapshot -VM $vm | ForEach-Object {
      [pscustomobject]@{
        id = $_.Id.ToString()
        name = [string]$_.Name
        parentCheckpointId = if ($null -ne $_.ParentSnapshotId) { $_.ParentSnapshotId.ToString() } else { $null }
        creationTime = $_.CreationTime.ToUniversalTime().ToString('o')
        checkpointType = $_.SnapshotType.ToString()
      }
    })
  }
}
`

export const GET_INVENTORY = String.raw`${DESCRIBE_VM}
$os = Get-CimInstance -ClassName Win32_OperatingSystem
# the namespace only exists on the nodes of a failover cluster
$cluster = Get-CimInstance -Namespace root/MSCluster -ClassName MSCluster_Cluster -ErrorAction SilentlyContinue
[pscustomobject]@{
  host = [pscustomobject]@{
    computerName = [string]$os.CSName
    caption = [string]$os.Caption
    version = [string]$os.Version
    build = [string]$os.BuildNumber
    clusterName = if ($null -ne $cluster) { [string]$cluster.Name } else { $null }
  }
  switches = @(Get-VMSwitch | ForEach-Object {
    [pscustomobject]@{ id = $_.Id.ToString(); name = [string]$_.Name; type = $_.SwitchType.ToString() }
  })
  vms = @(Get-VM | ForEach-Object { Get-XoVmDescription $_ })
}
`

export const GET_VM_METADATA = String.raw`${GET_VM}${DESCRIBE_VM}
Get-XoVmDescription (Get-XoVm)
`

export const CREATE_CHECKPOINT = String.raw`${GET_VM}
$checkpoint = Checkpoint-VM -VM (Get-XoVm) -SnapshotName ([string]$xoParams.name) -Passthru
[pscustomobject]@{ id = $checkpoint.Id.ToString(); name = [string]$checkpoint.Name }
`

export const GET_VM_STATE = String.raw`${GET_VM}
(Get-XoVm).State.ToString()
`

// outputs `off`, `requested`, or `unavailable` when the guest cannot be asked to shut down
export const REQUEST_SHUTDOWN = String.raw`${GET_VM}
$vm = Get-XoVm
if ($vm.State.ToString() -eq 'Off') { return 'off' }
# unlike Stop-VM, the WMI method returns as soon as the guest has been asked
$filter = "Name='{0}'" -f $vm.Id.ToString()
$system = Get-CimInstance -Namespace root/virtualization/v2 -ClassName Msvm_ComputerSystem -Filter $filter
$component = Get-CimAssociatedInstance -InputObject $system -ResultClassName Msvm_ShutdownComponent
# 2: OK, the integration service runs in the guest
if ($null -eq $component -or $component.OperationalStatus[0] -ne 2) { return 'unavailable' }
$arguments = @{ Force = $true; Reason = 'Xen Orchestra' }
$result = Invoke-CimMethod -InputObject $component -MethodName InitiateShutdown -Arguments $arguments
if ($result.ReturnValue -ne 0) { return 'unavailable' }
'requested'
`

// outputs `off` when there was nothing to do, `turnedOff` otherwise
export const TURN_OFF = String.raw`${GET_VM}
$vm = Get-XoVm
if ($vm.State.ToString() -eq 'Off') { return 'off' }
Stop-VM -VM $vm -TurnOff -Force
'turnedOff'
`
