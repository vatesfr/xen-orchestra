> This file contains all changes that have not been released yet.
>
> Keep in mind the changelog is addressed to **users** and should be
> understandable by them.

### Security

### Enhancements

> Users must be able to say: "Nice enhancement, I'm eager to test it"

- [XOA/Updates] On an airgap appliance, show "Airgap XOA - no online upgrade available" instead of an update error (PR [#11089](https://github.com/vatesfr/xen-orchestra/pull/11089))
- [Backups] From XO 5, a running backup or mirror backup job can be cancelled again from the backup overview, and the cleanup of an aborted backup job can be stopped from the tasks view ("Stop cleanup now"). An abort refused by XO now shows an error (PR [#11068](https://github.com/vatesfr/xen-orchestra/pull/11068))

### Bug fixes

> Users must be able to say: "I had this issue, happy to know it's fixed"

- [Remotes] Disabling and re-enabling an NFS remote no longer leaks file descriptors, contribution by [@pcbeingused33](https://github.com/pcbeingused33), fixes issue [#11064](https://github.com/vatesfr/xen-orchestra/issues/11064) (PR [#11076](https://github.com/vatesfr/xen-orchestra/pull/11076))
- [Backups/Replication] Fix the replication failing with `INVALID_VALUE` after raising the number of vCPUs of the source VM above its previous maximum (Issue [#10585](https://github.com/vatesfr/xen-orchestra/issues/10585), PR [#11046](https://github.com/vatesfr/xen-orchestra/pull/11046))
- [xo-server] Fix `vm.createCloudInitConfigDrive` rejecting the `coreos` parameter, so a CoreOS config drive could not be created through the API (Issue [#10785](https://github.com/vatesfr/xen-orchestra/issues/10785)) (PR [#10998](https://github.com/vatesfr/xen-orchestra/pull/10998))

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

- @xen-orchestra/backups patch
- @xen-orchestra/proxy minor
- complex-matcher minor
- xo-server patch
- xo-web minor

<!--packages-end-->
