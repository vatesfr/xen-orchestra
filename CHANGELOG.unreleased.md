> This file contains all changes that have not been released yet.
>
> Keep in mind the changelog is addressed to **users** and should be
> understandable by them.

### Security

### Enhancements

> Users must be able to say: "Nice enhancement, I'm eager to test it"

- [XO6/VMs] Bulk power state actions show the skipped VMs and why, and no longer ask to type the number of VMs (PR [#11048](https://github.com/vatesfr/xen-orchestra/pull/11048))

### Bug fixes

> Users must be able to say: "I had this issue, happy to know it's fixed"

- [REST API] `PATCH /rest/v0/acl-privileges/{id}` accepts `"selector": null` to remove the selector of a privilege, it used to be rejected as an invalid parameter (PR [#11042](https://github.com/vatesfr/xen-orchestra/pull/11042))
- [Rolling Pool Update] Resuming an update while the VM migrations of the interrupted evacuation are still running no longer fails with `CANNOT_EVACUATE_HOST`: XO waits for them to finish before evacuating the host again (PR [#11030](https://github.com/vatesfr/xen-orchestra/pull/11030))
- [XO6/Dashboards] Alarms show their value in the right unit (B/s, KiB, MiB/s), only ratio alarms such as CPU usage are shown as a percentage (PR [#11058](https://github.com/vatesfr/xen-orchestra/pull/11058))
- [REST API] **Breaking:** the `value` of an alarm is now the raw value sent by XAPI, no longer multiplied by 100 (e.g. `"0.962104"` instead of `"96.2"` for 96.2% memory usage), and a new `unit` field gives its unit: `ratio` (between 0 and 1), `B/s`, `KiB` or `MiB/s` (PR [#11058](https://github.com/vatesfr/xen-orchestra/pull/11058))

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
- @xen-orchestra/rest-api minor
- @xen-orchestra/web minor
- @xen-orchestra/web-core minor
- xo-server patch

<!--packages-end-->
