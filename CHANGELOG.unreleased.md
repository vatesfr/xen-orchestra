> This file contains all changes that have not been released yet.
>
> Keep in mind the changelog is addressed to **users** and should be
> understandable by them.

### Security

### Enhancements

> Users must be able to say: "Nice enhancement, I'm eager to test it"

- [XOA/Updates] On an airgap appliance, show "Airgap XOA - no online upgrade available" instead of an update error (PR [#11089](https://github.com/vatesfr/xen-orchestra/pull/11089))
- [Backups] From XO 5, a running backup or mirror backup job can be cancelled again from the backup overview, and the cleanup of an aborted backup job can be stopped from the tasks view ("Stop cleanup now"). An abort refused by XO now shows an error (PR [#11068](https://github.com/vatesfr/xen-orchestra/pull/11068))
- [REST API] `POST /rest/v0/backup-archives/{id}/actions/restore_vm` restores a VM backup archive on an SR and returns the id of the restored VM (PR [#11067](https://github.com/vatesfr/xen-orchestra/pull/11067))
- [REST API] The XO configuration is now restored with `POST /rest/v0/backup-archives/{id}/actions/restore_xo_config`, which needs the `restore:xo-config` privilege on `backup-archive`. `/rest/v0/xo-config-backup-archives` is removed: its archives are listed by `GET /rest/v0/backup-archives` (PR [#11065](https://github.com/vatesfr/xen-orchestra/pull/11065))
- [Backups] The retention on the source (rolling snapshot, removal of the snapshot data) and on the destination runs in its own subtask of the backup log (`source retention`, `destination retention`), and each retry of XAPI to destroy a snapshot or a replica still in use (`VDI_IN_USE`) is reported as a warning of this subtask: a run waiting on it no longer looks stuck after `clean-vm` (PR [#11029](https://github.com/vatesfr/xen-orchestra/pull/11029))
- [REST API] Expose the size transferred by each VM backup (`transferredSize`), to measure the network usage of backups (PR [#11092](https://github.com/vatesfr/xen-orchestra/pull/11092))
- [XO6/Tasks] Show the object of each task (VM, host, pool, SR or server) next to its name and in its details, and filter the tasks by object or by ID (PR [#11105](https://github.com/vatesfr/xen-orchestra/pull/11105))
- [XO6/RBAC] In the VM and VDI migration drawers, the hosts and SRs a user is not allowed to migrate to stay listed but cannot be selected, with a "Permission required" hint, and "Migrate" is restricted when no destination is allowed (PR [#11096](https://github.com/vatesfr/xen-orchestra/pull/11096))
- [XO6/RBAC] In the "Existing host" drawer of a pool, the hosts a user is not allowed to add to a pool stay listed but cannot be selected, with a "Permission required" hint, and "Existing host" is restricted when no host is allowed (PR [#11098](https://github.com/vatesfr/xen-orchestra/pull/11098))
- [XO6/VM] In the VM creation form, the pools, templates, ISOs and affinity hosts you are not allowed to use are shown as restricted and can no longer be selected (PR [#11100](https://github.com/vatesfr/xen-orchestra/pull/11100))
- [XO6/Tasks] Abort a running backup, replication or mirror backup job, and stop its cleanup, from the side panel of its task (PR [#11094](https://github.com/vatesfr/xen-orchestra/pull/11094))
- [XO6/VMs] Choose the columns shown in the VMs table from the "Properties" button of its actions column, and keep this choice in the browser (PR [#11123](https://github.com/vatesfr/xen-orchestra/pull/11123))
- [RBAC] New `firewall` resource, for the firewall (VDF) of each pool: `read`, `publish`, `membership`, `quarantine:add` and `quarantine:remove`, evaluated against the pool so that a selector selects pools
- [RBAC] In generic tag editors, the firewall's `vdf:` tags take a `firewall` privilege on the object's pool besides the right to change its tags, through the REST and JSON-RPC APIs: `membership` for group tags on VMs, `publish` for tags on networks (`vdf:net=…`, `vdf:unprotected`), `quarantine:add` and `quarantine:remove` for `vdf:quarantine`; `administrate` on the pool still counts
- [RBAC] New template roles: _Firewall administrator_ (every `firewall` action) and _Firewall operator_ (view the firewall, quarantine VMs and release them without general tag editing). Existing copies keep their permissions
- [RBAC] The _Administrator_ template role has every `firewall` action, and _Read only_ has `firewall` `read` (roles copied from them before keep their privileges)
- [XO6/Firewall] Quarantine or release selected VMs from the VM list. XO reports failures per VM and keeps successful changes. The new VDF action requires read access to each VM and its pool’s firewall, plus the corresponding quarantine permission on that pool
- [XO6/Firewall] The firewall's controls follow the user's `firewall` rights on each pool: the Firewall tabs need `read`, publishing and network tags `publish`, group membership `membership`, quarantining a VM `quarantine:add` and lifting its quarantine `quarantine:remove`, in the VM tag editor too; what can't be done says which right it takes

### Bug fixes

> Users must be able to say: "I had this issue, happy to know it's fixed"

- [Remotes] Disabling and re-enabling an NFS remote no longer leaks file descriptors, contribution by [@pcbeingused33](https://github.com/pcbeingused33), fixes issue [#11064](https://github.com/vatesfr/xen-orchestra/issues/11064) (PR [#11076](https://github.com/vatesfr/xen-orchestra/pull/11076))
- [Backups/Replication] Fix the replication failing with `INVALID_VALUE` after raising the number of vCPUs of the source VM above its previous maximum (Issue [#10585](https://github.com/vatesfr/xen-orchestra/issues/10585), PR [#11046](https://github.com/vatesfr/xen-orchestra/pull/11046))
- [Backups] When the destruction of a VM (e.g. an old snapshot or replica) fails because one of its disks is in use (`VDI_IN_USE`), XO disconnects its disks from the control domain before retrying, as it already did for a disk alone (PR [#11029](https://github.com/vatesfr/xen-orchestra/pull/11029))
- [Servers] Pools reached through a slow link (512 kbit/s or less, e.g. satellite) no longer stay stuck synchronizing forever: large updates from the pool are no longer cut after 66 seconds (PR [#11061](https://github.com/vatesfr/xen-orchestra/pull/11061))
- [Backup/Restore] Fix `Cannot read properties of undefined (reading '_dispose')` hiding the actual error when a disk live mount fails on a proxy, and release the resources of a restore run by a proxy (PR [#11087](https://github.com/vatesfr/xen-orchestra/pull/11087))
- [XO6/RBAC] Show "Permission required" on an action the user is not allowed to run, even when the state of the object also prevents it (PR [#11113](https://github.com/vatesfr/xen-orchestra/pull/11113))
- [XO5] Deleting a task from XO5 no longer fails with `cross-site request rejected` [Forum#12618](https://xcp-ng.org/forum/topic/12618/error-cross-site-request-rejected) (PR [#11097](https://github.com/vatesfr/xen-orchestra/pull/11097))
- [XO6/User/Group] The users and groups cards of the side panel no longer show "0" and "No users attached" or "No group attached" while they load (PR [#11125](https://github.com/vatesfr/xen-orchestra/pull/11125))
- [XO6/Tables] Tables and task lists with thousands of rows no longer freeze or crash the browser when all their rows are shown (PR [#11132](https://github.com/vatesfr/xen-orchestra/pull/11132))
- [Backups/Reports] Fix the backup reports not sent by XMPP when the `transport-email` plugin is not enabled, and not sent to Slack and Icinga 2 when XMPP recipients are configured but the `transport-xmpp` plugin is not enabled (PR [#11150](https://github.com/vatesfr/xen-orchestra/pull/11150))
- [SDN Controller] Fix the direct OpenFlow channel failing against a bridge that also allows newer OpenFlow versions (`Unsupported OpenFlow version: 5`): the version is negotiated down to OpenFlow 1.1 as the OpenFlow specification requires
- [SDN Controller] With the XAPI plugin, a traffic rule a host fails to apply or remove reports which host failed and why (e.g. `XENAPI_MISSING_PLUGIN(sdncontroller.py) on host-2`) instead of an empty error (PR [#10693](https://github.com/vatesfr/xen-orchestra/pull/10693))
- [SDN Controller] Fix the first VIF traffic rule of a pool failing with `ECONNREFUSED` on the OpenFlow port (the bridges were given the controller only from the second rule on)
- [Servers] Connecting to a pool no longer downloads all its messages twice: up to 5 MB less per connection, which matters on slow links (PR [#11062](https://github.com/vatesfr/xen-orchestra/pull/11062))
- [Usage report] The users added and removed since the previous report are now listed, instead of always showing "No added users!" and "No removed users!" (PR [#11151](https://github.com/vatesfr/xen-orchestra/pull/11151))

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
- @xen-orchestra/backup-archive patch
- @xen-orchestra/backups minor
- @xen-orchestra/mixins patch
- @xen-orchestra/openflow minor
- @xen-orchestra/proxy minor
- @xen-orchestra/qa-test minor
- @xen-orchestra/rest-api minor
- @xen-orchestra/web minor
- @xen-orchestra/web-core minor
- @xen-orchestra/xapi patch
- complex-matcher minor
- xen-api patch
- xo-server minor
- xo-server-backup-reports patch
- xo-server-sdn-controller patch
- xo-server-usage-report patch
- xo-web minor

<!--packages-end-->
