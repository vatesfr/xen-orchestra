> This file contains all changes that have not been released yet.
>
> Keep in mind the changelog is addressed to **users** and should be
> understandable by them.

### Security

- [REST API] Requests that change something, and WebSocket connections, are now refused when they come from another origin, including another subdomain of the same site, whatever the authentication (e.g. HTTP basic credentials remembered by the browser) (PR [#11114](https://github.com/vatesfr/xen-orchestra/pull/11114))

### Enhancements

> Users must be able to say: "Nice enhancement, I'm eager to test it"

- [Administration/Backup repository] Add a Reclaim space action to backup repositories (PR [#10939](https://github.com/vatesfr/xen-orchestra/pull/10939))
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
- [XO6/Treeview] Group the halted and suspended VMs of each pool that are on no host under "Inactive VMs", collapsed by default (PR [#11158](https://github.com/vatesfr/xen-orchestra/pull/11158))
- [XO6/Tasks] Abort a running backup, replication or mirror backup job, and stop its cleanup, from the side panel of its task (PR [#11094](https://github.com/vatesfr/xen-orchestra/pull/11094))
- [XO6/PIF] Move the management of a host to a PIF without IP, which takes over the current management IP, from the PIF quick actions (PR [#11025](https://github.com/vatesfr/xen-orchestra/pull/11025))
- [XO6/VMs] Choose the columns shown in the VMs table from the "Properties" button of its actions column, and keep this choice in the browser (PR [#11123](https://github.com/vatesfr/xen-orchestra/pull/11123))
- [REST API] New WebSocket endpoints `GET /rest/v0/vms/{id}/console` and `GET /rest/v0/hosts/{id}/console` to open the console of a VM or of a host, with the new RBAC actions `vm: console` and `host: console` (PR [#11114](https://github.com/vatesfr/xen-orchestra/pull/11114))
- [XO6/Pool] Network creation forms: new titles, VLAN and MTU validation, and a "Create anyway" button when a warning is displayed (PR [#10374](https://github.com/vatesfr/xen-orchestra/pull/10374))
- [REST API] Restore the metadata of a pool from a backup archive with `POST /rest/v0/backup-archives/{id}/actions/restore_pool_metadata`, on the pool given as `poolId`, which needs the `restore:pool-metadata` privilege on `backup-archive` and the `restore-metadata` privilege on the target pool (PR [#11066](https://github.com/vatesfr/xen-orchestra/pull/11066))
- [Host/Network] Add the ability to forget a PIF (PR [#10675](https://github.com/vatesfr/xen-orchestra/pull/10675))

### Bug fixes

> Users must be able to say: "I had this issue, happy to know it's fixed"

- [Backup] Fix restore, live mount and mirror failing with `ENOENT: no such file or directory` on a block file when a merge of the backup chain runs at the same time
- [Remotes] Disabling and re-enabling an NFS remote no longer leaks file descriptors, contribution by [@pcbeingused33](https://github.com/pcbeingused33), fixes issue [#11064](https://github.com/vatesfr/xen-orchestra/issues/11064) (PR [#11076](https://github.com/vatesfr/xen-orchestra/pull/11076))
- [Backups/Replication] Fix the replication failing with `INVALID_VALUE` after raising the number of vCPUs of the source VM above its previous maximum (Issue [#10585](https://github.com/vatesfr/xen-orchestra/issues/10585), PR [#11046](https://github.com/vatesfr/xen-orchestra/pull/11046))
- [Backups] When the destruction of a VM (e.g. an old snapshot or replica) fails because one of its disks is in use (`VDI_IN_USE`), XO disconnects its disks from the control domain before retrying, as it already did for a disk alone (PR [#11029](https://github.com/vatesfr/xen-orchestra/pull/11029))
- [Servers] Pools reached through a slow link (512 kbit/s or less, e.g. satellite) no longer stay stuck synchronizing forever: large updates from the pool are no longer cut after 66 seconds (PR [#11061](https://github.com/vatesfr/xen-orchestra/pull/11061))
- [Backup/Restore] Fix `Cannot read properties of undefined (reading '_dispose')` hiding the actual error when a disk live mount fails on a proxy, and release the resources of a restore run by a proxy (PR [#11087](https://github.com/vatesfr/xen-orchestra/pull/11087))
- [XO6/RBAC] Show "Permission required" on an action the user is not allowed to run, even when the state of the object also prevents it (PR [#11113](https://github.com/vatesfr/xen-orchestra/pull/11113))
- [XO5] Deleting a task from XO5 no longer fails with `cross-site request rejected` [Forum#12618](https://xcp-ng.org/forum/topic/12618/error-cross-site-request-rejected) (PR [#11097](https://github.com/vatesfr/xen-orchestra/pull/11097))
- [XO6/User/Group] The users and groups cards of the side panel no longer show "0" and "No users attached" or "No group attached" while they load (PR [#11125](https://github.com/vatesfr/xen-orchestra/pull/11125))
- [Backups] A backup whose metadata could not be read during the cleanup (e.g. temporary storage error) is no longer deleted along with its disks: the cleanup of the VM is postponed to the next run (PR [#11137](https://github.com/vatesfr/xen-orchestra/pull/11137))
- [XO6/Tables] Tables and task lists with thousands of rows no longer freeze or crash the browser when all their rows are shown (PR [#11132](https://github.com/vatesfr/xen-orchestra/pull/11132))
- [Backups/Reports] Fix the backup reports not sent by XMPP when the `transport-email` plugin is not enabled, and not sent to Slack and Icinga 2 when XMPP recipients are configured but the `transport-xmpp` plugin is not enabled (PR [#11150](https://github.com/vatesfr/xen-orchestra/pull/11150))
- [Servers] Connecting to a pool no longer downloads all its messages twice: up to 5 MB less per connection, which matters on slow links (PR [#11062](https://github.com/vatesfr/xen-orchestra/pull/11062))
- [XO6/Treeview] The outline of the item focused with the keyboard is no longer cut off at the bottom (PR [#11159](https://github.com/vatesfr/xen-orchestra/pull/11159))
- [Usage report] The users added and removed since the previous report are now listed, instead of always showing "No added users!" and "No removed users!" (PR [#11151](https://github.com/vatesfr/xen-orchestra/pull/11151))
- [Plugins/Load balancer] In density mode, a host running a VM with one of the "Ignored VM tags" is no longer evacuated and shut down, and a host which cannot be emptied no longer prevents the next ones from being emptied (PR [#11148](https://github.com/vatesfr/xen-orchestra/pull/11148))
- [Console] A user with RBAC privileges can open the consoles of the VMs and hosts, with the `console` action of the `vm` and `host` resources. Without it, the console tab is shown as restricted (PR [#11115](https://github.com/vatesfr/xen-orchestra/pull/11115))
- [Query builder] Remove "is empty" and "is not empty" operators from numeric filters, as they considered 0 as empty (PR [#10692](https://github.com/vatesfr/xen-orchestra/pull/10692))
- [Schedules] Cron patterns with a range ending on Sunday (`6-7`, `fri-sun`, `0-7`) or going past the end of a field (`22-2`), which can be set from the REST API and `xo-cli`, now run at the expected times, and a step of 0 (`*/0`) is rejected instead of looping forever. Some saved schedules will run more often: `0-7` now runs every day instead of only on Sunday, and a range of days ending on Sunday combined with a day of the month (`0 2 1 * 1-7`) now also runs on those days (PR [#11147](https://github.com/vatesfr/xen-orchestra/pull/11147))
- [Proxy] Reduce the memory used by the main process of the proxy: it no longer tracks every asynchronous operation, which was only needed by the previous implementation of the backup tasks (PR [#11168](https://github.com/vatesfr/xen-orchestra/pull/11168))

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
- @xen-orchestra/cron patch
- @xen-orchestra/mixins patch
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
- xo-server-load-balancer patch
- xo-server-usage-report patch
- xo-web minor

<!--packages-end-->
