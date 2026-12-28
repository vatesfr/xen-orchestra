# XO side of the Director PoC

What an XO administrator sets up so that Director can work. Director itself has no write right in XO.

## 1. Authentication plugin

Load `xo-server-auth-jwt` with the Keycloak realm as trusted issuer:

```json
{
  "issuers": [
    { "issuer": "http://<keycloak>/realms/director", "audience": "xen-orchestra", "groupPrefix": "helios-sso/" }
  ]
}
```

Users and groups are created at a user's first request, prefixed with `groupPrefix`. XO administrators are refused.

## 2. Service account

A local XO user (e.g. `director-service@xo.local`) with one ACL v2 role, read only:

| Resource      | Action | Why                                            |
| ------------- | ------ | ---------------------------------------------- |
| `sr`          | read   | tier tags (`director:tier=<tier>`), free space |
| `group`       | read   | group names, hence organization and project    |
| `vm-template` | read   | images published by tag                        |
| `vdi`         | read   | SR of a published template's system disk       |
| `network`     | read   | networks of the catalog                        |
| `pool`        | read   | pools of the templates                         |

It never reads VMs. `vdi read` exposes the metadata of every disk (name, size, SR), not their content: a privilege
scoped to template disks would remove it, XO has none today.

The OpenMetrics plugin secret is the other credential Director needs (`/openmetrics/metrics`).

## 3. Project roles

One role per project group and level, bound to the XO group of the project (`<prefix><org>/<project>`):

| Resource      | Actions                                                                   | Selector                           |
| ------------- | ------------------------------------------------------------------------- | ---------------------------------- |
| `vm`          | read, start, shutdown, reboot, snapshot, console, update name/description | `creation:group:<group id>`        |
| `vm`          | delete (admin level only)                                                 | `creation:group:<group id>`        |
| `pool`        | create:vm                                                                 | `uuid:<pool>`                      |
| `vm-template` | read, instantiate                                                         | `tags:/^director:image=/`          |
| `vif`         | create                                                                    | `network:<network of the catalog>` |
| `vdi`         | create                                                                    | none                               |

An organization's admin group gets the admin role of each project of the organization.

## 4. Publishing an image

Tag the template `director:image=<image>`, one tag per template, the same tag on each copy (one per pool or SR).
The roles above make it instantiable; removing the tag unpublishes it, and XO refuses it even through the API.
The image is offered to tenants once a provider administrator (Keycloak group `/director/admins`) has described
and enabled it in Director's Catalogue page.

## 5. Storage tiers

Tag each SR of a tier `director:tier=<tier>`. Two tier tags on one SR is an error, an SR without tier is unpriced.
A VM is created on the template's SR when it belongs to the tier, else its system disk is moved to the SR of the
tier with the most free space.
