<#
Generates the VHDX fixtures of @xen-orchestra/vhdx on a Hyper-V host (Windows Server 2022, PowerShell 5.1,
run as Administrator), with an expected content that does not depend on any VHDX parser:

- every file is created by New-VHD (or Checkpoint-VM), mounted without a file system, and written through
  \\.\PhysicalDriveN: a written sector contains its LBA and the tag of the file it was written into
  (see XoRawDisk.Pattern), so the content of any sector can be computed from the list of operations
- every file is then mounted read-only as the leaf of its chain and the raw disk is hashed per 2 MiB chunk:
  this is what Windows' own VHDX implementation reads

  -Set unit  : small chains bundled (gzipped) with the package, used by the unit tests
  -Set integ : bigger chains with random operations, used by the integration tests

The result is in <Dir>\<Set>: the files and manifest.json

The unit set also creates the VM xo-vhdx-fx-vm, which is never started, to get files made by checkpoints.
It can be removed once the files have been copied: Remove-VM merges the checkpoints, which modifies the files.
#>
param(
  [string]$Dir = 'C:\xo-vhdx-fixtures',
  [ValidateSet('unit', 'integ')][string]$Set = 'unit',
  [int]$Seed = 1
)
$ErrorActionPreference = 'Stop'
$prefix = 'xo-vhdx-fx-'
$chunkSize = 2MB

Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using Microsoft.Win32.SafeHandles;

public static class XoRawDisk {
  [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
  static extern SafeFileHandle CreateFile(string name, uint access, uint share, IntPtr security, uint disposition, uint flags, IntPtr template);
  [DllImport("kernel32.dll", SetLastError = true)]
  static extern bool SetFilePointerEx(SafeFileHandle handle, long distance, out long position, uint method);
  [DllImport("kernel32.dll", SetLastError = true)]
  static extern bool WriteFile(SafeFileHandle handle, byte[] buffer, uint count, out uint written, IntPtr overlapped);
  [DllImport("kernel32.dll", SetLastError = true)]
  static extern bool ReadFile(SafeFileHandle handle, byte[] buffer, uint count, out uint read, IntPtr overlapped);
  [DllImport("kernel32.dll", SetLastError = true)]
  static extern bool DeviceIoControl(SafeFileHandle handle, uint code, byte[] input, uint inputSize, IntPtr output, uint outputSize, out uint returned, IntPtr overlapped);

  public static SafeFileHandle Open(int diskNumber, bool write) {
    // GENERIC_READ | GENERIC_WRITE, FILE_SHARE_READ | FILE_SHARE_WRITE, OPEN_EXISTING
    SafeFileHandle handle = CreateFile(@"\\.\PhysicalDrive" + diskNumber, write ? 0xC0000000 : 0x80000000, 3, IntPtr.Zero, 3, 0, IntPtr.Zero);
    if (handle.IsInvalid) throw new Win32Exception(Marshal.GetLastWin32Error());
    return handle;
  }

  static void Seek(SafeFileHandle handle, long offset) {
    long position;
    if (!SetFilePointerEx(handle, offset, out position, 0)) throw new Win32Exception(Marshal.GetLastWin32Error());
  }

  public static void Write(SafeFileHandle handle, long offset, byte[] data) {
    Seek(handle, offset);
    uint written;
    if (!WriteFile(handle, data, (uint)data.Length, out written, IntPtr.Zero)) throw new Win32Exception(Marshal.GetLastWin32Error());
    if (written != data.Length) throw new Exception("short write");
  }

  // IOCTL_STORAGE_MANAGE_DATA_SET_ATTRIBUTES with DeviceDsmAction_Trim
  public static void Trim(SafeFileHandle handle, long offset, long length) {
    byte[] input = new byte[48];
    BitConverter.GetBytes((uint)28).CopyTo(input, 0); // Size
    BitConverter.GetBytes((uint)1).CopyTo(input, 4); // Action
    BitConverter.GetBytes((uint)32).CopyTo(input, 20); // DataSetRangesOffset
    BitConverter.GetBytes((uint)16).CopyTo(input, 24); // DataSetRangesLength
    BitConverter.GetBytes(offset).CopyTo(input, 32);
    BitConverter.GetBytes(length).CopyTo(input, 40);
    uint returned;
    if (!DeviceIoControl(handle, 0x2D9404, input, (uint)input.Length, IntPtr.Zero, 0, out returned, IntPtr.Zero)) throw new Win32Exception(Marshal.GetLastWin32Error());
  }

  // `count` sectors starting at `lba`: one sector out of `every` contains the repeated 8 bytes
  // [lba as uint32 LE, tag, 'X', 'O', 0x5A], the other ones are zeros
  public static byte[] Pattern(long lba, int count, int sectorSize, byte tag, int every) {
    byte[] data = new byte[(long)count * sectorSize];
    for (int i = 0; i < count; i += every) {
      byte[] unit = new byte[8];
      BitConverter.GetBytes((uint)(lba + i)).CopyTo(unit, 0);
      unit[4] = tag; unit[5] = 0x58; unit[6] = 0x4F; unit[7] = 0x5A;
      for (int j = 0; j < sectorSize; j += 8) Buffer.BlockCopy(unit, 0, data, i * sectorSize + j, 8);
    }
    return data;
  }

  // SHA-256 of each chunk of the disk that is not full of zeros, as "index:hex"
  public static string[] HashChunks(SafeFileHandle handle, long size, int chunkSize) {
    List<string> hashes = new List<string>();
    using (SHA256 sha = SHA256.Create()) {
      long index = 0;
      for (long offset = 0; offset < size; offset += chunkSize, index++) {
        byte[] chunk = new byte[(int)Math.Min(chunkSize, size - offset)];
        Seek(handle, offset);
        uint read;
        if (!ReadFile(handle, chunk, (uint)chunk.Length, out read, IntPtr.Zero)) throw new Win32Exception(Marshal.GetLastWin32Error());
        if (read != chunk.Length) throw new Exception("short read");
        bool zero = true;
        for (int i = 0; i < chunk.Length; i++) if (chunk[i] != 0) { zero = false; break; }
        if (!zero) hashes.Add(index + ":" + BitConverter.ToString(sha.ComputeHash(chunk)).Replace("-", "").ToLowerInvariant());
      }
    }
    return hashes.ToArray();
  }
}
'@

function Invoke-Ops([string]$Path, [int]$Tag, $Ops) {
  $disk = Mount-VHD -Path $Path -NoDriveLetter -Passthru | Get-Disk
  try {
    if ($disk.IsOffline) { Set-Disk -Number $disk.Number -IsOffline $false }
    if ($disk.IsReadOnly) { Set-Disk -Number $disk.Number -IsReadOnly $false }
    $sectorSize = $disk.LogicalSectorSize
    $handle = [XoRawDisk]::Open($disk.Number, $true)
    try {
      foreach ($op in $Ops) {
        $offset = [int64]$op.lba * $sectorSize
        if ($op.op -eq 'trim') {
          [XoRawDisk]::Trim($handle, $offset, [int64]$op.count * $sectorSize)
        } else {
          [XoRawDisk]::Write($handle, $offset, [XoRawDisk]::Pattern($op.lba, $op.count, $sectorSize, $Tag, $op.every))
        }
      }
    } finally { $handle.Dispose() }
  } finally { Dismount-VHD -Path $Path }
}

function Get-ChunkHashes([string]$Path) {
  $disk = Mount-VHD -Path $Path -ReadOnly -NoDriveLetter -Passthru | Get-Disk
  try {
    $handle = [XoRawDisk]::Open($disk.Number, $false)
    try { $hashes = [XoRawDisk]::HashChunks($handle, $disk.Size, $chunkSize) } finally { $handle.Dispose() }
  } finally { Dismount-VHD -Path $Path }
  $result = [ordered]@{}
  foreach ($hash in $hashes) { $index, $hex = $hash.Split(':'); $result[$index] = $hex }
  $result
}

function OpWrite([int64]$Lba, [int]$Count, [int]$Every = 1) { @{ op = 'write'; lba = $Lba; count = $Count; every = $Every } }
function OpTrim([int64]$Lba, [int]$Count) { @{ op = 'trim'; lba = $Lba; count = $Count } }

# a chain is a list of layers, root first: each one is created on top of the previous one
$unitChains = @(
  # block sizes growing along the chain, virtual size not aligned on any block size (20483 sectors)
  @{ size = 10MB + 3 * 512; layers = @(
      @{ file = 'a0-dyn-1m.vhdx'; type = 'Dynamic'; blockSize = 1MB; ops = @((OpWrite 0 8), (OpWrite 2040 16), (OpWrite 6144 64), (OpWrite 8292 4), (OpWrite 20478 5)) },
      @{ file = 'a1-diff-2m.vhdx'; ops = @((OpWrite 4 8), (OpWrite 6176 64), (OpWrite 12288 4096 512), (OpWrite 20480 3)) },
      @{ file = 'a2-diff-32m.vhdx'; blockSize = 32MB; ops = @((OpWrite 6 4), (OpWrite 10000 16), (OpWrite 20482 1)) }
    )
  },
  # block sizes shrinking along the chain (67592 sectors)
  @{ size = 33MB + 4096; layers = @(
      @{ file = 'b0-dyn-32m.vhdx'; type = 'Dynamic'; blockSize = 32MB; ops = @((OpWrite 0 8), (OpWrite 4090 12), (OpWrite 40000 64), (OpWrite 65528 8)) },
      @{ file = 'b1-diff-2m.vhdx'; ops = @((OpWrite 2 4), (OpWrite 4094 4), (OpWrite 40032 64), (OpWrite 65532 8), (OpWrite 67584 8)) },
      @{ file = 'b2-diff-1m.vhdx'; blockSize = 1MB; ops = @((OpWrite 3 2), (OpWrite 40060 8), (OpWrite 67000 16), (OpWrite 20480 2048 512)) }
    )
  },
  # 4096 bytes logical sectors (1539 sectors)
  @{ size = 6MB + 3 * 4096; layers = @(
      @{ file = 'c0-dyn-4k.vhdx'; type = 'Dynamic'; blockSize = 2MB; sectorSize = 4096; ops = @((OpWrite 0 2), (OpWrite 510 4), (OpWrite 1537 2)) },
      @{ file = 'c1-diff-4k.vhdx'; ops = @((OpWrite 1 2), (OpWrite 512 1), (OpWrite 1538 1)) }
    )
  },
  # fixed (6149 sectors)
  @{ size = 3MB + 5 * 512; layers = @(
      @{ file = 'd0-fixed.vhdx'; type = 'Fixed'; ops = @((OpWrite 0 4), (OpWrite 3000 8), (OpWrite 6146 3)) },
      @{ file = 'd1-diff.vhdx'; ops = @((OpWrite 2 4), (OpWrite 6147 2)) }
    )
  },
  # more than 4 GiB: several sector bitmap blocks, interleaved with the payload blocks in the BAT (16785411 sectors)
  @{ size = 8GB + 4MB + 3 * 512; layers = @(
      @{ file = 'f0-dyn-8g.vhdx'; type = 'Dynamic'; blockSize = 1MB; ops = @((OpWrite 100 8), (OpWrite 8388604 8), (OpWrite 12582912 8), (OpWrite 16778216 8), (OpWrite 16785408 3)) },
      @{ file = 'f1-diff-8g.vhdx'; ops = @((OpWrite 104 4), (OpWrite 8388606 4), (OpWrite 10000000 16), (OpWrite 12582916 8), (OpWrite 16778220 2), (OpWrite 16785410 1)) }
    )
  },
  # trimmed blocks, in a dynamic file then in a differencing one
  @{ size = 8MB; layers = @(
      @{ file = 'e0-dyn-2m.vhdx'; type = 'Dynamic'; blockSize = 2MB; ops = @((OpWrite 0 8), (OpWrite 4096 8), (OpWrite 8192 8), (OpWrite 12293 8), (OpTrim 0 4096)) },
      @{ file = 'e1-diff.vhdx'; ops = @((OpWrite 4100 4), (OpTrim 4096 4096), (OpTrim 8192 4096), (OpWrite 12288 2), (OpTrim 12300 100)) }
    )
  }
)

function New-RandomOps($Rng, [int64]$Sectors, [int]$BlockSectors, [int]$Count) {
  $ops = @()
  for ($i = 0; $i -lt $Count; $i++) {
    $kind = $Rng.Next(0, 10)
    if ($kind -lt 7) {
      $lba = [int64]($Rng.NextDouble() * $Sectors)
      $ops += OpWrite $lba ([Math]::Min($Rng.Next(1, 700), $Sectors - $lba))
    } else {
      # block aligned
      $lba = [int64]$Rng.Next(0, [int][Math]::Ceiling($Sectors / $BlockSectors)) * $BlockSectors
      $blockCount = [int][Math]::Min($BlockSectors, $Sectors - $lba)
      if ($kind -eq 7) { $ops += OpWrite $lba $blockCount 64 }
      elseif ($kind -eq 8) { $ops += OpTrim $lba $blockCount }
      else {
        $start = $lba + $Rng.Next(0, $blockCount)
        $ops += OpTrim $start ([Math]::Min($Rng.Next(1, 3000), $Sectors - $start))
      }
    }
  }
  $ops += OpWrite ($Sectors - 2) 2
  $ops
}

function New-RandomChain($Rng, [int64]$Size, [int]$SectorSize, $Layers) {
  foreach ($layer in $Layers) {
    # the block size of a layer created with the default one is only known once it exists: 2 MiB is used
    # to align the operations, any alignment gives a valid test
    $blockSize = if ($layer.blockSize) { $layer.blockSize } else { 2MB }
    $layer.ops = @(New-RandomOps $Rng ($Size / $SectorSize) ($blockSize / $SectorSize) 40)
  }
  @{ size = $Size; layers = $Layers }
}

$out = Join-Path $Dir $Set
$vmName = $prefix + 'vm'
if ($Set -eq 'unit') { Get-VM -Name $vmName -ErrorAction SilentlyContinue | Remove-VM -Force }
if (Test-Path $out) { Remove-Item -Recurse -Force $out }
New-Item -ItemType Directory -Force $out | Out-Null

if ($Set -eq 'unit') {
  $chains = $unitChains
} else {
  $rng = New-Object System.Random $Seed
  $chains = @(
    (New-RandomChain $rng (200MB + 7 * 512) 512 @(
        @{ file = 'r0-dyn.vhdx'; type = 'Dynamic' },
        @{ file = 'r1-diff.vhdx' },
        @{ file = 'r2-diff-1m.vhdx'; blockSize = 1MB },
        @{ file = 'r3-diff-32m.vhdx'; blockSize = 32MB },
        @{ file = 'r4-diff.vhdx' }
      )),
    (New-RandomChain $rng (100MB + 4096) 4096 @(
        @{ file = 's0-dyn-4k.vhdx'; type = 'Dynamic'; sectorSize = 4096 },
        @{ file = 's1-diff.vhdx' },
        @{ file = 's2-diff-1m.vhdx'; blockSize = 1MB }
      )),
    (New-RandomChain $rng (64MB + 512) 512 @(
        @{ file = 't0-fixed.vhdx'; type = 'Fixed' },
        @{ file = 't1-diff.vhdx' },
        @{ file = 't2-diff-32m.vhdx'; blockSize = 32MB }
      )),
    (New-RandomChain $rng (64MB + 512) 512 @(
        @{ file = 'u0-dyn-1m.vhdx'; type = 'Dynamic'; blockSize = 1MB },
        @{ file = 'u1-diff-1m.vhdx'; blockSize = 1MB },
        @{ file = 'u2-diff-1m.vhdx'; blockSize = 1MB }
      ))
  )
}

$files = @()
foreach ($chain in $chains) {
  $parent = $null
  $tag = 0
  foreach ($layer in $chain.layers) {
    $tag++
    $path = Join-Path $out ($prefix + $layer.file)
    $params = @{ Path = $path }
    if ($layer.blockSize) { $params.BlockSizeBytes = $layer.blockSize }
    if ($parent) {
      $params.Differencing = $true
      $params.ParentPath = $parent
    } else {
      $params.SizeBytes = $chain.size
      $params[$layer.type] = $true
      if ($layer.sectorSize) { $params.LogicalSectorSizeBytes = $layer.sectorSize }
    }
    New-VHD @params | Out-Null
    Invoke-Ops $path $tag $layer.ops
    $parentName = $null
    if ($parent) { $parentName = Split-Path -Leaf $parent }
    $files += @{ file = $prefix + $layer.file; parent = $parentName; tag = $tag; ops = $layer.ops }
    $parent = $path
  }
}

if ($Set -eq 'unit') {
  # a real VM with checkpoints: the .avhdx are created and named by Hyper-V
  $vmDisk = Join-Path $out ($prefix + 'g0-vm.vhdx')
  New-VHD -Path $vmDisk -SizeBytes (40MB) -Dynamic | Out-Null
  $ops = @((OpWrite 0 8), (OpWrite 30000 8))
  Invoke-Ops $vmDisk 1 $ops
  $files += @{ file = Split-Path -Leaf $vmDisk; parent = $null; tag = 1; ops = $ops }
  New-VM -Name $vmName -Generation 2 -MemoryStartupBytes 256MB -NoVHD -Path (Join-Path $out 'vm') | Out-Null
  Set-VM -Name $vmName -CheckpointType Standard -AutomaticCheckpointsEnabled $false
  Add-VMHardDiskDrive -VMName $vmName -Path $vmDisk
  $parent = $vmDisk
  foreach ($tag in 2, 3) {
    Checkpoint-VM -Name $vmName -SnapshotName "cp$tag"
    # the path of the drive is not always updated when Checkpoint-VM returns
    for ($try = 0; $try -lt 50; $try++) {
      $leaf = (Get-VMHardDiskDrive -VMName $vmName).Path
      if ($leaf -ne $parent) { break }
      Start-Sleep -Milliseconds 200
    }
    if ($leaf -eq $parent) { throw "no new .avhdx after the checkpoint cp$tag" }
    $ops = @((OpWrite ($tag * 2) 4), (OpWrite (30000 + $tag * 2) 4), (OpWrite (70000 + $tag) 2))
    Invoke-Ops $leaf $tag $ops
    $files += @{ file = Split-Path -Leaf $leaf; parent = Split-Path -Leaf $parent; tag = $tag; ops = $ops }
    $parent = $leaf
  }
}

# done once every file has its final content: a parent must not be mounted writable once it has a child
foreach ($file in $files) {
  $path = Join-Path $out $file.file
  $vhd = Get-VHD -Path $path
  $file.vhdType = [string]$vhd.VhdType
  $file.virtualSize = $vhd.Size
  $file.fileSize = $vhd.FileSize
  $file.blockSize = $vhd.BlockSize
  $file.logicalSectorSize = $vhd.LogicalSectorSize
  $file.physicalSectorSize = $vhd.PhysicalSectorSize
  $file.parentPath = $vhd.ParentPath
  $file.chunkSize = $chunkSize
  $file.sha256 = Get-ChunkHashes $path
}

# not Set-Content: Windows PowerShell would add a BOM
[IO.File]::WriteAllText((Join-Path $out 'manifest.json'), (ConvertTo-Json -Depth 6 -InputObject @{ files = $files }))
"done: $($files.Count) files in $out"
