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
- [Stats] Refreshing stats only downloads the data added since the previous refresh, reducing the traffic between XO and the hosts (PR [#11060](https://github.com/vatesfr/xen-orchestra/pull/11060))
- [Pool] New `httpCompression` option of a pool connection (`server.add` and `server.set` API, `POST /rest/v0/servers`), off by default: XO asks the pool for compressed API and stats responses, to save bandwidth on slow links. It needs a XAPI version that supports it, other hosts answer uncompressed as before (PR [#PRNUM](https://github.com/vatesfr/xen-orchestra/pull/PRNUM))
- [Pool] New `lowBandwidth` option of a pool connection (`server.add` and `server.set` API, `POST /rest/v0/servers`), off by default, for pools behind slow or metered links: XO downloads less at each connection and when idle, at the cost of freshness (changes made outside XO appear within 10 seconds, alarms and messages are limited to the last 7 days and refreshed every 5 minutes, stats once a minute, missing patches once an hour) (PR [#PRNUM](https://github.com/vatesfr/xen-orchestra/pull/PRNUM))
- [Pool] When connecting to a pool, its hosts, storage and VMs are displayed before the rest is downloaded, and the pool and host records are no longer downloaded several times: hosts and VMs are displayed after 9 seconds instead of 20 on a 256 kbit/s link (PR [#PRNUM](https://github.com/vatesfr/xen-orchestra/pull/PRNUM))

### Bug fixes

> Users must be able to say: "I had this issue, happy to know it's fixed"

- [Servers] Pools reached through a slow link (512 kbit/s or less, e.g. satellite) no longer stay stuck synchronizing forever: large updates from the pool are no longer cut after 66 seconds (PR [#11061](https://github.com/vatesfr/xen-orchestra/pull/11061))
- [REST API] `PATCH /rest/v0/acl-privileges/{id}` accepts `"selector": null` to remove the selector of a privilege, it used to be rejected as an invalid parameter (PR [#11042](https://github.com/vatesfr/xen-orchestra/pull/11042))
- [Rolling Pool Update] Resuming an update while the VM migrations of the interrupted evacuation are still running no longer fails with `CANNOT_EVACUATE_HOST`: XO waits for them to finish before evacuating the host again (PR [#11030](https://github.com/vatesfr/xen-orchestra/pull/11030))
- [Servers] Connecting to a pool no longer downloads all its messages twice: up to 5 MB less per connection, which matters on slow links (PR [#11062](https://github.com/vatesfr/xen-orchestra/pull/11062))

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
- xen-api minor
- xo-server minor
<!--packages-end-->
