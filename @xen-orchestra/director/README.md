# @xen-orchestra/director

Proof of concept of the **XO Director** tenant portal: a multi-tenant self-service UI on top of Xen Orchestra.
Design document: `director-design.md` at the root of the checkout.

## What this is

- A Vue 3 application built **only** with `@xen-orchestra/web-core` components, consumed from source through the
  `@core` alias like `@xen-orchestra/web` does. No web-core component is modified or copied.
- Tenant branding is a theme class on `:root` redefining web-core design tokens (`src/assets/css/theme-helios.pcss`).
- Data is simulated: `src/stores/fixtures.ts` holds the "Helios Private Cloud" demo (organization, projects,
  quotas, lifecycle limits, images with versions, offerings, tiers, instances, activity). `src/stores/tenant.store.ts`
  computes quota usage and costs the way the design document describes (observed resources, classes, delta mode for
  snapshots, backups included in the tier). Nothing calls XO yet.

## Pages

| Route                    | Content                                                                               |
| ------------------------ | ------------------------------------------------------------------------------------- |
| `/`                      | Overview: tiles, cost chart with projection, quota bars, instances, activity          |
| `/instances`             | Instances of the project with tier, image version, lifetime and state                 |
| `/instances/new`         | Creation form: images and versions, offerings by family, disk, keys, lifetime         |
| `/instances/:id/console` | noVNC console through the user's own XO session (XO enforces the `console` privilege) |
| `/usage`                 | Month to date, breakdown, projection, per-instance table, CSV export                  |
| `/members`               | Project roles and organization admins                                                 |
| `/keys`                  | SSH keys (from the XO user preferences in the product) and API keys                   |
| `/networking`            | Placeholder: out of scope of the design document for now                              |

Switch the project with the selector at the top of the sidebar, and the user from the account menu. In dev mode the
`D` key toggles dark mode.

## Run

```
cd @xen-orchestra/director
yarn dev        # http://localhost:5180/
yarn type-check
```

The package has no dependency of its own: everything is hoisted from the monorepo, exactly like `@xen-orchestra/web`.

## Rules followed

1. No change in `@xen-orchestra/web-core`.
2. No component that should live in web-core: every component under `src/components` is a composition of web-core
   atoms specific to the portal (project switcher, quota bars, cost chart, activity list, instance table).
3. Where a web-core component lacks something, the page adapts to the component. The gaps are listed in
   `WEBCORE_PROPOSALS.md`. The one exception made on request: `VtsKeyFigure`, added to web-core with its test and
   doc, and used here for every key number.
