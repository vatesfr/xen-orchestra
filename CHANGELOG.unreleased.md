> This file contains all changes that have not been released yet.
>
> Keep in mind the changelog is addressed to **users** and should be
> understandable by them.

### Security

### Enhancements

> Users must be able to say: "Nice enhancement, I'm eager to test it"

- [i18n] Update Czech, Danish, Dutch, German, Korean, Portuguese, Portuguese (Brasil), Slovak, Spanish, Swedish and Turkish translations (PR [#10680](https://github.com/vatesfr/xen-orchestra/pull/10680))
- [VDI] Disks of running VMs can be resized when XAPI supports online resize (PR [#10845](https://github.com/vatesfr/xen-orchestra/pull/10845))

### Bug fixes

> Users must be able to say: "I had this issue, happy to know it's fixed"

- [Disks/Import] Importing content into an existing disk no longer fails, contribution by [@Le0wang06](https://github.com/Le0wang06), fixes issue [#10784](https://github.com/vatesfr/xen-orchestra/issues/10784) (PR [#10912](https://github.com/vatesfr/xen-orchestra/pull/10912))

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
- @xen-orchestra/rest-api patch
- @xen-orchestra/web-core minor
- @xen-orchestra/xapi minor
- xo-server patch

<!--packages-end-->
