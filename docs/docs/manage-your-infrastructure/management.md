---
sidebar_position: 1
---

# Management in XO 6

This page walks through day-to-day management in XO 6: pools, hosts and VMs. For the general layout and navigation, start with [How XO is organized](../core-concepts/coreconcepts/coreconcepts.md).

## Pools

A pool page opens on its dashboard: host and VM status, alarms, the list of missing patches with their versions, storage and RAM usage per host, and CPU provisioning at a glance.

<UiShot light="/img/xo6/pool-dashboard-light.png" dark="/img/xo6/pool-dashboard-dark.png" alt="A pool dashboard, with missing patches and resource usage" url="https://your-xo/v6/#/pool/…/dashboard" />

The other tabs cover the pool's building blocks:

- **Stats**: CPU, RAM, network and load charts over the last 10 minutes, 2 hours, week or year.
- **System**: identity and properties of the pool.
- **Network**: pool-wide networks, private networks and host internal networks, each with a query builder and a details side panel. You can create networks (including bonded, private and host internal networks) and delete them; editing an existing network is done in XO 5.
- **Traffic rules**: all the traffic rules for a pool.
- **Storage**: the pool's storage repositories, with connect, disconnect and delete actions. You can create LVM, EXT, SMB, local ISO and SMB ISO storage repositories; the other types are created in XO 5. Each storage repository has its own page, whose **VDIs** tab lists its disks and lets you create or import one.
- **Tasks**: what happened on this pool.
- **Updates**: the missing patches of the pool and its [rolling pool update](#rolling-pool-update).
- **Hosts** and **VMs**: filtered lists scoped to this pool.

From a pool you can also connect a new pool to Xen Orchestra (**Connect pool**, from the top level) and create a VM (**New VM**).

### Rolling pool update

A rolling pool update (RPU) installs the missing patches on every host of the pool, one host at a time: XO migrates the VMs away from the host, updates and reboots it, then brings the VMs back, without service interruption. Its prerequisites (shared storage), its settings in the `xo-server` configuration, its scheduling and its trace files are described in [Rolling Pool Updates](manage_infrastructure.md#rolling-pool-updates-rpu).

Open the pool in XO 6, then its **Updates** tab. A rolling pool update runs in `xo-server`, not in your browser: you can leave the page or close XO 6 while it runs, and come back to the tab to follow it. The tab also shows an update started from XO 5, from a scheduled job or from the API.

#### Before the start

When no update is running, the tab shows two cards:

- **Missing patches**: the patches missing on the hosts of the pool, with their count. When nothing is missing, the tab shows **Pool up to date**.
- **Before you start**: the checks XO runs on the pool before an update. Each check shows its result, and the objects concerned with a link to them: for example the hosts that are disabled or halted, the VMs that cannot be migrated and why (not enough free memory on the other hosts, a disk on a storage the other hosts cannot reach, missing guest tools…), the running backups, the pending guidances, the state of XOSTOR, or a previous rolling update left unfinished. Some checks only tell you what XO will do during the update, such as pausing high availability, the load balancer plans and the backup schedules.

A check that fails blocks the update. Fix it, then come back to the tab. Some blocking checks can be lifted when you start the update instead, with an option offered in the confirmation dialog:

- **Accept the current state of the pool as the baseline**: the pool was left partially updated by a previous run, and this run completes it.
- **Start even though backups are running**.
- **Shut down the VMs pinned to a host**: VMs that cannot be migrated (PCI passthrough, vGPU, SR-IOV VIF) are shut down before their host reboots and started again on it afterwards.

**Start rolling update** stays disabled while a blocking check remains that none of these options lifts.

:::warning
Since XO 6.12, a rolling pool update or reboot is refused when a running or paused VM has an `hvm_serial` value that an up-to-date XCP-ng host rejects: the VM would crash during its migration. The check lists the VMs, the value and the commands to remove it. If nobody set this value on purpose, contact your support before changing it.
:::

#### Following the update

Once started, the tab shows the run: its status, start date, attempt number, estimated end and overall progress. Each host of the pool comes with its status (pending, running, updated, not needed, failed, interrupted) and its steps: **XOSTOR** (on a pool with XOSTOR only), **Evacuate**, **Update**, **Reboot**, **Enable** and **Restore VMs**.

Depending on what happens, more cards appear:

- **VMs not brought back**: the VMs that were deleted, stopped or could not be migrated back to their host.
- **Changes made during the update**: what someone changed in the pool during the run, for example a setting XO had disabled and that was enabled again.
- **Left to restore**: what the run changed and has not restored yet (hosts, VMs, high availability, load balancer plans, schedules…). Each item that can be restored has a **Restore** button.
- **Tasks**: the subtasks of the run. Select one to see its details in the side panel.
- **Error details**: the full error of the last failure.

#### Resuming or closing an update

When the run stops, the tab offers to finish it:

- **Resume**: the update starts again from the host it stopped on. A host already updated is updated and rebooted again only if new patches were released since. If someone changed the pool during the run, you must accept these changes before resuming; you can also choose to resume even though backups are running.
- **Retry migration**: shown instead of **Resume** when every host was updated and only the migration of some VMs back to their host failed.
- **Close run**: closes the record of the run, after restoring what it left changed. The close is refused while items are left to restore.
- **Force close**: closes the run as it is. What it left changed is not restored, and is listed in the task.

If XO cannot read the record of the previous run, the tab only offers **Force close**, which you need before starting a new update.

:::tip
If `xo-server` restarts during a rolling pool update, the update resumes on its own once the pool is connected again, a single time. If this automatic resume is refused (license, running backup, changes to accept…), the run stays interrupted and waits for you to resume it from the **Updates** tab.
:::

Users who are not allowed to run a rolling update on the pool still see its missing patches, with **Start rolling update** marked as restricted.

## Hosts

The host dashboard shows the quick info of the server: XCP-ng version, hardware model, sockets and RAM, whether it is the primary host, plus alarms and its missing patches.

<UiShot light="/img/xo6/host-dashboard-light.png" dark="/img/xo6/host-dashboard-dark.png" alt="A host dashboard" url="https://your-xo/v6/#/host/…/dashboard" />

Two host tabs deserve a special mention:

- **Console**: a live console to the XCP-ng host itself, with fullscreen mode, an option to open it chrome-less in a dedicated tab, Ctrl+Alt+Del, and a clipboard to send text to the console or get text from it.

<UiShot light="/img/xo6/host-console-light.png" dark="/img/xo6/host-console-dark.png" alt="The host console" url="https://your-xo/v6/#/host/…/console" />

- **Stats**: CPU, RAM, network and load charts over the last 10 minutes, 2 hours, week or year.

The power operations (start, reboot, smart reboot, shutdown, emergency shutdown) are in the header of the page. Its menu also lets you restart the toolstack, enable or disable the host, disable it and evacuate its VMs, detach or forget it, scan its PIFs and download its bug-tools archive.

The remaining tabs (System, Network, Storage, Tasks, VMs) follow the same patterns as pools.

## VMs

The VM page is where you will spend most of your time. Its dashboard gathers the quick info (state, IP address, OS, vCPUs, RAM, virtualization mode, guest tools version and tags), the last backup runs and the protection status, the last replication, and the VM alarms.

<UiShot light="/img/xo6/vm-dashboard-light.png" dark="/img/xo6/vm-dashboard-dark.png" alt="A VM dashboard" url="https://your-xo/v6/#/vm/…/dashboard" />

### Lifecycle

The header of the page drives the VM lifecycle: pause, suspend, reboot, force reboot, shutdown and force shutdown (and start, or start on a specific host, for a halted VM). The VM action menu goes further: edit the name, description and tags of the VM, migrate it to another host or pool, snapshot it, duplicate it (in its pool or to another one), export it as XVA or OVA, or delete it.

In the VMs lists, you can select several VMs to change their state, snapshot them or delete them at once. Before a change of state, XO 6 shows the VMs that will be skipped, and why.

<UiShot light="/img/xo6/vm-change-state-light.png" dark="/img/xo6/vm-change-state-dark.png" alt="VM power actions" url="https://your-xo/v6/#/vm/…/dashboard" />

### Console

The **Console** tab is a full VNC console in the browser: fullscreen, open chrome-less in a new tab, send Ctrl+Alt+Del, and use the clipboard to send text to the VM or get text from it.

<UiShot light="/img/xo6/vm-console-light.png" dark="/img/xo6/vm-console-dark.png" alt="The VM console" url="https://your-xo/v6/#/vm/…/console" />

### Storage, network, stats and snapshots {#storage-network-and-snapshots}

- **VDIs**: the virtual disks of the VM, with real actions: create or attach a disk, import a RAW or VHD file from your computer as a new disk, connect and disconnect, migrate a VDI to another storage repository, export its content, detach or delete it.
- **Network**: its virtual interfaces, with connect, disconnect, delete and VIF creation.
- **Stats**: CPU, RAM, network and disk charts over the last 10 minutes, 2 hours, week or year.
- **Snapshots**: the snapshot history, with the last snapshot and last revert highlighted. Take a new snapshot, revert the VM to any of them, or delete them, directly from XO 6.

<UiShot light="/img/xo6/vm-snapshots-light.png" dark="/img/xo6/vm-snapshots-dark.png" alt="VM snapshots" url="https://your-xo/v6/#/vm/…/snapshots" />

### Creating a VM

**New VM** (from a pool, or from the VMs lists) opens the VM creation form. Picking a template unlocks the full form: install settings (SSH key, cloud-init user and network config, ISO, PXE), name and description, boot firmware with vTPM and Secure Boot options, affinity host, high availability, vCPUs and RAM, network interfaces and disks, and whether to boot the VM right after creation. Creating several VMs at once is not available yet; for that, use XO 5.

<UiShot light="/img/xo6/new-vm-light.png" dark="/img/xo6/new-vm-dark.png" alt="Creating a VM: it starts with a template" url="https://your-xo/v6/#/vm/new" />

## Traffic rules {#traffic-rules}

Traffic rules are the first feature built for XO 6 first: allow or block traffic **network-wide or per virtual interface (VIF)**, from a single place. Typical use case: isolating VMs that share a subnet or a VLAN, without touching anything inside the guests.

They live in two places:

- **Pool → Traffic rules tab**: every traffic rule of the pool, across all its networks and VIFs, in one consolidated view.
- **VIF → Traffic rules tab**: the rules of one specific interface (also reachable from the VIF column in the VM Network tab).

<UiShot light="/img/xo6/pool-traffic-rules-light.png" dark="/img/xo6/pool-traffic-rules-dark.png" alt="The pool Traffic rules tab gathers every traffic rule of the pool" url="https://your-xo/v6/#/pool/…/security" />

A rule is simple to express: allow or block, a protocol (ARP, ICMP, IP, TCP or UDP), a port for TCP/UDP, an IP address or a CIDR subnet, a direction (from, to, or both), and the object it applies to: a whole network, or a single VIF.

<UiShot light="/img/xo6/traffic-rule-new-light.png" dark="/img/xo6/traffic-rule-new-dark.png" alt="The new traffic rule form: policy, protocol, direction, IP range, and the network or VIF it applies to" url="https://your-xo/v6/#/traffic-rule/new" />

:::warning Prerequisites
Traffic rules are enforced by the [SDN Controller plugin](networking/sdn_controller.md): it must be loaded, and switched to the **XAPI plugin** mode ([`useDirectChannel = false`](../getting-started/configuration.md#sdn-controller-mode)). XO 6 shows a notification guiding you through the switch, and a [migration script](networking/sdn_controller.md#migration-path) converts existing rules.
:::

Everything is also available through the [REST API](../automation/restapi.md), where rules can additionally be updated in place, making network policies easy to automate.

## Users and administration

The **Administration** tab of the sidebar is reserved for administrators. It has four sections:

- **Backup & Replication**: jobs, archives, backup repositories, logs and proxies. See [Backups in XO 6](../backups-and-dr/backups-in-xo6.md).
- **V2V**: [migrate VMs from VMware](../migrate-from-vmware/v2v-migration-guide.md).
- **User management**: users, groups, roles, and LDAP/Auth providers.
- **Settings**: the [plugins](plugins/plugins.md) and, on XOA, the **Xen Orchestra Appliance** page, to [update XOA](../getting-started/updater.md#from-xo-6), register it and set its HTTP proxy.

### Users, groups and roles

Since XO 6.12, **Users**, **Groups** and **Roles** are managed in XO 6. This feature is in beta. You can:

- create and delete users and groups, and choose which users belong to a group,
- create a role from scratch or from a template, with its privileges, and delete it,
- assign roles to users and groups.

Each user, group and role has its own detail page. Some deletions are refused: your own user, a role that is still assigned, and a group synchronized from an external provider.

Editing an existing user is not available in XO 6 yet: do it in XO 5.

By default, users who are not administrators are redirected to XO 5: see [Give access to users who are not administrators](../getting-started/configuration.md#xo-6-non-admin-users).

For the permission model itself (roles, scopes and delegation), see [RBAC](../security/user-management/rbac.md).

### Authentication providers

Users can log in with a built-in account, or through an external authentication provider such as LDAP, OpenID Connect, SAML, GitHub or Google. These providers are plugins, configured from **Administration → User management → LDAP/Auth providers**: see [Security → User management → Authentication providers](../security/user-management/authentication-providers.md).
