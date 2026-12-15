> This file contains all changes that have not been released yet.
>
> Keep in mind the changelog is addressed to **users** and should be
> understandable by them.

### Security

### Enhancements

> Users must be able to say: "Nice enhancement, I'm eager to test it"

- [Backups/Replication] CBT is enabled on the replicated disks before the snapshot of the replicated VM. A disk whose CBT cannot be enabled is still replicated, with a warning in the backup log, except when the target storage repository does not support CBT (e.g. XOSTOR) (PR [#11071](https://github.com/vatesfr/xen-orchestra/pull/11071))

### Bug fixes

> Users must be able to say: "I had this issue, happy to know it's fixed"

- [Continuous Replication] When the state of a replicated disk cannot be checked before a delta (e.g. a broken disk chain on the target SR), the replication of the VM to that SR now fails with `can't check target replica disk state` instead of silently creating a new replica VM, which left the previous one and its snapshots orphaned (PR [#11077](https://github.com/vatesfr/xen-orchestra/pull/11077))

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
- @xen-orchestra/backups minor
- @xen-orchestra/proxy minor
- @xen-orchestra/xapi minor
- xo-server minor

<!--packages-end-->
