> This file contains all changes that have not been released yet.
>
> Keep in mind the changelog is addressed to **users** and should be
> understandable by them.

### Security

- [REST API] Requests that change something, and WebSocket connections, are now refused when they come from another origin, including another subdomain of the same site, whatever the authentication (e.g. HTTP basic credentials remembered by the browser) (PR [#11114](https://github.com/vatesfr/xen-orchestra/pull/11114))

### Enhancements

> Users must be able to say: "Nice enhancement, I'm eager to test it"

- [Backups/Replication] CBT is enabled on the replicated disks before the snapshot of the replicated VM. A disk whose CBT cannot be enabled is still replicated, with a warning in the backup log, except when the target storage repository does not support CBT (e.g. XOSTOR) (PR [#11071](https://github.com/vatesfr/xen-orchestra/pull/11071))
- [REST API] New WebSocket endpoints `GET /rest/v0/vms/{id}/console` and `GET /rest/v0/hosts/{id}/console` to open the console of a VM or of a host, with the new RBAC actions `vm: console` and `host: console` (PR [#11114](https://github.com/vatesfr/xen-orchestra/pull/11114))

### Bug fixes

> Users must be able to say: "I had this issue, happy to know it's fixed"

- [Continuous Replication] When the state of a replicated disk cannot be checked before a delta (e.g. a broken disk chain on the target SR), the replication of the VM to that SR now fails with `can't check target replica disk state` instead of silently creating a new replica VM, which left the previous one and its snapshots orphaned (PR [#11077](https://github.com/vatesfr/xen-orchestra/pull/11077))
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
- @xen-orchestra/backups minor
- @xen-orchestra/proxy minor
- @xen-orchestra/rest-api minor
- @xen-orchestra/xapi minor
- xo-server minor

<!--packages-end-->
