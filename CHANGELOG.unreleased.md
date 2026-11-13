> This file contains all changes that have not been released yet.
>
> Keep in mind the changelog is addressed to **users** and should be
> understandable by them.

### Security

### Enhancements

> Users must be able to say: "Nice enhancement, I'm eager to test it"

- [Backups] A backup job running in the xo-server process (`backups.disableWorkers`) can be aborted from its task (tasks view, REST API, or the "run schedule" action): the reads and writes stop, the partial backups are removed and the VMs are reported as interrupted (PR [#10875](https://github.com/vatesfr/xen-orchestra/pull/10875))
- [Forms] Disabled fields can show why they are disabled, with a lock icon under the field (PR [#10958](https://github.com/vatesfr/xen-orchestra/pull/10958))
- [Forms] The backup repository, storage repository, VM creation, VDI, private network and traffic rule forms show why a field is disabled (PR [#10962](https://github.com/vatesfr/xen-orchestra/pull/10962))
- [@vates/task] With the new `skipSubtasksAfterAbort` option of a root task, a subtask created after the abort fails without running, unless it is created with `cleanup: true`, which is meant for the cleanup steps of an aborted task (PR [#10875](https://github.com/vatesfr/xen-orchestra/pull/10875))
- [Pool] In the pool header, the "New VM" button comes before "Add host", in the same order as in the treeview (PR [#10897](https://github.com/vatesfr/xen-orchestra/pull/10897))
- [Forms & backups] Checkboxes and radio buttons fix style, backup job form fix style (PR [#10940](https://github.com/vatesfr/xen-orchestra/pull/10940))
- [XO5/Backup] The backup job list no longer crashes on metadata jobs created in XO 6 with all or dynamically selected pools, and shows the modes of jobs targeting all or dynamically selected repositories (PR [#10933](https://github.com/vatesfr/xen-orchestra/pull/10933))
- [Tasks] Show the reading speed of running backup and restore tasks, and their average reading speed once they have ended (PR [#10798](https://github.com/vatesfr/xen-orchestra/pull/10798))
- [V2V] Fix the compatibility with ESXi 6: secure boot detection and snapshot creation (PR [#10968](https://github.com/vatesfr/xen-orchestra/pull/10968))
- [REST API] Add `POST /rest/v0/vms/{id}/actions/convert_to_template` to convert a VM into a template (PR [#10661](https://github.com/vatesfr/xen-orchestra/pull/10661))
- [Tasks] The task lists (Tasks tab of pools, hosts and VMs, Tasks page, backup runs) get the query builder, to filter the tasks by name, status, type or user (PR [#10972](https://github.com/vatesfr/xen-orchestra/pull/10972))
- [Backups] Show the space actually used by each backup on its backup repository, compression and encryption included (XO6 VM dashboard, XOA dashboard backup usage, REST API) (PR [#10685](https://github.com/vatesfr/xen-orchestra/pull/10685))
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
- [Groups] See the roles applied to a group in its side panel (PR [#10659](https://github.com/vatesfr/xen-orchestra/pull/10659))
- [Groups] Delete a group, or several at once, from the groups list or its side panel in the user management page. Its members are kept, but lose the roles they inherited from it. A synchronized group cannot be deleted (PR [#10765](https://github.com/vatesfr/xen-orchestra/pull/10765))
- [Roles] Create a role from a template: pick a role template from the roles list in the user management page, then adjust its name, description and privileges before creating the role (PR [#10788](https://github.com/vatesfr/xen-orchestra/pull/10788))
- [Treeview] Users who cannot see every pool or host still find their own objects in the tree: hosts and VMs whose pool they cannot see are grouped under "Restricted pool(s)", and VMs whose host they cannot see under "Restricted host(s)". When they see no pool or no host at all, these objects are listed directly, without a group (PR [#10989](https://github.com/vatesfr/xen-orchestra/pull/10989))
- [Groups] Create a group from the groups list in the user management page, and assign it roles and add users to it right away (PR [#10796](https://github.com/vatesfr/xen-orchestra/pull/10796))

### Bug fixes

> Users must be able to say: "I had this issue, happy to know it's fixed"

- [Backup reports] Aborted or interrupted VMs are no longer counted as failed (PR [#10875](https://github.com/vatesfr/xen-orchestra/pull/10875))
- [Backup] Correctly cleanup the snapshot of a VM without any backed up disk: only a CDROM or only `[NOBAK]` disks (PR [#10789](https://github.com/vatesfr/xen-orchestra/pull/10789))
- [SDN Controller] Network traffic rules are now enforced on VMs started after the rule was created, when a pool's first traffic rule is a network rule: only VIF rules used to set up the SDN controller's event handling, so such network rules were recorded but never (re)applied (PR [#10917](https://github.com/vatesfr/xen-orchestra/pull/10917))
- [Layout] The page no longer slides sideways to show the closed side panel or "My tasks" when the keyboard focus moves past the last element of the page, and their content can no longer be reached while they are closed (PR [#10973](https://github.com/vatesfr/xen-orchestra/pull/10973))
- [VIF] Display the locking mode as a translated label in the VIF table, side panel and page, and name VIFs "VIF #0" instead of "VIF0" (PR [#10686](https://github.com/vatesfr/xen-orchestra/pull/10686))
- [Query builder] Clicking the "…" button of a filter or a group shows its menu (Duplicate, Turn into group, Delete), which was hidden behind the query builder window (PR [#10975](https://github.com/vatesfr/xen-orchestra/pull/10975))
- [xo-server] Fix every pool showing as disconnected after running `xo-server-db` or `xo-server-recover-account`, even though XO was still connected to them (PR [#10834](https://github.com/vatesfr/xen-orchestra/pull/10834))
- [xo-server] Fix a server that could no longer be enabled (`incorrect state`) until xo-server was restarted (PR [#10834](https://github.com/vatesfr/xen-orchestra/pull/10834))
- [xo-server] Fix XO taking up to a minute to reconnect to a pool after its toolstack restarts, with actions failing with `AssertionError` (PR [#10834](https://github.com/vatesfr/xen-orchestra/pull/10834))
- [Backups] After a merge in the middle of a delta chain, its disks are no longer reported as full (PR [#10685](https://github.com/vatesfr/xen-orchestra/pull/10685))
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
- @xen-orchestra/backup-archive major
- @xen-orchestra/backups minor
- @xen-orchestra/disk-cli minor
- @xen-orchestra/disk-transform minor
- @xen-orchestra/fs minor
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
