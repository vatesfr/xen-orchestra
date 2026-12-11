> This file contains all changes that have not been released yet.
>
> Keep in mind the changelog is addressed to **users** and should be
> understandable by them.

### Security

### Enhancements

> Users must be able to say: "Nice enhancement, I'm eager to test it"

### Bug fixes

> Users must be able to say: "I had this issue, happy to know it's fixed"

- [REST API] `PATCH /rest/v0/acl-privileges/{id}` accepts `"selector": null` to remove the selector of a privilege, it used to be rejected as an invalid parameter (PR [#11042](https://github.com/vatesfr/xen-orchestra/pull/11042))
- [V2V] Fix `VCPU_MAX_NOT_CORES_PER_SOCKET_MULTIPLE` when the number of vCPUs of the VM is not a multiple of the cores per socket of the template (e.g. 3 vCPUs with a 2 cores per socket template). The topology of the VMware VM is kept instead when possible, VMs with automatic cores per socket get 1 core per socket (PR [#XXXX](https://github.com/vatesfr/xen-orchestra/pull/XXXX))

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

- @xen-orchestra/vmware-explorer minor
- xo-server patch

<!--packages-end-->
