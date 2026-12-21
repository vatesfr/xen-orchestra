> This file contains all changes that have not been released yet.
>
> Keep in mind the changelog is addressed to **users** and should be
> understandable by them.

### Security

### Enhancements

> Users must be able to say: "Nice enhancement, I'm eager to test it"

- [Backups/Replication] CBT is enabled on the replicated disks before the snapshot of the replicated VM. A disk whose CBT cannot be enabled is still replicated, with a warning in the backup log, except when the target storage repository does not support CBT (e.g. XOSTOR) (PR [#11071](https://github.com/vatesfr/xen-orchestra/pull/11071))
- [XO6/Users] The user creation form now states that the email address is currently used for sign in (PR [#11099](https://github.com/vatesfr/xen-orchestra/pull/11099))
- [Rolling Pool Update] A rolling pool update or reboot is refused when a running or paused VM has an `hvm_serial` value that an up-to-date XCP-ng host rejects, as the VM would crash during its migration. XO shows the VMs, the value and the commands to remove it (PR [#11084](https://github.com/vatesfr/xen-orchestra/pull/11084))
- [REST API/Networks] A network's name, description, NBD, `automatic` flag and default locking mode can be changed with `PATCH /rest/v0/networks/{id}`, and its MTU with `POST /rest/v0/networks/{id}/actions/change_mtu` (PR [#10991](https://github.com/vatesfr/xen-orchestra/pull/10991))
- [REST API/Networks] Network creation accepts `name_label`, `name_description` and `MTU`, the names `GET /rest/v0/networks/{id}` returns, and `pifId`; `name`, `description`, `mtu` and `pif` are deprecated but still work (PR [#10991](https://github.com/vatesfr/xen-orchestra/pull/10991))

### Bug fixes

> Users must be able to say: "I had this issue, happy to know it's fixed"

- [Continuous Replication] When the state of a replicated disk cannot be checked before a delta (e.g. a broken disk chain on the target SR), the replication of the VM to that SR now fails with `can't check target replica disk state` instead of silently creating a new replica VM, which left the previous one and its snapshots orphaned (PR [#11077](https://github.com/vatesfr/xen-orchestra/pull/11077))
- [V2V] Resuming an import whose disks were moved to another SR (which drops their import marks) now fails before anything is transferred, naming the disks to detach or delete, instead of failing with `DEVICE_ALREADY_EXISTS` and leaving an orphan VDI; a failed or aborted import no longer leaves its VDIs behind (PR [#11020](https://github.com/vatesfr/xen-orchestra/pull/11020))
- [V2V] When the import of one disk fails, the other disks of the VM are stopped right away instead of transferring to the end, and the import reports the disk that failed (PR [#11020](https://github.com/vatesfr/xen-orchestra/pull/11020))
- [V2V] When the delta import of a VM stopped on the source fails, the imported VM is reverted to its "after partial import from V2V" snapshot, so that running the import again resumes it instead of failing with `DEVICE_ALREADY_EXISTS`; a VM that a run can resume from is no longer destroyed when something fails after its first pass (PR [#11020](https://github.com/vatesfr/xen-orchestra/pull/11020))
- [Backups/Metadata] The progress of XO config and pool metadata backups now reaches 100% instead of staying at 1% (PR [#11093](https://github.com/vatesfr/xen-orchestra/pull/11093))
- [Network] Saving a network's settings no longer unplugs and replugs all its VIFs and PIFs when its MTU is unchanged (PR [#10991](https://github.com/vatesfr/xen-orchestra/pull/10991))
- [Network] When one of a network's new settings fails to apply, the settings already changed are restored instead of being left half-applied (PR [#10991](https://github.com/vatesfr/xen-orchestra/pull/10991))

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
- @xen-orchestra/backups minor
- @xen-orchestra/proxy minor
- @xen-orchestra/qa-test patch
- @xen-orchestra/rest-api minor
- @xen-orchestra/web minor
- @xen-orchestra/web-core minor
- @xen-orchestra/xapi minor
- xo-server minor
- xo-web minor

<!--packages-end-->
