> This file contains all changes that have not been released yet.
>
> Keep in mind the changelog is addressed to **users** and should be
> understandable by them.

### Security

### Enhancements

> Users must be able to say: "Nice enhancement, I'm eager to test it"

- [XO6/VMs] Bulk power state actions show the skipped VMs and why, and no longer ask to type the number of VMs (PR [#11048](https://github.com/vatesfr/xen-orchestra/pull/11048))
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

### Bug fixes

> Users must be able to say: "I had this issue, happy to know it's fixed"

- [REST API] `PATCH /rest/v0/acl-privileges/{id}` accepts `"selector": null` to remove the selector of a privilege, it used to be rejected as an invalid parameter (PR [#11042](https://github.com/vatesfr/xen-orchestra/pull/11042))
- [Rolling Pool Update] Resuming an update while the VM migrations of the interrupted evacuation are still running no longer fails with `CANNOT_EVACUATE_HOST`: XO waits for them to finish before evacuating the host again (PR [#11030](https://github.com/vatesfr/xen-orchestra/pull/11030))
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

- @xen-orchestra/web minor
- @xen-orchestra/web-core minor
- xo-server patch

<!--packages-end-->
