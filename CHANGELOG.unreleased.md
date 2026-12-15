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
- [Backups] A backup job running on an XO Proxy can now be aborted from its task, and its cleanup skipped with `skipCleanup`, with or without backup workers on the proxy, once the proxy is updated. Aborting it on a proxy too old fails with an error asking to upgrade it (PR [#11026](https://github.com/vatesfr/xen-orchestra/pull/11026))
- [VDI] Import a RAW or VHD disk file from your computer as a new disk of a VM (PR [#11052](https://github.com/vatesfr/xen-orchestra/pull/11052))
- [SR] Create or import a VDI from the VDIs tab of a storage repository (PR [#11052](https://github.com/vatesfr/xen-orchestra/pull/11052))
- [i18n] Update Czech, Dutch and Swedish translations (PR [#10994](https://github.com/vatesfr/xen-orchestra/pull/10994))
- [XO6/Host/VM/Pool] Add a Stats tab showing the CPU, RAM, network and load (or disk for VMs) charts over the last 10 minutes, 2 hours, week or year, averaged or summed by default or with one line per CPU, interface, disk or host (PR [#10956](https://github.com/vatesfr/xen-orchestra/pull/10956))
- [REST API] Change the description of one of your own authentication tokens with `PATCH /rest/v0/users/{id}/authentication_tokens/{authenticationTokenId}` (PR [#11034](https://github.com/vatesfr/xen-orchestra/pull/11034))
- [XO6/VM] Edit the name, description and tags of a VM (PR [#11014](https://github.com/vatesfr/xen-orchestra/pull/11014))
- [REST API] Expose `POST /rest/v0/backup-archives/actions/delete` to delete VM, XO config and pool metadata backup archives (PR [#10970](https://github.com/vatesfr/xen-orchestra/pull/10970))
- [Administration/Proxies] Manage the proxies in Administration > Backup & Replication > Proxies: see their status, their available updates and the backup jobs and repositories using them, edit, upgrade, force upgrade or delete them (PR [#11008](https://github.com/vatesfr/xen-orchestra/pull/11008))
- [REST API] Add `POST /rest/v0/vms/{id}/actions/eject_cd` to eject the CD from a VM, or the CDs chosen with the optional `vbdIds` (PR [#10660](https://github.com/vatesfr/xen-orchestra/pull/10660))
- [XO6/Backup archives] Add delete and health check actions (PR [#11027](https://github.com/vatesfr/xen-orchestra/pull/11027))

### Bug fixes

> Users must be able to say: "I had this issue, happy to know it's fixed"

- [REST API] `PATCH /rest/v0/acl-privileges/{id}` accepts `"selector": null` to remove the selector of a privilege, it used to be rejected as an invalid parameter (PR [#11042](https://github.com/vatesfr/xen-orchestra/pull/11042))
- [Rolling Pool Update] Resuming an update while the VM migrations of the interrupted evacuation are still running no longer fails with `CANNOT_EVACUATE_HOST`: XO waits for them to finish before evacuating the host again (PR [#11030](https://github.com/vatesfr/xen-orchestra/pull/11030))
- [Backups] Fix delta backups using CBT failing with `The value of "offset" is out of range` when the virtual size of a disk is not a multiple of 2 MiB (PR [#11011](https://github.com/vatesfr/xen-orchestra/pull/11011))
- [Backup/Live restore] Fix the kernel of the XO appliance hanging after a live restore with a cache (PR [#11002](https://github.com/vatesfr/xen-orchestra/pull/11002))
- [V2V] Importing a VMware VM with an odd number of vCPUs on a template with 2 cores per socket (e.g. Windows) no longer fails to start or dock the VM with `VCPU_MAX_NOT_CORES_PER_SOCKET_MULTIPLE` (PR [#11055](https://github.com/vatesfr/xen-orchestra/pull/11055))
- [Disks/Import] Importing content into an existing disk no longer fails, contribution by [@Le0wang06](https://github.com/Le0wang06), fixes issue [#10784](https://github.com/vatesfr/xen-orchestra/issues/10784) (PR [#10912](https://github.com/vatesfr/xen-orchestra/pull/10912))
- [Backups] A backup worker of xo-server (not of an XO Proxy) that ends without its result, e.g. killed by the out-of-memory killer, no longer leaves its backup log pending until XO restarts, and the log says how the worker ended (PR [#10980](https://github.com/vatesfr/xen-orchestra/pull/10980))
- [Backup/Merge worker] Fix the merge worker exiting with `ENAMETOOLONG` after removing a task that failed too many times (PR [#10996](https://github.com/vatesfr/xen-orchestra/pull/10996))
- [Backups] A backup job running on an XO Proxy no longer leaves its backup log pending when the backup worker of the proxy ends without its result, nor does a VM backup job when the connection to the proxy is lost (PR [#11026](https://github.com/vatesfr/xen-orchestra/pull/11026))
- [XO5/Users] Label the user field "Email" instead of "Username", as it is stored and shown as the email in XO 6 (PR [#11053](https://github.com/vatesfr/xen-orchestra/pull/11053))
- [Backup] Editing a backup job right after creating it no longer shows empty retentions until the page is reloaded (PR [#10943](https://github.com/vatesfr/xen-orchestra/pull/10943))
- [VDI export] Exporting the disk of a VM running on a non-master host on a shared SR no longer fails with `SR_BACKEND_FAILURE_46` (PR [#10952](https://github.com/vatesfr/xen-orchestra/pull/10952))
- [REST API] The ACL documentation now lists the `mount` and `export` actions of the `backup-archive` resource (PR [#10970](https://github.com/vatesfr/xen-orchestra/pull/10970))
- [V2V] Disks of a VMware VM sharing the same path on different datastores are no longer mapped to the same disk when an import transfers its delta or is resumed (PR [#11054](https://github.com/vatesfr/xen-orchestra/pull/11054))
- [V2V] Importing a VMware VM whose `.vmx` writes device keys in lowercase (e.g. Veeam replicas) no longer fails with `404 Not Found …/undefined` (PR [#11069](https://github.com/vatesfr/xen-orchestra/pull/11069))
- [V2V] Resuming an import whose disks were moved to another SR (which drops their import marks) now fails before anything is transferred, naming the disks to detach or delete, instead of failing with `DEVICE_ALREADY_EXISTS` and leaving an orphan VDI; the VDI created by a failed import is removed (PR [#XXXXX](https://github.com/vatesfr/xen-orchestra/pull/XXXXX))
- [V2V] Resuming an import whose disks were moved to another SR (which drops their import marks) now fails before anything is transferred, naming the disks to detach or delete, instead of failing with `DEVICE_ALREADY_EXISTS` and leaving an orphan VDI; a failed or aborted import no longer leaves its VDIs behind (PR [#11020](https://github.com/vatesfr/xen-orchestra/pull/11020))
- [V2V] When the import of one disk fails, the other disks of the VM are stopped right away instead of transferring to the end, and the import reports the disk that failed (PR [#11020](https://github.com/vatesfr/xen-orchestra/pull/11020))
- [V2V] When the delta import of a VM stopped on the source fails, the imported VM is reverted to its "after partial import from V2V" snapshot, so that running the import again resumes it instead of failing with `DEVICE_ALREADY_EXISTS`; a VM that a run can resume from is no longer destroyed when something fails after its first pass (PR [#11020](https://github.com/vatesfr/xen-orchestra/pull/11020))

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
- @xen-orchestra/proxy minor
- @xen-orchestra/qa-test minor
- @xen-orchestra/rest-api minor
- @xen-orchestra/vmware-explorer minor
- @xen-orchestra/web minor
- @xen-orchestra/web-core minor
- @xen-orchestra/xapi minor
- xo-server minor
- xo-web patch

<!--packages-end-->
