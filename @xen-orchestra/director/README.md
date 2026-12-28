# @xen-orchestra/director

Proof of concept of **XO Director**, step 1 of `xo-director-v1(1).md`: portal, authentication, showback, Linux VM
creation. No quotas.

## Parts

| Folder    | What                                                                                                   |
| --------- | ------------------------------------------------------------------------------------------------------ |
| `src/`    | Portal (Vue 3 on `@xen-orchestra/web-core`, consumed from source through `@core`, no component change) |
| `server/` | Director service (Node, Express, PostgreSQL), its own `package.json` so the monorepo lock is untouched |
| `deploy/` | Docker compose for the lab: Keycloak, PostgreSQL, Director serving the built portal                    |

## How the pieces talk

- The browser only talks to Director, with an HttpOnly session cookie. It never holds an XO or Keycloak token.
- Director is the OpenID client of Keycloak (authorization code + PKCE), keeps the tokens server side and refreshes
  them.
- Every XO call carries the user's own Keycloak access token in `Authorization: Bearer`: REST API and console
  websocket (relayed by Director, since a browser cannot set that header on a websocket). XO verifies it with the
  `xo-server-auth-jwt` plugin and applies its ACL v2 roles. Director filters nothing.
- A read-only XO service account resolves group names and the tier tags of SRs (`director:tier=<name>`), never VMs.
- The collector scrapes XO OpenMetrics (`/openmetrics/metrics`): VM series carry `group_id` and `user_id`, plus
  `xcp_vm_vcpus`, `xcp_vm_memory_allocated_bytes` and per-VDI virtual size with its SR. It accounts the time each
  allocation was held, hour by hour, in PostgreSQL, rated with a versioned grid. The only access Director checks
  itself is the usage of a group: the user must be in it, and an unknown group answers like a forbidden one.

## Pages

| Route            | Content                                                                  |
| ---------------- | ------------------------------------------------------------------------ |
| `/`              | Key figures, month cost with projection, instances of the selected group |
| `/instances`     | Instances of the selected group                                          |
| `/instances/new` | Name, image, size, storage tier, network, SSH keys, login, password      |
| `/instances/:id` | Start, stop, reboot, snapshot, delete; console; CPU of the last hour     |
| `/usage`         | Month to date, projection, per instance, CSV export                      |
| `/groups`        | The user's groups, read only                                             |

## Develop

```
yarn build                                  # portal into dist/
cd server && npm install && npm test        # service unit tests (OpenMetrics parsing, rating)
```

Deployment: see `deploy/README.md`. Gaps met in web-core: `WEBCORE_PROPOSALS.md`.
