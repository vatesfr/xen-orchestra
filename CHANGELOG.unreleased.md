> This file contains all changes that have not been released yet.
>
> Keep in mind the changelog is addressed to **users** and should be
> understandable by them.

### Security

### Enhancements

> Users must be able to say: "Nice enhancement, I'm eager to test it"

- [XOA/Updates] On an airgap appliance, show "Airgap XOA - no online upgrade available" instead of an update error (PR [#11089](https://github.com/vatesfr/xen-orchestra/pull/11089))

### Bug fixes

> Users must be able to say: "I had this issue, happy to know it's fixed"

- [Proxy] Unref the HTTP socket during `appliance.updater.upgrade` so an in-progress upgrade call does not prevent graceful shutdown (fixes [#11090](https://github.com/vatesfr/xen-orchestra/issues/11090))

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

- @xen-orchestra/proxy patch
- xo-web minor

<!--packages-end-->
