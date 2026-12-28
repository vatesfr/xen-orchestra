<!-- DO NOT EDIT MANUALLY, THIS FILE HAS BEEN GENERATED -->

# @xen-orchestra/v2v-satellite

> Image of the VM deployed on a source hypervisor to serve the disks of the VMs to migrate over NBD

## Usage

The satellite is a small VM that XO deploys on the hypervisor it migrates VMs from, to read their
disks from inside the infrastructure: XO attaches a disk to the satellite, read-only, and the
satellite serves it over NBD. This folder builds its image.

The image is a live system: it runs from a read-only disk and keeps nothing between two boots.

Only VMware is supported for now, see [what is specific to VMware](#what-is-specific-to-vmware).

### What XO relies on

**Its configuration** comes from [cloud-init](https://cloudinit.readthedocs.io/), at each boot:

- the `ssh_authorized_keys` of the user data are the keys of the `xo` user, the only one which can
  log in. Without any, nobody can: there is no password;
- the `ssh_keys` of the user data are its host keys: XO gives the one it expects, and refuses a
  session with a machine which shows another one. Without any, the satellite generates its own;
- the network is DHCP on the first card. A static configuration, the `network` of the metadata, has
  not been tested.

**Reading a disk**: the command of an SSH session of `xo` names a disk attached to the VM, and the
standard streams of the session then speak NBD, read-only, until it ends.

```sh
ssh xo@<address> <disk>
```

Whatever the command, the session can do nothing else: no shell, no forwarding. On the XO side this is
an `NbdStdioClient` of `@vates/nbd-client` whose command is `ssh`, one session per connection.

### XO side

An import from VMware goes through a satellite with `transport: 'satellite'`
(`POST /rest/v0/pools/{id}/actions/import_vms_from_vmware`), in
`packages/xo-server/src/xo-mixins/vmware/_satellite.mjs`:

- XO keeps no record of its satellites. One is a VM whose annotation has a `xo-satellite:` line
  with the fingerprint of the keys of this XO: its key pair, and the host key it gives to all its
  satellites. They are generated on first use in `<datadir>/v2v-satellite`. Deleting that folder
  changes them: the existing satellites are no longer used, and can be deleted;
- the disks of a VM all go through the same satellite, which must run on a host mounting the
  datastores of all of them, connected and out of maintenance. When there are several, each import
  takes the next one. When there is none, one is deployed on such a host, named
  `xo-v2v-satellite-<keys>-<random>`, from the vmdk at `vmware.satellite.imageUrl` of the
  configuration of xo-server, on the port group given as `satellite.network`. It is left running
  for the next imports;
- a disk is attached for as long as it is read, then detached, even when its transfer fails. One
  left attached by an xo-server which was killed is detached by the next import reading it through
  the same satellite: with several satellites, it stays attached, and locked, until then;
- a satellite which fails does not fall back on another transport.

Not handled:

- deleting a satellite, upgrading its image;
- the folder of a deployment which failed before creating its VM: it stays on the datastore, the
  next deployment uses another one;
- a VM whose disks no single host can reach;
- more than 14 disks attached to a satellite at the same time: it has one PVSCSI controller, whose
  16 units include the controller itself and the system disk. The import of the next disk fails
  with `NO_FREE_SLOT`;
- a distributed port group.

### What is specific to VMware

- **The VM**: BIOS firmware, one PVSCSI controller with the vmdk of the image at unit 0, one network
  card. Validated on ESXi 8 with 2 CPUs and 1 GiB of memory. The disks to read are attached to that
  same controller, powered on or not: a hot added disk is seen right away.
- **cloud-init** only reads the [guestinfo keys](https://cloudinit.readthedocs.io/en/latest/reference/datasources/vmware.html)
  of the VM: `guestinfo.userdata`, `guestinfo.metadata` and their `.encoding`.
- **`<disk>`** is the unit number of the disk on the PVSCSI controller.
- **The VMware tools** (`config/package-lists/vmware.list.chroot`) report the addresses of the VM to
  vSphere, and shut the guest down when asked.
- **The vmdk** is two files, to keep together under their names: the descriptor names its extent,
  which is the image as it is.

Another hypervisor needs its own guest tools, a cloud-init datasource
(`etc/cloud/cloud.cfg.d/90-xo-satellite.cfg`), its way to name a disk (`usr/local/bin/xo-satellite`)
and its image format (`scripts/build.sh`).

### Layout

```
auto/config                      live-build options (Debian trixie, hybrid ISO booting from a disk)
config/package-lists/            packages of the live system
config/hooks/normal/             zero the boot menu timeout
                                 (the default hooks of live-build are linked by `lb config`)
config/includes.chroot/          files copied into the live system
  etc/cloud/cloud.cfg.d/90-xo-satellite.cfg    the datasource, the `xo` user
  etc/ssh/sshd_config.d/xo-satellite.conf      the forced command
  usr/local/bin/xo-satellite                   the forced command: a disk -> NBD
scripts/build.sh                 build, check and version the image
scripts/check-image.sh           post-build checks on the image
```

The system only has Debian packages: security updates come from rebuilding the image.

### Build

Same tooling as `@xen-orchestra/autopilot-docking`. On Debian trixie, as root, from a checkout of the
monorepo:

```sh
apt-get install git live-build squashfs-tools xorriso
scripts/build.sh               # produces dist/vates-v2v-satellite-<version>.vmdk, -flat.vmdk and .sha256
lb clean                       # auto/clean also removes generated config files
```

The version is `YYYYMMDDTHHMMSSZ-<sha>`, with `-dirty` if tracked files of this folder are modified.
The build needs a privileged container (live-build mounts chroots).

## Contributions

Contributions are _very_ welcomed, either on the documentation or on
the code.

You may:

- report any [issue](https://github.com/vatesfr/xen-orchestra/issues)
  you've encountered;
- fork and create a pull request.

## License

[AGPL-3.0-or-later](https://spdx.org/licenses/AGPL-3.0-or-later) © [Vates SAS](https://vates.fr)
