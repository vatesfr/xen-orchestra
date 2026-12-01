> This file contains all changes that have not been released yet.
>
> Keep in mind the changelog is addressed to **users** and should be
> understandable by them.

### Security

### Enhancements

> Users must be able to say: "Nice enhancement, I'm eager to test it"

### Bug fixes

> Users must be able to say: "I had this issue, happy to know it's fixed"

- [Backups] Fix `Body Timeout Error` on incremental backups and replications of VMs with several large disks: the number of disks transferred in parallel per VM now also limits the number of exports opened on the host, and it can be set in the advanced settings of the job (PR [#10687](https://github.com/vatesfr/xen-orchestra/pull/10687))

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

- @xen-orchestra/backups minor
- @xen-orchestra/disk-transform minor
- @xen-orchestra/xapi minor
- xo-server minor
- xo-web minor

<!--packages-end-->
