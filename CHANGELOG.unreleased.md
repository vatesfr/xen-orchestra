> This file contains all changes that have not been released yet.
>
> Keep in mind the changelog is addressed to **users** and should be
> understandable by them.

### Security

### Enhancements

> Users must be able to say: "Nice enhancement, I'm eager to test it"

- [XOA/Updates] On an airgap appliance, show "Airgap XOA - no online upgrade available" instead of an update error (PR [#11089](https://github.com/vatesfr/xen-orchestra/pull/11089))
- [Backups] From XO 5, a running backup or mirror backup job can be cancelled again from the backup overview, and the cleanup of an aborted backup job can be stopped from the tasks view ("Stop cleanup now"). An abort refused by XO now shows an error (PR [#11068](https://github.com/vatesfr/xen-orchestra/pull/11068))
- [REST API] `POST /rest/v0/backup-archives/{id}/actions/restore_vm` restores a VM backup archive on an SR and returns the id of the restored VM (PR [#11067](https://github.com/vatesfr/xen-orchestra/pull/11067))
- [Backups] The retention on the source (rolling snapshot, removal of the snapshot data) and on the destination runs in its own subtask of the backup log (`source retention`, `destination retention`), and each retry of XAPI to destroy a snapshot or a replica still in use (`VDI_IN_USE`) is reported as a warning of this subtask: a run waiting on it no longer looks stuck after `clean-vm` (PR [#11029](https://github.com/vatesfr/xen-orchestra/pull/11029))
- [REST API] Expose the size transferred by each VM backup (`transferredSize`), to measure the network usage of backups (PR [#11092](https://github.com/vatesfr/xen-orchestra/pull/11092))
- [Plugins/package-manager] New plugin to list and upgrade the Debian packages of the XO appliance with apt: REST routes restricted to administrators, upgrade of all, the security or a list of packages in an XO task with an optional reboot, a plan of what the upgrade would do with pre-checks (running tasks, package lock, interrupted installation, disk space), package indexes refreshed every 12 hours (PR [#9659](https://github.com/vatesfr/xen-orchestra/pull/9659))
- [XO6/Administration] New "OS updates" page under Administration > Settings, once the package-manager plugin is loaded: summary of the available packages, security updates and reboot requirement, filterable list with selection, update plan with pre-checks and the choice to reboot the appliance after the upgrade, last refresh and last upgrade with a link to its task and to the history (PR [#9659](https://github.com/vatesfr/xen-orchestra/pull/9659))

### Bug fixes

> Users must be able to say: "I had this issue, happy to know it's fixed"

- [Remotes] Disabling and re-enabling an NFS remote no longer leaks file descriptors, contribution by [@pcbeingused33](https://github.com/pcbeingused33), fixes issue [#11064](https://github.com/vatesfr/xen-orchestra/issues/11064) (PR [#11076](https://github.com/vatesfr/xen-orchestra/pull/11076))
- [Backups/Replication] Fix the replication failing with `INVALID_VALUE` after raising the number of vCPUs of the source VM above its previous maximum (Issue [#10585](https://github.com/vatesfr/xen-orchestra/issues/10585), PR [#11046](https://github.com/vatesfr/xen-orchestra/pull/11046))
- [Backups] When the destruction of a VM (e.g. an old snapshot or replica) fails because one of its disks is in use (`VDI_IN_USE`), XO disconnects its disks from the control domain before retrying, as it already did for a disk alone (PR [#11029](https://github.com/vatesfr/xen-orchestra/pull/11029))
- [Servers] Pools reached through a slow link (512 kbit/s or less, e.g. satellite) no longer stay stuck synchronizing forever: large updates from the pool are no longer cut after 66 seconds (PR [#11061](https://github.com/vatesfr/xen-orchestra/pull/11061))

### Packages to release

> When modifying a package, add it here with its release type.
>
> The format is the following: `- $packageName $releaseType`
>
> Where `$releaseType` is
>
> - patch: if the change is a bug fix or a simple code improvement
> - minor: if the change is a new feature
> - major: if the change breaks compatibility
>
> Keep this list alphabetically ordered to avoid merge conflicts

<!--packages-start-->

- @vates/types minor
- @xen-orchestra/acl minor
- @xen-orchestra/backup-archive patch
- @xen-orchestra/backups minor
- @xen-orchestra/proxy minor
- @xen-orchestra/rest-api minor
- @xen-orchestra/web minor
- @xen-orchestra/web-core minor
- @xen-orchestra/xapi patch
- complex-matcher minor
- xen-api patch
- xo-server minor
- xo-server-package-manager minor
- xo-web minor

<!--packages-end-->
