> This file contains all changes that have not been released yet.
>
> Keep in mind the changelog is addressed to **users** and should be
> understandable by them.

### Security

### Enhancements

> Users must be able to say: "Nice enhancement, I'm eager to test it"

- [REST API/VIFs] VIFs can be restricted to a list of VLANs (VLAN filtering, XCP-ng 8.3) (PR [#10742](https://github.com/vatesfr/xen-orchestra/pull/10742))
- [VM/Network] Changing the MAC address of a VIF keeps the VLANs it is restricted to, and moving it to a network with a VLAN is refused until they are removed (PR [#10742](https://github.com/vatesfr/xen-orchestra/pull/10742))
- [Backup/Restore] Incremental restores and replications keep the VLANs a VIF is restricted to, and warn in the log when the target cannot (PR [#10742](https://github.com/vatesfr/xen-orchestra/pull/10742))
- [XO6/VMs] Bulk power state actions show the skipped VMs and why, and no longer ask to type the number of VMs (PR [#11048](https://github.com/vatesfr/xen-orchestra/pull/11048))
- [XOA] Register the appliance from the XOA page (PR [#10932](https://github.com/vatesfr/xen-orchestra/pull/10932))
- [Backups] A backup job running in a backup worker, the default, can now be aborted from its task, and its cleanup skipped with `skipCleanup`, as in the xo-server process. Once its cleanup is skipped, a worker that sends nothing for `backups.workerKillDelay` (5 minutes by default) is killed (PR [#10980](https://github.com/vatesfr/xen-orchestra/pull/10980))
- [Backups] A merge shows its progress in the backup log (PR [#10980](https://github.com/vatesfr/xen-orchestra/pull/10980))
- [REST API] The XO configuration is now restored with `POST /rest/v0/backup-archives/{id}/actions/restore_xo_config`; the `xo-config-backup-archives` collection is removed, its archives are listed with `GET /rest/v0/backup-archives?type=xo-config-backup` (PR [#11065](https://github.com/vatesfr/xen-orchestra/pull/11065))
- [REST API] Restore the metadata of a pool from a backup archive with `POST /rest/v0/backup-archives/{id}/actions/restore_pool_metadata`, on the pool it was backed up from or on another one given as `poolId` (PR [#11066](https://github.com/vatesfr/xen-orchestra/pull/11066))

### Bug fixes

> Users must be able to say: "I had this issue, happy to know it's fixed"

- [REST API] `PATCH /rest/v0/acl-privileges/{id}` accepts `"selector": null` to remove the selector of a privilege, it used to be rejected as an invalid parameter (PR [#11042](https://github.com/vatesfr/xen-orchestra/pull/11042))
- [Rolling Pool Update] Resuming an update while the VM migrations of the interrupted evacuation are still running no longer fails with `CANNOT_EVACUATE_HOST`: XO waits for them to finish before evacuating the host again (PR [#11030](https://github.com/vatesfr/xen-orchestra/pull/11030))
- [Backups] Fix delta backups using CBT failing with `The value of "offset" is out of range` when the virtual size of a disk is not a multiple of 2 MiB (PR [#11011](https://github.com/vatesfr/xen-orchestra/pull/11011))
- [Backup/Live restore] Fix the kernel of the XO appliance hanging after a live restore with a cache (PR [#11002](https://github.com/vatesfr/xen-orchestra/pull/11002))

- [V2V] Importing a VMware VM with an odd number of vCPUs on a template with 2 cores per socket (e.g. Windows) no longer fails to start or dock the VM with `VCPU_MAX_NOT_CORES_PER_SOCKET_MULTIPLE` (PR [#11055](https://github.com/vatesfr/xen-orchestra/pull/11055))
- [Disks/Import] Importing content into an existing disk no longer fails, contribution by [@Le0wang06](https://github.com/Le0wang06), fixes issue [#10784](https://github.com/vatesfr/xen-orchestra/issues/10784) (PR [#10912](https://github.com/vatesfr/xen-orchestra/pull/10912))
- [Backups] A backup worker of xo-server (not of an XO Proxy) that ends without its result, e.g. killed by the out-of-memory killer, no longer leaves its backup log pending until XO restarts, and the log says how the worker ended (PR [#10980](https://github.com/vatesfr/xen-orchestra/pull/10980))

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
- @xen-orchestra/backup-archive minor
- @xen-orchestra/backups minor
- @xen-orchestra/mixins patch
- @xen-orchestra/qa-test minor
- @xen-orchestra/rest-api minor
- @xen-orchestra/web minor
- @xen-orchestra/web-core minor
- @xen-orchestra/xapi minor
- xo-server minor

<!--packages-end-->
