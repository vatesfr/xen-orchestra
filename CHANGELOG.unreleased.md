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
- [XOA] Register the appliance from the XOA page (PR [#10932](https://github.com/vatesfr/xen-orchestra/pull/10932))
- [Backups] A backup job running in a backup worker, the default, can now be aborted from its task, and its cleanup skipped with `skipCleanup`, as in the xo-server process. Once its cleanup is skipped, a worker that sends nothing for `backups.workerKillDelay` (5 minutes by default) is killed (PR [#10980](https://github.com/vatesfr/xen-orchestra/pull/10980))
- [Backups] A merge shows its progress in the backup log (PR [#10980](https://github.com/vatesfr/xen-orchestra/pull/10980))
- [Backups] A backup job running on an XO Proxy can now be aborted from its task, and its cleanup skipped with `skipCleanup`, with or without backup workers on the proxy, once the proxy is updated. Aborting it on a proxy too old fails with an error asking to upgrade it (PR [#11026](https://github.com/vatesfr/xen-orchestra/pull/11026))
- [VDI] Import a RAW or VHD disk file from your computer as a new disk of a VM (PR [#11052](https://github.com/vatesfr/xen-orchestra/pull/11052))
- [SR] Create or import a VDI from the VDIs tab of a storage repository (PR [#11052](https://github.com/vatesfr/xen-orchestra/pull/11052))
- [i18n] Update Czech, Dutch and Swedish translations (PRs [#10994](https://github.com/vatesfr/xen-orchestra/pull/10994) and [#11074](https://github.com/vatesfr/xen-orchestra/pull/11074))
- [XO6/Host/VM/Pool] Add a Stats tab showing the CPU, RAM, network and load (or disk for VMs) charts over the last 10 minutes, 2 hours, week or year, averaged or summed by default or with one line per CPU, interface, disk or host (PR [#10956](https://github.com/vatesfr/xen-orchestra/pull/10956))
- [REST API] Change the description of one of your own authentication tokens with `PATCH /rest/v0/users/{id}/authentication_tokens/{authenticationTokenId}` (PR [#11034](https://github.com/vatesfr/xen-orchestra/pull/11034))
- [XO6/VM] Edit the name, description and tags of a VM (PR [#11014](https://github.com/vatesfr/xen-orchestra/pull/11014))
- [REST API] Expose `POST /rest/v0/backup-archives/actions/delete` to delete VM, XO config and pool metadata backup archives (PR [#10970](https://github.com/vatesfr/xen-orchestra/pull/10970))
- [Administration/Proxies] Manage the proxies in Administration > Backup & Replication > Proxies: see their status, their available updates and the backup jobs and repositories using them, edit, upgrade, force upgrade or delete them (PR [#11008](https://github.com/vatesfr/xen-orchestra/pull/11008))
- [REST API] Add `POST /rest/v0/vms/{id}/actions/eject_cd` to eject the CD from a VM, or the CDs chosen with the optional `vbdIds` (PR [#10660](https://github.com/vatesfr/xen-orchestra/pull/10660))
- [XO6/Backup archives] Add delete and health check actions (PR [#11027](https://github.com/vatesfr/xen-orchestra/pull/11027))
- [XOA] Configure, edit and remove the proxy of the appliance from the XOA page (PR [#10931](https://github.com/vatesfr/xen-orchestra/pull/10931))
- [REST API] `GET /rest/v0/gui-routes` returns `xo6AllowNonAdminUsers`, read from the new `allowNonAdminUsers` option in the `[xo6]` section of the xo-server configuration (PR [#11082](https://github.com/vatesfr/xen-orchestra/pull/11082))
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
- [Dashboards] Users who are not administrators can open XO 6: their pool, host and VM dashboards show the quick info and the usage charts, the site opens on the VMs list, and the VM "Created by" shows "Unknown" when they cannot read its creator (PR [#11015](https://github.com/vatesfr/xen-orchestra/pull/11015))
- [VM] Users who are not allowed to run an action on a VM (start, stop, reboot, snapshot, migrate, delete, edit tags…) see it as restricted, with a "Permission required" hint, instead of an action the server would refuse (PR [#11036](https://github.com/vatesfr/xen-orchestra/pull/11036))
- [Host] Users who are not allowed to run an action on a host (start, shut down, reboot, restart toolstack, enable, disable, detach, forget, scan PIFs) see it as restricted, with a "Permission required" hint (PR [#11036](https://github.com/vatesfr/xen-orchestra/pull/11036))
- [Pool] Users who are not allowed to run an action on a pool, a server, a network or a PIF (new VM, add host, connect, disconnect or forget a pool, create or delete a network, set the management PIF) see it as restricted, with a "Permission required" hint (PR [#11036](https://github.com/vatesfr/xen-orchestra/pull/11036))
- [Storage] Users who are not allowed to run an action on an SR, a VDI, a VBD, a VIF, a VM snapshot or a traffic rule (create, attach, connect, disconnect, migrate, export, revert, delete) see it as restricted, with a "Permission required" hint (PR [#11036](https://github.com/vatesfr/xen-orchestra/pull/11036))
- [Navigation] Users who are not administrators no longer see the "Administration" menu, and are sent back to the VMs list when they open an administration page (PR [#11036](https://github.com/vatesfr/xen-orchestra/pull/11036))
- [VDI] In the "Create or import new VDI" drawer, users only get the sources and the SRs they are allowed to use: a source they cannot use is disabled with a "Permission required" reason (PR [#11036](https://github.com/vatesfr/xen-orchestra/pull/11036))
- [VM] In the VM edit drawer, the fields a user is not allowed to change (name, description, tags) are disabled with a "Permission required" reason, and "Edit" is restricted when none of them can be changed (PR [#11036](https://github.com/vatesfr/xen-orchestra/pull/11036))
- [Pool/Updates] Users who are not allowed to run a rolling update on a pool still see its missing patches, with "Start rolling update" restricted and a "Permission required" hint, instead of an error (PR [#11036](https://github.com/vatesfr/xen-orchestra/pull/11036))
- [VM/Backups] Users who are not administrators see the actions on the backup jobs of a VM (edit, enable, disable, run, duplicate, delete) as restricted, with a "Permission required" hint, instead of actions the server would refuse (PR [#11036](https://github.com/vatesfr/xen-orchestra/pull/11036))
- [VM/Backups] Users who are not administrators no longer get links to the administration pages (backup job, backup run, backup repository) in the Backups and Snapshots tabs of a VM (PR [#11036](https://github.com/vatesfr/xen-orchestra/pull/11036))

### Bug fixes

> Users must be able to say: "I had this issue, happy to know it's fixed"

- [REST API] `PATCH /rest/v0/acl-privileges/{id}` accepts `"selector": null` to remove the selector of a privilege, it used to be rejected as an invalid parameter (PR [#11042](https://github.com/vatesfr/xen-orchestra/pull/11042))
- [Rolling Pool Update] Resuming an update while the VM migrations of the interrupted evacuation are still running no longer fails with `CANNOT_EVACUATE_HOST`: XO waits for them to finish before evacuating the host again (PR [#11030](https://github.com/vatesfr/xen-orchestra/pull/11030))
- [Backups] Fix delta backups using CBT failing with `The value of "offset" is out of range` when the virtual size of a disk is not a multiple of 2 MiB (PR [#11011](https://github.com/vatesfr/xen-orchestra/pull/11011))
- [Backup/Live restore] Fix the kernel of the XO appliance hanging after a live restore with a cache (PR [#11002](https://github.com/vatesfr/xen-orchestra/pull/11002))
- [V2V] Importing a VMware VM with an odd number of vCPUs on a template with 2 cores per socket (e.g. Windows) no longer fails to start or dock the VM with `VCPU_MAX_NOT_CORES_PER_SOCKET_MULTIPLE` (PR [#11055](https://github.com/vatesfr/xen-orchestra/pull/11055))
- [Disks/Import] Importing content into an existing disk no longer fails, contribution by [@Le0wang06](https://github.com/Le0wang06), fixes issue [#10784](https://github.com/vatesfr/xen-orchestra/issues/10784) (PR [#10912](https://github.com/vatesfr/xen-orchestra/pull/10912))
- [Backups] A backup worker of xo-server (not of an XO Proxy) that ends without its result, e.g. killed by the out-of-memory killer, no longer leaves its backup log pending until XO restarts, and the log says how the worker ended (PR [#10980](https://github.com/vatesfr/xen-orchestra/pull/10980))
- [Backup/Merge worker] Fix the merge worker exiting with `ENAMETOOLONG` after removing a task that failed too many times (PR [#10996](https://github.com/vatesfr/xen-orchestra/pull/10996))
- [Backups] A backup job running on an XO Proxy no longer leaves its backup log pending when the backup worker of the proxy ends without its result, nor does a VM backup job when the connection to the proxy is lost (PR [#11026](https://github.com/vatesfr/xen-orchestra/pull/11026))
- [XO5/Users] Label the user field "Email" instead of "Username", as it is stored and shown as the email in XO 6 (PR [#11053](https://github.com/vatesfr/xen-orchestra/pull/11053))
- [Backup] Editing a backup job right after creating it no longer shows empty retentions until the page is reloaded (PR [#10943](https://github.com/vatesfr/xen-orchestra/pull/10943))
- [VDI export] Exporting the disk of a VM running on a non-master host on a shared SR no longer fails with `SR_BACKEND_FAILURE_46` (PR [#10952](https://github.com/vatesfr/xen-orchestra/pull/10952))
- [REST API] The ACL documentation now lists the `mount` and `export` actions of the `backup-archive` resource (PR [#10970](https://github.com/vatesfr/xen-orchestra/pull/10970))
- [V2V] Disks of a VMware VM sharing the same path on different datastores are no longer mapped to the same disk when an import transfers its delta or is resumed (PR [#11054](https://github.com/vatesfr/xen-orchestra/pull/11054))
- [V2V] Importing a VMware VM whose `.vmx` writes device keys in lowercase (e.g. Veeam replicas) no longer fails with `404 Not Found …/undefined` (PR [#11069](https://github.com/vatesfr/xen-orchestra/pull/11069))
- [XO5] Links to the former xen-orchestra.com website (support, account, licenses, pricing, sign up) now point to account.vates.tech, vates.tech or xen-orchestra.org (PR [#11039](https://github.com/vatesfr/xen-orchestra/pull/11039))
- [XO6/Users] Fix the side panel of a user always showing "No role applied": it now lists the roles of the user, grouped by the group they are inherited from, then its direct roles
- [Users] Fix the side panel of a user always showing "No role applied": it now lists the roles of the user, grouped by the group they are inherited from, then its direct roles
- [VDI] The actions of a disk or a network interface (delete, connect, disconnect) are no longer disabled with "Unknown job error" when its VM is not visible to the user (PR [#11036](https://github.com/vatesfr/xen-orchestra/pull/11036))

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
- @xen-orchestra/backup-archive minor
- @xen-orchestra/backups minor
- @xen-orchestra/mixins patch
- @xen-orchestra/proxy minor
- @xen-orchestra/qa-test minor
- @xen-orchestra/rest-api minor
- @xen-orchestra/vmware-explorer minor
- @xen-orchestra/web minor
- @xen-orchestra/web-core minor
- @xen-orchestra/xapi minor
- xo-server minor
- xo-web patch

<!--packages-end-->
