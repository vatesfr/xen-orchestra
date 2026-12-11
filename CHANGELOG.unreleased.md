> This file contains all changes that have not been released yet.
>
> Keep in mind the changelog is addressed to **users** and should be
> understandable by them.

### Security

- [REST API] The OTP secret and the XenServer API key (`xsCredentials`) of users are no longer returned by the REST API (PR [#10848](https://github.com/vatesfr/xen-orchestra/pull/10848))

### Enhancements

> Users must be able to say: "Nice enhancement, I'm eager to test it"

- [Backups] A backup job running in the xo-server process (`backups.disableWorkers`) can be aborted from its task (tasks view, REST API, or the "run schedule" action): the reads and writes stop, the partial backups are removed and the VMs are reported as interrupted (PR [#10875](https://github.com/vatesfr/xen-orchestra/pull/10875))
- [Forms] Disabled fields can show why they are disabled, with a lock icon under the field (PR [#10958](https://github.com/vatesfr/xen-orchestra/pull/10958))
- [Forms] The backup repository, storage repository, VM creation, VDI, private network and traffic rule forms show why a field is disabled (PR [#10962](https://github.com/vatesfr/xen-orchestra/pull/10962))
- [@vates/task] With the new `skipSubtasksAfterAbort` option of a root task, a subtask created after the abort fails without running, unless it is created with `cleanup: true`, which is meant for the cleanup steps of an aborted task (PR [#10875](https://github.com/vatesfr/xen-orchestra/pull/10875))
- [REST API] Restore the XO configuration from a metadata backup with `POST /rest/v0/xo-config-backup-archives/{id}/actions/restore`, and list the available archives with `GET /rest/v0/xo-config-backup-archives` (PR [#10960](https://github.com/vatesfr/xen-orchestra/pull/10960))
- [Pool] In the pool header, the "New VM" button comes before "Add host", in the same order as in the treeview (PR [#10897](https://github.com/vatesfr/xen-orchestra/pull/10897))
- [Forms & backups] Checkboxes and radio buttons fix style, backup job form fix style (PR [#10940](https://github.com/vatesfr/xen-orchestra/pull/10940))
- [XO5/Backup] The backup job list no longer crashes on metadata jobs created in XO 6 with all or dynamically selected pools, and shows the modes of jobs targeting all or dynamically selected repositories (PR [#10933](https://github.com/vatesfr/xen-orchestra/pull/10933))
- [Tasks] Show the reading speed of running backup and restore tasks, and their average reading speed once they have ended (PR [#10798](https://github.com/vatesfr/xen-orchestra/pull/10798))
- [V2V] Fix the compatibility with ESXi 6: secure boot detection and snapshot creation (PR [#10968](https://github.com/vatesfr/xen-orchestra/pull/10968))
- [REST API] Add `POST /rest/v0/vms/{id}/actions/convert_to_template` to convert a VM into a template (PR [#10661](https://github.com/vatesfr/xen-orchestra/pull/10661))
- [Tasks] The task lists (Tasks tab of pools, hosts and VMs, Tasks page, backup runs) get the query builder, to filter the tasks by name, status, type or user (PR [#10972](https://github.com/vatesfr/xen-orchestra/pull/10972))
- [Backups] Show the space actually used by each backup on its backup repository, compression and encryption included (XO6 VM dashboard, XOA dashboard backup usage, REST API) (PR [#10685](https://github.com/vatesfr/xen-orchestra/pull/10685))
- [Tables] The actions of a table that do not fit on one line move one by one into a "Table actions" menu, and they are all in this menu on mobile (PR [#10992](https://github.com/vatesfr/xen-orchestra/pull/10992))
- [XO6/SR] Add VDIs tab to the dedicated Storage Repository page (PR [#10142](https://github.com/vatesfr/xen-orchestra/pull/10142))
- [REST API] The SSE connection is closed when what the user can see in a subscribed collection changes (privileges, roles, groups or permission) (PR [#10640](https://github.com/vatesfr/xen-orchestra/pull/10640))
- [XO6/Backup jobs] Edit a backup job (PR [#10811](https://github.com/vatesfr/xen-orchestra/pull/10811))
- [REST API] Upgrade a proxy appliance: `POST /rest/v0/proxies/:id/actions/upgrade` (PR [#10872](https://github.com/vatesfr/xen-orchestra/pull/10872))
- [REST API] Change a password with `POST /users/{id}/actions/change_password`: your own password requires the old one, and all the other sessions and API tokens of the user are revoked (PR [#10979](https://github.com/vatesfr/xen-orchestra/pull/10979))
- [REST API] **Breaking:** `PATCH /users/{id}` no longer accepts `password`, use `POST /users/{id}/actions/change_password` instead (PR [#10979](https://github.com/vatesfr/xen-orchestra/pull/10979))
- [REST API] Enable and disable OTP for a user with `POST /rest/v0/users/:id/actions/enable_otp` and `POST /rest/v0/users/:id/actions/disable_otp` (PR [#10848](https://github.com/vatesfr/xen-orchestra/pull/10848))
- [Backups] An aborted backup job running in the xo-server process (`backups.disableWorkers`) can stop right away, without waiting for its cleanup: the old snapshots and backups, the unused data and the unfinished merges are then cleaned by the next run. From the REST API: `POST /rest/v0/tasks/{id}/actions/abort` with `{ "skipCleanup": true }` (PR [#10918](https://github.com/vatesfr/xen-orchestra/pull/10918))
- [XO6] Table columns can be sorted from their header, the current order being shown on the sorted column; the sort is kept in the URL, so it survives a reload and can be shared by link (PR [#10793](https://github.com/vatesfr/xen-orchestra/pull/10793))
- [XOA] Add the XOA update page (PR [#10927](https://github.com/vatesfr/xen-orchestra/pull/10927))
- [XOA] Change the XOA release channel from the XOA update page (PR [#10983](https://github.com/vatesfr/xen-orchestra/pull/10983))
- [XOA] Add a link to the XO 5 health check on the XOA update page (PR [#10937](https://github.com/vatesfr/xen-orchestra/pull/10937))
- [XOA] Show a banner to all users while XOA is being updated, before everyone is disconnected (PR [#10928](https://github.com/vatesfr/xen-orchestra/pull/10928))
- [REST API] Importing a VDI with `POST /rest/v0/srs/:id/vdis` creates a task that tracks the upload progress (PR [#10982](https://github.com/vatesfr/xen-orchestra/pull/10982))
- [REST API] `POST /rest/v0/srs/:id/vdis` supports qcow2 files with the new `format` query parameter (`vhd` by default), `raw` is deprecated (PR [#10982](https://github.com/vatesfr/xen-orchestra/pull/10982))
- [REST API] `GET /rest/v0/backup-archives` and `GET /rest/v0/backup-archives/:id` also return XO config (`xo-config-backup`) and pool metadata (`xo-pool-metadata-backup`) archives; use `?type=` to restrict the listing to some types (PR [#10925](https://github.com/vatesfr/xen-orchestra/pull/10925))
- [Backup/Archives] Lists of VM, XO configuration and pool metadata backup archives (PR [#10808](https://github.com/vatesfr/xen-orchestra/pull/10808))
- [REST API] Add `DELETE /rest/v0/pifs/{id}` to delete a virtual PIF (VLAN, bond or tunnel) and `POST /rest/v0/pifs/{id}/actions/forget` to forget a physical PIF (PR [#10564](https://github.com/vatesfr/xen-orchestra/pull/10564))
- [XO5/Network] PIF deletion now handles VLANs and bonds, and prevents deleting the management interface (PR [#10564](https://github.com/vatesfr/xen-orchestra/pull/10564))
- [Backup/Archives] Add a backup archive detail page (PR [#11016](https://github.com/vatesfr/xen-orchestra/pull/11016))
- [REST API] Expose `POST /rest/v0/backup-archives/:id/actions/health_check` to check that a backup archive restores and boots on a given SR (requires the `health-check` privilege on the archive and `import:vm` on the SR) (PR [#10985](https://github.com/vatesfr/xen-orchestra/pull/10985))
- [REST API] Update the name, address and VM of a proxy: `PATCH /rest/v0/proxies/:id`. Only the name can be changed by non-admin users (PR [#10887](https://github.com/vatesfr/xen-orchestra/pull/10887))
- [XO6/Groups] Add a groups list in the user management page (PR [#10272](https://github.com/vatesfr/xen-orchestra/pull/10272))
- [XO6/Groups] Select a group in the list to see its details and the users it contains in a side panel (PR [#10291](https://github.com/vatesfr/xen-orchestra/pull/10291))
- [XO6/Users] The groups listed in a user's side panel now open that group in XO 6, instead of linking to the XO 5 settings page (PR [#10291](https://github.com/vatesfr/xen-orchestra/pull/10291))
- [XO6/Roles] Add a roles list in the user management page (PR [#10301](https://github.com/vatesfr/xen-orchestra/pull/10301))
- [XO6/Roles] Select a role in the list to see its details, its privileges and the users and groups it is assigned to, in a side panel (PR [#10330](https://github.com/vatesfr/xen-orchestra/pull/10330))
- [XO6/Roles] Delete a role from the roles list or its side panel in the user management page. A role assigned to users or groups cannot be deleted (PR [#10353](https://github.com/vatesfr/xen-orchestra/pull/10353))
- [XO6/Users] Delete a user from the users list or its side panel in the user management page. A user cannot delete itself (PR [#10356](https://github.com/vatesfr/xen-orchestra/pull/10356))
- [XO6/Roles] Create a role and its privileges from the roles list in the user management page (PR [#10605](https://github.com/vatesfr/xen-orchestra/pull/10605))
- [XO6/Users] Open a user's detail page from the users list or its side panel, to see its details
- [XO6/Users] List the groups of a user in its detail page, add the user to groups and detach it from them
- [XO6/Users] List the roles of a user in its detail page, whether assigned directly or inherited from its groups, assign roles to the user and detach its direct roles
- [XO6/Groups] Open a group's detail page from the groups list or its side panel, to see its details
- [XO6/Groups] List the roles of a group in its detail page, assign roles to the group and detach them from it
- [XO6/Groups] List the members of a group in its detail page, add users to the group and remove them from it
- [XO6/Roles] Open a role's detail page from the roles tables or its side panel, to see its details
- [XO6/Roles] List the users a role is assigned to in its detail page, whether directly or through their groups, assign the role to users and detach it from its direct users
- [XO6/Roles] List the groups a role is assigned to in its detail page, assign the role to groups and detach it from them
- [XO6/Roles] List the privileges of a role in its detail page, and see the objects each privilege currently applies to in a side panel
- [XO6/Privileges] Open a privilege's detail page from the privileges table of a role or its side panel, to see its details
- [XO6/Privileges] See the scope of a privilege in its detail page: its scope type, its query and the objects it currently applies to
- [XO6/Users] Show users by their username, or their email address when they have none, and show their first and last names in the users list and side panel
- [XO6/Users] Create a user from the users list in the user management page, and add it to groups and assign it roles right away
- [XO6/Groups] See the roles applied to a group in its side panel (PR [#10659](https://github.com/vatesfr/xen-orchestra/pull/10659))
- [Groups] Add a groups list in the user management page (PR [#10272](https://github.com/vatesfr/xen-orchestra/pull/10272))
- [Groups] Select a group in the list to see its details and the users it contains in a side panel (PR [#10291](https://github.com/vatesfr/xen-orchestra/pull/10291))
- [Users] The groups listed in a user's side panel now open that group in XO 6, instead of linking to the XO 5 settings page (PR [#10291](https://github.com/vatesfr/xen-orchestra/pull/10291))
- [Roles] Add a roles list in the user management page (PR [#10301](https://github.com/vatesfr/xen-orchestra/pull/10301))
- [Roles] Select a role in the list to see its details, its privileges and the users and groups it is assigned to, in a side panel (PR [#10330](https://github.com/vatesfr/xen-orchestra/pull/10330))
- [Roles] Delete a role from the roles list or its side panel in the user management page. A role assigned to users or groups cannot be deleted (PR [#10353](https://github.com/vatesfr/xen-orchestra/pull/10353))
- [Users] Delete a user from the users list or its side panel in the user management page. A user cannot delete itself (PR [#10356](https://github.com/vatesfr/xen-orchestra/pull/10356))
- [Roles] Create a role and its privileges from the roles list in the user management page (PR [#10605](https://github.com/vatesfr/xen-orchestra/pull/10605))
- [Users] Open a user's detail page from the users list or its side panel, to see its details
- [Users] List the groups of a user in its detail page, add the user to groups and detach it from them
- [Users] List the roles of a user in its detail page, whether assigned directly or inherited from its groups, assign roles to the user and detach its direct roles
- [Groups] Open a group's detail page from the groups list or its side panel, to see its details
- [Groups] List the roles of a group in its detail page, assign roles to the group and detach them from it
- [Groups] List the members of a group in its detail page, add users to the group and remove them from it
- [Roles] Open a role's detail page from the roles tables or its side panel, to see its details
- [Roles] List the users a role is assigned to in its detail page, whether directly or through their groups, assign the role to users and detach it from its direct users
- [Roles] List the groups a role is assigned to in its detail page, assign the role to groups and detach it from them
- [Roles] List the privileges of a role in its detail page, and see the objects each privilege currently applies to in a side panel
- [Privileges] Open a privilege's detail page from the privileges table of a role or its side panel, to see its details
- [Privileges] See the scope of a privilege in its detail page: its scope type, its query and the objects it currently applies to
- [Users] Show users by their username, or their email address when they have none, and show their first and last names in the users list and side panel
- [Users] Create a user from the users list in the user management page, and add it to groups and assign it roles right away
- [Users] Create an administrator from the user creation form, by choosing between the "User" and "Admin" permissions (PR [#11057](https://github.com/vatesfr/xen-orchestra/pull/11057))
- [Groups] See the roles applied to a group in its side panel (PR [#10659](https://github.com/vatesfr/xen-orchestra/pull/10659))
- [Groups] Delete a group, or several at once, from the groups list or its side panel in the user management page. Its members are kept, but lose the roles they inherited from it. A synchronized group cannot be deleted (PR [#10765](https://github.com/vatesfr/xen-orchestra/pull/10765))
- [Roles] Create a role from a template: pick a role template from the roles list in the user management page, then adjust its name, description and privileges before creating the role (PR [#10788](https://github.com/vatesfr/xen-orchestra/pull/10788))
- [Treeview] Users who cannot see every pool or host still find their own objects in the tree: hosts and VMs whose pool they cannot see are grouped under "Restricted pool(s)", and VMs whose host they cannot see under "Restricted host(s)". When they see no pool or no host at all, these objects are listed directly, without a group (PR [#10989](https://github.com/vatesfr/xen-orchestra/pull/10989))
- [Groups] Create a group from the groups list in the user management page, and assign it roles and add users to it right away (PR [#10796](https://github.com/vatesfr/xen-orchestra/pull/10796))

### Bug fixes

> Users must be able to say: "I had this issue, happy to know it's fixed"

- [XO6] Improve VM list responsiveness with many VMs (Issue [#10993](https://github.com/vatesfr/xen-orchestra/issues/10993))
- [Backup reports] Aborted or interrupted VMs are no longer counted as failed (PR [#10875](https://github.com/vatesfr/xen-orchestra/pull/10875))
- [Backup/Merge worker] Fix the merge worker exiting with `ENOENT` when a queued task has already been removed (Issue [#10763](https://github.com/vatesfr/xen-orchestra/issues/10763))
- [Backup] Correctly cleanup the snapshot of a VM without any backed up disk: only a CDROM or only `[NOBAK]` disks (PR [#10789](https://github.com/vatesfr/xen-orchestra/pull/10789))
- [Backup/Restore] Restoring an XO configuration from a metadata backup now reports an error when the configuration cannot be imported, instead of ending as a success (PR [#10960](https://github.com/vatesfr/xen-orchestra/pull/10960))
- [SDN Controller] Network traffic rules are now enforced on VMs started after the rule was created, when a pool's first traffic rule is a network rule: only VIF rules used to set up the SDN controller's event handling, so such network rules were recorded but never (re)applied (PR [#10917](https://github.com/vatesfr/xen-orchestra/pull/10917))
- [Layout] The page no longer slides sideways to show the closed side panel or "My tasks" when the keyboard focus moves past the last element of the page, and their content can no longer be reached while they are closed (PR [#10973](https://github.com/vatesfr/xen-orchestra/pull/10973))
- [VIF] Display the locking mode as a translated label in the VIF table, side panel and page, and name VIFs "VIF #0" instead of "VIF0" (PR [#10686](https://github.com/vatesfr/xen-orchestra/pull/10686))
- [Query builder] Clicking the "…" button of a filter or a group shows its menu (Duplicate, Turn into group, Delete), which was hidden behind the query builder window (PR [#10975](https://github.com/vatesfr/xen-orchestra/pull/10975))
- [xo-server] Fix every pool showing as disconnected after running `xo-server-db` or `xo-server-recover-account`, even though XO was still connected to them (PR [#10834](https://github.com/vatesfr/xen-orchestra/pull/10834))
- [xo-server] Fix a server that could no longer be enabled (`incorrect state`) until xo-server was restarted (PR [#10834](https://github.com/vatesfr/xen-orchestra/pull/10834))
- [xo-server] Fix XO taking up to a minute to reconnect to a pool after its toolstack restarts, with actions failing with `AssertionError` (PR [#10834](https://github.com/vatesfr/xen-orchestra/pull/10834))
- [Backups] After a merge in the middle of a delta chain, its disks are no longer reported as full (PR [#10685](https://github.com/vatesfr/xen-orchestra/pull/10685))
- [V2V] After docking, a UEFI Linux VM using shim (e.g. Debian) recreates the boot entry of its own boot loader at its first boot, instead of booting a copy in `\EFI\BOOT` that its updates do not refresh (PR [#11001](https://github.com/vatesfr/xen-orchestra/pull/11001))
- [Hub/Kubernetes] Prevent newly created cluster VMs from keeping an extra cloud-init disk used to install the Xen guest agent (PR [#10371](https://github.com/vatesfr/xen-orchestra/pull/10371))
- [Immutable backups] Expired pool metadata and XO config backups can be deleted again: their directory stayed immutable, so their deletion failed with `EPERM: operation not permitted, rmdir` (PR [#11006](https://github.com/vatesfr/xen-orchestra/pull/11006))
- [REST API] `PATCH /rest/v0/users/:id` now accepts the `defaultHomeFilters`, `filters`, `sshKeys` and `xsCredentials` preferences. `preferences` now replaces all the existing preferences (except `otp`) and `otp` or unknown keys are rejected (PR [#10848](https://github.com/vatesfr/xen-orchestra/pull/10848))
- [MCP] Expose `PATCH /vms/{id}`, `POST /pools/{id}/actions/add_host` and `POST`/`PATCH /backup-repositories` as action tools, they were missing their MCP exposure policy (PR [#10954](https://github.com/vatesfr/xen-orchestra/pull/10954))
- [VM/New] Creating a VM with a VTPM from a template that already has one no longer fails with `VTPM_MAX_AMOUNT_REACHED`: the VTPM copied from the template is replaced by a new one (PR [#10981](https://github.com/vatesfr/xen-orchestra/pull/10981))
- [Pool/Dashboard] Fix the top 5 VMs by RAM and CPU usage sometimes showing the VMs of another pool, when that pool's dashboard had been opened shortly before (PR [#11012](https://github.com/vatesfr/xen-orchestra/pull/11012))
- [VMs] The disk space column of the VM lists shows its unit (MiB, GiB…) again (PR [#11018](https://github.com/vatesfr/xen-orchestra/pull/11018))
- [Treeview] The actions menu of a VM, host or pool no longer shows the actions of another object, such as "Start" on a running VM (PR [#11028](https://github.com/vatesfr/xen-orchestra/pull/11028))
- [Backups] Fix `Body Timeout Error` on incremental backups and replications of VMs with several large disks: the number of disks transferred in parallel per VM now also limits the number of exports opened on the host, and it can be set in the advanced settings of the job (PR [#10687](https://github.com/vatesfr/xen-orchestra/pull/10687))
- [XO6/VDI] The "Migrate on SR" drawer opens again: it used to fail with an error and show nothing (PR [#11022](https://github.com/vatesfr/xen-orchestra/pull/11022))
- [REST API] `POST /rest/v0/srs/:id/actions/import_vdi_from_url` now tracks the upload progress (PR [#10982](https://github.com/vatesfr/xen-orchestra/pull/10982))
- [XO5/Licenses] Binding XCP-ng licenses from the pool's Advanced tab no longer fails with `hvSupportedVersions is undefined` on an airgap XOA (PR [#10915](https://github.com/vatesfr/xen-orchestra/pull/10915))
- [Stats] Fix slow stats when getting the stats of many VMs in a row, such as for the pool dashboard's top 5 VMs (PR [#11017](https://github.com/vatesfr/xen-orchestra/pull/11017))
- [XO6/Users] Fix the side panel of a user always showing "No role applied": it now lists the roles of the user, grouped by the group they are inherited from, then its direct roles
- [Users] Fix the side panel of a user always showing "No role applied": it now lists the roles of the user, grouped by the group they are inherited from, then its direct roles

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

- @vates/task minor
- @vates/types minor
- @xen-orchestra/acl minor
- @xen-orchestra/autopilot-docking patch
- @xen-orchestra/backup-archive major
- @xen-orchestra/backups minor
- @xen-orchestra/disk-cli minor
- @xen-orchestra/disk-transform minor
- @xen-orchestra/fs minor
- @xen-orchestra/immutable-backups patch
- @xen-orchestra/mixins minor
- @xen-orchestra/qa-test minor
- @xen-orchestra/rest-api minor
- @xen-orchestra/vmware-explorer patch
- @xen-orchestra/web minor
- @xen-orchestra/web-core minor
- @xen-orchestra/xapi minor
- vhd-lib major
- xen-api minor
- xo-server minor
- xo-server-backup-reports minor
- xo-server-sdn-controller patch
- xo-web minor

<!--packages-end-->
