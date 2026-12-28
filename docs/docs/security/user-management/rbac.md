---
sidebar_label: RBAC
sidebar_position: 3
---

# RBAC: Role-Based Access Control

RBAC is the access control system for the Xen Orchestra [REST API](../../automation/restapi.md) and the XO 6 interface. It lets you define exactly what each user or group can see and do, down to individual objects, without granting them full administrator access.

:::note Where RBAC applies, and why it was once called "ACL v2"
RBAC covers the **[REST API](../../automation/restapi.md)** and **XO 6**. The JSON-RPC API behind the XO 5 interface keeps the original [ACL system](./users.md#acls). Standard REST object permissions use RBAC. The [firewall](#firewall) also honors original ACLs on the pool.

You may still come across this feature under the name **ACL v2**. That was only a working name while it was being built. It is a full rewrite of the original ACLs into a much broader model, so it is now called by what it actually is: RBAC. Same feature, current name.
:::

## What changed from the original ACLs

The original [ACL system](./users.md#acls) allowed granting access to individual objects (a VM, an SR…). Simple, but limited: there was no way to say _"this user can shutdown only VMs tagged `qa`"_. It also only covered **XAPI objects**: VMs, hosts, SRs, networks. Users, groups, backups, schedules, and jobs were out of scope.

RBAC introduces a full role-based model with effects, selectors, and an action hierarchy, covering the entire infrastructure including XO management objects.

:::info
On XOA, RBAC is included in the **Essential+**, **Pro** and **Enterprise** bundles. Installations from the sources are not restricted.
:::

---

## Core concepts

### How it works

RBAC follows a **deny-by-default** model:

- XOA admins always have full access, regardless of any ACL configuration.
- Non-admin users start with **zero access**. They can only access objects they have been explicitly granted permission to.
- A `deny` privilege always takes precedence over an `allow` privilege on the same action + resource + object combination.

The system is built around two building blocks:

| Concept       | Description                                                                                                             |
| ------------- | ----------------------------------------------------------------------------------------------------------------------- |
| **Role**      | A named container for privileges.                                                                                       |
| **Privilege** | A rule inside a role: which action is allowed (or denied) on which resource, and optionally on which subset of objects. |

### Roles

A role is just a label with a collection of privileges. You create a role once, add privileges to it, then assign it to as many users or groups as needed.

A user's effective privileges are the union of all privileges from all their direct roles and the roles of their groups.

### Privileges

A privilege defines:

- **resource**: the type of object (e.g. `vm`, `backup-job`, `sr`)
- **action**: what operation is allowed or denied (e.g. `read`, `start`, `delete`)
- **effect**: whether the privilege grants (`allow`) or blocks (`deny`) the action
- **selector** _(optional)_: a filter expression to restrict the privilege to a subset of objects ([complex-matcher format](../../manage-your-infrastructure/manage_infrastructure.md#filter-syntax))

### Action hierarchy

Actions use a `:` separator to form a hierarchy. A broader action automatically covers its children:

| Privilege action | Covers                                 |
| ---------------- | -------------------------------------- |
| `shutdown`       | `shutdown:clean` and `shutdown:hard`   |
| `reboot`         | `reboot:clean` and `reboot:hard`       |
| `update`         | `update:tags`, `update:datasources`, … |
| `*`              | every action on the resource           |

The reverse is not true: granting `shutdown:clean` does **not** grant `shutdown:hard`.

---

## Built-in template roles

Xen Orchestra ships with ten ready-to-use role templates. They are **immutable** and automatically kept up to date on startup: they cannot be modified, deleted, or assigned directly.

To use them, **copy** a template into a new role and assign that copy to your users or groups. This ensures the built-in templates always stay up to date without affecting your custom configuration.

| Role                        | Description                                                                                                                                 |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| **Read only**               | Read access to the entire infrastructure and all XO objects, including every pool's firewall (`firewall` `read`). Cannot modify anything. |
| **VMs power state manager** | Can start, stop, reboot, pause, suspend, resume, and unpause VMs.                                                                           |
| **VMs creator**             | Can instantiate VM templates and create VDIs and VIFs.                                                                                      |
| **VMs read only**           | Can only list and view VMs.                                                                                                                 |
| **VMs administrator**       | Full control over VM actions, plus read access to VM snapshots.                                                                             |
| **Network administrator**   | Scoped admin for networking: manages networks, VIFs and PIFs, creates pool networks, and views pools, hosts and VMs.                        |
| **Storage administrator**   | Scoped admin for storage: full control over SRs, VDIs, VBDs, PBDs and backup repositories, read access to unmanaged VDIs and storage managers. |
| **Administrator**           | Full access to the entire infrastructure and all XO objects, including every `firewall` action. |
| **Firewall administrator**  | Every `firewall` action on every pool, reads what the firewall pages show, and updates the tags of VMs and networks.                        |
| **Firewall operator**       | Reads the firewall and its inventory, quarantines VMs and lifts their quarantine. General tag editing requires a separate grant.                |

The **Administrator** template and the two scoped administrator roles below were introduced in Xen Orchestra 6.6.

### Scoped administrator roles

The two scoped admin templates let you delegate a whole functional area (storage or networking) without handing out global admin rights. Here is exactly what each template grants:

**Storage administrator**

| Resource                                       | Access                                                                                    |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `sr`, `vdi`, `vbd`, `pbd`, `backup-repository` | Every action (`*`): read, create, delete, connect/plug, scan, migrate, resize, and so on. |
| `vdi-unmanaged`, `sm`                          | Read only.                                                                                |

In practice, a Storage administrator can create and delete SRs, manage virtual disks and their attachments on both hosts and VMs, plug or unplug PBDs, and fully manage backup repositories (create, forget, benchmark, update), while the rest of the infrastructure stays out of reach.

**Network administrator**

| Resource  | Access                                                                                          |
| --------- | ------------------------------------------------------------------------------------------------ |
| `network` | Every action (`*`): read, create, delete, allow VIFs, update tags and `other_config`.            |
| `vif`     | Every action (`*`): read, create, delete, connect, disconnect, update locking mode, rate limit… |
| `pool`    | `read` and `create:network` (create networks at the pool level, including bonded and internal).  |
| `pif`     | Every action (`*`): read, delete, forget, update management.                                     |
| `host`    | Read only.                                                                                       |
| `vm`      | Read only.                                                                                       |

A Network administrator can therefore manage the whole network stack, from pool networks down to individual VM interfaces, while hosts and VMs themselves remain visible but untouchable.

### Firewall roles

The two templates for Vates Distributed Firewall (VDF) grant the following privileges across all pools by default.

| Template                   | `firewall`                                    | Read                                   | `update:tags`   |
| -------------------------- | --------------------------------------------- | -------------------------------------- | --------------- |
| **Firewall administrator** | Every action (`*`)                            | `pool`, `host`, `network`, `vm`, `vif` | `vm`, `network` |
| **Firewall operator**      | `read`, `quarantine:add`, `quarantine:remove` | `pool`, `host`, `network`, `vm`, `vif` | None            |

To create a **firewall viewer**, copy **Firewall operator** and keep only the six `read` privileges. This provides the inventory used by the firewall pages. The general **Read only** template covers many more resources. Both firewall templates leave interface locking and global firewall administration to separately authorized users.

#### Delegate quarantine on one pool

1. Copy **Firewall operator**. For each `firewall` privilege in XO 6, select the pool manually or use a dynamic selector such as `name_label:prod`. For one-way access, keep only the required quarantine direction alongside `read`. The parent action `quarantine` grants both directions.
2. Scope each inventory privilege separately. For pool A, use `id:<pool-A-uuid>` on `pool` and `$pool:<pool-A-uuid>` on its objects. To narrow quarantine to a set of VMs, restrict `vm` `read` to those VMs, for example with `$pool:<pool-A-uuid> id:|(<vm-1-uuid> <vm-2-uuid>)`.
3. Review all direct and group roles. A separate role granting broader VM read access can expand the VMs an operator can quarantine within pool A. A separate grant of `update:tags`, `update` or `*` on VMs can enable general tag editing. Check original ACLs too.

A VM selector cannot limit the pool's firewall data. A reader can see pool-wide logs and alerts, and a user with `quarantine:remove` can acknowledge an external release anywhere in the pool. Use a separate pool when these operations require a different scope.

#### Upgrade existing roles

XO synchronizes the built-in templates at startup. Existing copies and custom roles retain their privileges. After upgrading the VDF plugin and XO 6, review older operator copies and remove `vm` `update:tags` if operators only need quarantine. Check for broader grants before assigning the role. Older plugins require the generic tag permission for quarantine. If you roll back to one of those versions, operators who lack that permission lose the quarantine actions in XO 6.

In production, non-admin users can open XO 6 when `allowNonAdminUsers` is enabled in the `[xo6]` section of the xo-server configuration. The default is `false`. An XO administrator also needs to enable the VDF plugin for the firewall pages to appear.

To copy a template into an assignable role, use `POST /rest/v0/acl-roles/<template-id>/actions/copy`:

<UiDetail src="/img/xo6/swagger-role-copy.png" alt="The copy action on a template role, in the REST API Swagger UI" width={620} />

---

## Self endpoints

Some endpoints are always accessible to a logged-in user **without any ACL privilege**, as they only expose information about the user themselves:

| Endpoint                                       | Description                                 |
| ---------------------------------------------- | ------------------------------------------- |
| `GET /rest/v0/users/me`                        | Get your own user profile                   |
| `GET /rest/v0/users/me/acl-privileges`         | List your own privileges                    |
| `GET /rest/v0/users/me/authentication_tokens`  | List your own authentication tokens         |
| `POST /rest/v0/users/me/authentication_tokens` | Create an authentication token for yourself |

`me` is a convenience alias: it is automatically redirected to `/rest/v0/users/{your-id}`.

This is how delegation works end to end: any user, whatever their privileges, can create their own [authentication token](../../automation/restapi.md#authentication) and use it to call the REST API within the limits of their roles.

:::tip
The Swagger UI available at `/rest/v0/swagger` documents every endpoint with its required privileges. Endpoints with no declared privilege are admin-only.
:::

---

## Supported resources and actions

Actions are written using the exact string you pass in a privilege. A parent action (e.g. `reboot`) is a shortcut that covers all its children, see [Action hierarchy](#action-hierarchy).

### Infrastructure resources

| Resource        | Available actions                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `vm`            | `read`, `clone`, `convert-to-template`, `delete`, `eject-cd`, `migrate-send`, `export`, `pause`, `start`, `resume`, `revert-snapshot`, `snapshot`, `suspend`, `unpause`, `reboot:clean`, `reboot:hard`, `shutdown:clean`, `shutdown:hard`, `update:affinityHost`, `update:autoPoweron`, `update:blockedOperations`, `update:coresPerSocket`, `update:cpuCap`, `update:cpuMask`, `update:cpuWeight`, `update:cpus`, `update:cpusStaticMax`, `update:creation`, `update:datasources`, `update:expNestedHvm`, `update:hasVendorDevice`, `update:highAvailability`, `update:hvmBootFirmware`, `update:memory`, `update:memoryMax`, `update:memoryMin`, `update:memoryStaticMax`, `update:nameDescription`, `update:nameLabel`, `update:nestedVirt`, `update:nicType`, `update:notes`, `update:PV_args`, `update:resourceSet`, `update:secureBoot`, `update:share`, `update:startDelay`, `update:suspendSr`, `update:tags`, `update:uefiMode`, `update:vga`, `update:videoram`, `update:viridian`, `update:virtualizationMode`, `update:xenStoreData` |
| `vm-snapshot`   | `read`, `delete`, `export`, `update:tags`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `vm-template`   | `read`, `delete`, `export`, `instantiate`, `update:tags`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `vm-controller` | `read`, `update:tags`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `vdi`           | `read`, `create`, `delete`, `boot`, `export-content`, `import-content`, `migrate-send`, `update:name_description`, `update:name_label`, `update:size`, `update:tags`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `vdi-snapshot`  | `read`, `delete`, `export`, `update:tags`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `vdi-unmanaged` | `read`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `vif`           | `change-mac`, `connect`, `create`, `delete`, `disconnect`, `read`, `update:allowedIpv4Addresses`, `update:allowedIpv6Addresses`, `update:lockingMode`, `update:networkId`, `update:rateLimit`, `update:trunks`, `update:txChecksumming`, `update:other_config`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `vbd`           | `read`, `create`, `delete`, `connect`, `disconnect`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `sr`            | `read`, `create`, `delete`, `forget`, `migrate-receive`, `reclaim-space`, `scan`, `import:vdi`, `import:vdi:upload`, `import:vdi:url`, `import:vm`, `update:tags`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |                                                                                                    |
| `host`          | `read`, `allow-vm`, `join-pool`, `export:logs`, `update:tags`, `migrate-receive`, `disable`, `enable`, `evacuate`, `detach`, `shutdown:clean`, `shutdown:emergency`, `forget`, `reboot:clean`, `reboot:smart`, `restart-toolstack`, `start`, `scan-pifs`, `probe:nfs`, `probe:zfs`, `probe:hba`, `probe:iscsiiqn`, `probe:iscsilun`, `probe:iscsi-exists`, `probe:hba-exists`, `probe:nfs-exists`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `pool`          | `add-host`, `read`, `emergency-shutdown`, `rolling-reboot`, `rolling-update`, `create:network`, `create:vm`, `update:tags`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `network`       | `read`, `allow-vif`, `create`, `delete`, `update:tags`, `update:other_config`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `firewall`      | `read`, `publish`, `membership`, `quarantine:add`, `quarantine:remove` (see [Firewall](#firewall))                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `pif`           | `read`, `delete`, `forget`, `update:management`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `pbd`           | `read`, `plug`, `unplug`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `pci`           | `read`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `pgpu`          | `read`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `vgpu`          | `read`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `vgpuType`      | `read`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `vtpm`          | `read`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `sm`            | `read`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `gpuGroup`      | `read`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |

:::warning `sr: import:vdi:url`
This action makes the XO server send a GET request to the given URL, so the holder can make XO reach any address reachable from the XO server, including internal ones (localhost, management network…). It is also covered by `sr: import:vdi`, `sr: import` and `sr: *` (e.g. the **Storage administrator** template): only grant these to trusted users. To only allow uploading VDIs, grant `sr: import:vdi:upload`.
:::

### Firewall

Each `firewall` selector applies to the **pool**, even for actions on a VM. XO 6 gets the effective pool rights from `GET /rest/v0/plugins/vdf/pools/{id}/policy`. The server checks authorization again on each request. To use the firewall pages, grant `firewall` `read` and the inventory reads listed under [Firewall roles](#firewall-roles).

| Operation | Server decision | XO 6 behavior |
| --- | --- | --- |
| View status, policies, history, live traffic, logs or traces | `firewall` `read` on the pool | Shows the pool's firewall and the inventory the user can read. |
| Quarantine a VM | `vm` `read` on the VM and `firewall` `read` plus `quarantine:add` on its current pool | Offers quarantine for a readable VM in a managed pool. |
| Release a VM | Same reads and `quarantine:remove` on the current pool | Offers release independently of the right to quarantine. |
| Acknowledge a release outside XO | `quarantine:remove` on the pool holding the alert | Resolves the alert in the history. The VM's tags stay unchanged. |
| Check, publish or roll back pool policies and group definitions | `publish` on that pool | Enables editing and publication. Restoring a version creates a draft to publish. |
| Add or remove a VM group tag | `membership` on the pool and `vm` `update:tags` on the VM | Enables membership changes for authorized VMs. |
| Set network scope or mark a network unprotected | `publish` on the pool and `network` `update:tags` on the network | Enables reserved tag changes for authorized networks. |
| Edit ordinary tags | `update:tags` on the VM or network | The generic editor follows the object's own privileges. |
| View global configuration | Authenticated users can read the shared document and scope. Pool status and group members depend on `firewall` `read` for their pool. | Shows the shared configuration read-only to non-admin users. |
| Check or publish across pools, view global history, or take ownership | XO administrator only | Reserves global administration for XO administrators. |

**Dedicated quarantine action.** `POST /rest/v0/plugins/vdf/pools/{id}/actions/set_quarantine` accepts a VM ID and the desired state, for example `{"vm":"<vm-uuid>","quarantined":true}`. It changes only `vdf:quarantine`. The server rejects a VM that has moved to another pool. Repeating an authorized request for the current state returns `changed: false`. A successful response confirms the requested tag state. Verify enforcement separately on the host agent.

**Generic tag editors.** The REST API requires `update:tags` on the object, and JSON-RPC requires the original `administrate` permission on it. Both also check the corresponding firewall action for each reserved tag, even when the plugin is unloaded. This includes the direction of a quarantine change. Any `vdf:` tag on a network requires `publish`. A network tag (`vdf:net=…`, `vdf:unprotected`) on a VM requires both `membership` and `publish`.

Cloning, copying, importing or creating a VM from a template strips inherited group tags the creator cannot add. Inherited quarantine is preserved. Migrating a VM carrying group tags to another pool requires `membership` on the destination pool.

**Original ACLs and licensing.** XO administrators have every right. On the pool, the original `view` permission grants firewall read access and `administrate` grants all five firewall actions. An RBAC `deny` cannot revoke these grants. Without the RBAC feature, only original ACLs and XO administrator rights count for pool actions. The dedicated quarantine endpoint also requires REST VM read access, so only XO administrators can use it without RBAC.

**Global scope.** Even with a single-pool role, users can see the shared document, its scope and, in an IP conflict involving a visible member, address holders in other pools. Only XO administrators can see lost pools in the status list, resolve ownership conflicts or take over pools after restoring a configuration. Granting `firewall` `*` on every pool does not confer these XO administrator rights.

### XO management resources

| Resource            | Available actions                                                                                                         |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `backup-job`        | `read`                                                                                                                    |
| `backup-archive`    | `export`, `read`, `mount`, `health-check`, `restore:vm`, `restore:xo-config`, `delete`                                    |
| `backup-log`        | `read`                                                                                                                    |
| `backup-repository` | `benchmark`, `create`, `read`, `forget`, `update:enabled`, `update:name`, `update:options`, `update:proxy`, `update:url`, |
|                     | `reclaim-space`,                                                                                                          |
| `schedule`          | `read`, `run`                                                                                                             |
| `restore-log`       | `read`                                                                                                                    |
| `proxy`             | `read`, `delete`, `update:name`, `upgrade`                                                                                |
| `server`            | `read`, `create`, `delete`, `connect`, `disconnect`                                                                       |
| `task`              | `read`, `abort`, `delete`                                                                                                 |
| `alarm`             | `read`                                                                                                                    |
| `message`           | `read`                                                                                                                    |

:::warning `proxy: upgrade`
With `force`, this action reboots the proxy VM without checking any privilege on the VM, which interrupts the backups running on the proxy. It is also covered by `proxy: *`: only grant these to trusted users.
:::

:::warning `backup-archive: restore:xo-config`
This action imports the XO configuration saved in an archive, users included: a user allowed to run it can make itself administrator. It is also covered by `backup-archive: *` and `backup-archive: restore`: only grant these to trusted users.
:::

### User management resources

| Resource        | Available actions                                                                                                                                                 |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `user`          | `read`, `create`, `delete`, `update:firstname`, `update:lastname`, `update:name`, `update:otp`, `update:password`, `update:permission`, `update:preferences`, `update:username` |
| `group`         | `read`, `create`, `delete`, `update:name`, `update:users`                                                                                                         |
| `acl-role`      | `read`, `create`, `delete`, `update:name`, `update:description`, `update:users`, `update:groups`                                                                  |
| `acl-privilege` | `read`, `create`, `delete`, `update:action`, `update:effect`, `update:resource`, `update:selector`                                                                |

Note the last two rows: RBAC configuration is itself covered by the model. You do not need to be a full administrator to manage roles and privileges; a user holding the right `acl-role` and `acl-privilege` privileges can delegate access in turn, through the REST API.

---

## Concrete examples

### Alice: QA operator scoped to tagged VMs

> Alice needs to start and stop VMs in her test environment, but must not touch anything in production.

Create a `QA Operator` role, then POST each of these privileges to `/rest/v0/acl-privileges`:

```json
{ "resource": "vm", "action": "read",     "effect": "allow", "selector": "tags:qa", "roleId": "169020fd-4d5e-45fc-a26c-23153df00dcf" }
{ "resource": "vm", "action": "start",    "effect": "allow", "selector": "tags:qa", "roleId": "169020fd-4d5e-45fc-a26c-23153df00dcf" }
{ "resource": "vm", "action": "shutdown", "effect": "allow", "selector": "tags:qa", "roleId": "169020fd-4d5e-45fc-a26c-23153df00dcf" }
```

`roleId` is the id returned when the role was created, as shown in the [walkthrough](#walkthrough-creating-and-assigning-a-role) below. The next two examples omit it and show the privilege itself only.

Attach the role to Alice. She can now manage QA VMs only. Any attempt on a VM without the `qa` tag is blocked with a 403.

:::tip Selectors are evaluated dynamically
If someone adds the `qa` tag to an existing VM, it immediately appears in Alice's scope.
This means a single tag change is enough to grant or revoke access to a resource, with no need to touch roles or privileges at all.
:::

---

### Bob: Snapshot only running VMs

> Bob is allowed to snapshot VMs, but only while they are running, to avoid snapshotting stopped VMs that may be part of an automated maintenance process.

Create a `Running VM Snapshot` role with these privileges:

```json
{ "resource": "vm", "action": "read",     "effect": "allow", "selector": "power_state:Running" }
{ "resource": "vm", "action": "snapshot", "effect": "allow", "selector": "power_state:Running" }
```

Bob can see and snapshot any running VM. Stopped VMs are completely invisible to him.

---

### Carol: Full VM access except production

> Carol can do everything on VMs, except touch anything tagged `prod`.

Create a `Full VM Access (non-prod)` role with these privileges. The `*` wildcard grants every action on a resource at once. Pair it with a `deny` to carve out an exception (`deny` always wins):

```json
{ "resource": "vm", "action": "*",    "effect": "allow" }
{ "resource": "vm", "action": "*",    "effect": "deny",  "selector": "tags:prod" }
```

Carol can start, stop, delete, snapshot any VM she wants. Production VMs are completely invisible to her: they never appear in her lists and any direct attempt returns a 403.

---

## Walkthrough: creating and assigning a role

### Step 1: Create a role {#step-1--create-a-role}

<UiDetail src="/img/xo6/swagger-create-role.png" alt="Creating a custom role through POST /acl-roles" width={480} />

Response:

```json
{ "id": "e4b1f3c2-1234-5678-abcd-000000000001" }
```

### Step 2: Add privileges to the role {#step-2--add-privileges-to-the-role}

<UiDetail src="/img/xo6/swagger-create-privilege.png" alt="Attaching a privilege to a role through POST /acl-privileges" width={480} />

### Step 3: Assign the role to the user {#step-3--assign-the-role-to-the-user}

<UiDetail src="/img/xo6/swagger-add-user-to-role.png" alt="Adding a user to a role" width={480} />

The user can now list VMs.

To assign to a group instead (all group members inherit the role):

<UiDetail src="/img/xo6/swagger-add-group-to-role.png" alt="Adding a group to a role" width={480} />

---

## Role management endpoints

Everything shown in the walkthrough (and more) is available as plain REST calls, ready for automation. All endpoints live under `/rest/v0/` and are protected by the matching `acl-role` or `acl-privilege` privileges:

| Endpoint                                       | Description                                                    |
| ---------------------------------------------- | --------------------------------------------------------------- |
| `GET` / `POST /acl-roles`                      | List roles / create a role                                     |
| `GET` / `PATCH` / `DELETE /acl-roles/:id`      | Read, rename or delete a role                                  |
| `POST /acl-roles/:id/actions/copy`             | Copy a role (the only way to use a template)                   |
| `GET /acl-roles/:id/privileges`                | List the privileges of a role                                  |
| `PUT` / `DELETE /acl-roles/:id/users/:userId`  | Assign the role to a user / remove it                          |
| `PUT` / `DELETE /acl-roles/:id/groups/:groupId`| Assign the role to a group / remove it                         |
| `GET /acl-roles/:id/users`                     | List the users holding a role _(XO 6.7)_                       |
| `GET /acl-roles/:id/groups`                    | List the groups holding a role _(XO 6.7)_                      |
| `GET /groups/:id/acl-roles`                    | List the roles of a group _(XO 6.7)_                           |
| `GET` / `POST /acl-privileges`                 | List privileges / create a privilege inside a role             |
| `GET` / `PATCH` / `DELETE /acl-privileges/:id` | Read, update or delete a privilege                             |

The **Administration** section of XO 6 includes users, groups and roles. You can also manage roles and privileges through the REST API as shown above. See [Users and administration](../../manage-your-infrastructure/management.md#users-and-administration).

<UiShot light="/img/xo6/administration-light.png" dark="/img/xo6/administration-dark.png" alt="The Administration section in XO 6, where users and groups are managed" url="https://your-xo/v6/#/admin/user-management/users" />

---

## Selectors

By default, a privilege applies to **all** objects of the given resource type. The optional `selector` field narrows it down using the [complex-matcher](../../manage-your-infrastructure/manage_infrastructure.md#filter-syntax) syntax, the same filter syntax used in the XO UI.

A selector is evaluated against each object's properties. If it matches, the privilege applies; otherwise it does not.

### Common selector patterns

| Goal                           | Selector example              |
| ------------------------------ | ----------------------------- |
| A specific object by its ID    | `id: <uuid>`                  |
| All objects in a pool          | `$pool: <pool-uuid>`          |
| VMs tagged with a label        | `tags: <tag>`                 |
| VMs by power state             | `power_state: Running`        |
| VMs created by a specific user | `creation:creator: <user-id>` |

---

## Tips

- **Start minimal.** Add only the privileges a user actually needs. It is easy to add more later.
- **Use groups.** Assigning a role to a group avoids repeating the same assignment for every user.
- **Combine `allow` and `deny`.** When a user needs broad access with specific exceptions, grant with a wildcard privilege and carve out exceptions with `deny` + a selector.
- **Template roles are immutable.** Copy them first before customizing.
- **Delegate the delegation.** Grant `acl-role` and `acl-privilege` privileges to trusted operators so they can manage access themselves, without full admin rights.
- **Endpoint permissions** are visible in the Swagger UI (`/rest/v0/swagger`). Endpoints without a declared privilege require admin access.
