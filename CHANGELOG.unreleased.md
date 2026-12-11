> This file contains all changes that have not been released yet.
>
> Keep in mind the changelog is addressed to **users** and should be
> understandable by them.

### Security

### Enhancements

> Users must be able to say: "Nice enhancement, I'm eager to test it"

- [VDI] Import a RAW disk file from your computer as a new disk of a VM (PR [#11019](https://github.com/vatesfr/xen-orchestra/pull/11019))
- [VDI] Import a dynamic or differencing VHD disk file from your computer as a new disk of a VM (PR [#11021](https://github.com/vatesfr/xen-orchestra/pull/11021))
- [VDI] Import a QCOW2 disk file from your computer as a new disk of a VM (PR [#11032](https://github.com/vatesfr/xen-orchestra/pull/11032))

### Bug fixes

> Users must be able to say: "I had this issue, happy to know it's fixed"

- [REST API] `PATCH /rest/v0/acl-privileges/{id}` accepts `"selector": null` to remove the selector of a privilege, it used to be rejected as an invalid parameter (PR [#11042](https://github.com/vatesfr/xen-orchestra/pull/11042))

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

- @xen-orchestra/web minor
- @xen-orchestra/web-core minor

<!--packages-end-->
