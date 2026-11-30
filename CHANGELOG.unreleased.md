> This file contains all changes that have not been released yet.
>
> Keep in mind the changelog is addressed to **users** and should be
> understandable by them.

### Security

### Enhancements

> Users must be able to say: "Nice enhancement, I'm eager to test it"

- [REST API] `PATCH /rest/v0/vifs/{id}` can now move a VIF to another network with `networkId` (requires the new `allow-vif` privilege on the target network), and `POST /rest/v0/vifs/{id}/actions/change_mac` changes the MAC address of a VIF (requires `allow-vif` on the VIF's network) (PR [#10743](https://github.com/vatesfr/xen-orchestra/pull/10743))

### Bug fixes

> Users must be able to say: "I had this issue, happy to know it's fixed"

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

- @xen-orchestra/acl minor
- @xen-orchestra/rest-api minor

<!--packages-end-->
