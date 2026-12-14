> This file contains all changes that have not been released yet.
>
> Keep in mind the changelog is addressed to **users** and should be
> understandable by them.

### Security

### Enhancements

> Users must be able to say: "Nice enhancement, I'm eager to test it"

- [REST API/VIFs] VIFs can be restricted to a list of VLANs (VLAN filtering, XCP-ng 8.3) (PR [#10742](https://github.com/vatesfr/xen-orchestra/pull/10742))
- [VM/Network] Changing the MAC address of a VIF keeps the VLANs it is restricted to, and moving it to a network with a VLAN is refused until they are removed (PR [#10742](https://github.com/vatesfr/xen-orchestra/pull/10742))
- [Backup/Restore] Incremental restores and replications keep the VLANs a VIF is restricted to, and warn in the log when the target cannot (PR [#10742](https://github.com/vatesfr/xen-orchestra/pull/10742))
- [XO6/VMs] Bulk power state actions show the skipped VMs and why, and no longer ask to type the number of VMs (PR [#11048](https://github.com/vatesfr/xen-orchestra/pull/11048))

### Bug fixes

> Users must be able to say: "I had this issue, happy to know it's fixed"

- [REST API] `PATCH /rest/v0/acl-privileges/{id}` accepts `"selector": null` to remove the selector of a privilege, it used to be rejected as an invalid parameter (PR [#11042](https://github.com/vatesfr/xen-orchestra/pull/11042))
- [Rolling Pool Update] Resuming an update while the VM migrations of the interrupted evacuation are still running no longer fails with `CANNOT_EVACUATE_HOST`: XO waits for them to finish before evacuating the host again (PR [#11030](https://github.com/vatesfr/xen-orchestra/pull/11030))
- [SDN Controller] A host that joins a pool with private networks is now wired into them as soon as the host is enabled (PR [#10903](https://github.com/vatesfr/xen-orchestra/pull/10903))
- [SDN Controller] When a host is ejected from a pool, the tunnels to it are now removed from the remaining hosts (including the star-center host), so no stale tunnel is left on the pool after a host leaves a pool with private networks (PR [#10903](https://github.com/vatesfr/xen-orchestra/pull/10903))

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
- @xen-orchestra/qa-test minor
- @xen-orchestra/rest-api minor
- @xen-orchestra/web minor
- @xen-orchestra/web-core minor
- @xen-orchestra/xapi minor
- xo-server minor
- xo-server-sdn-controller patch
<!--packages-end-->
