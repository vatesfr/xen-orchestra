---
sidebar_position: 2
---

# XO 6 and XO 5

XO 6 and XO 5 are two interfaces to the same Xen Orchestra. They run side by side, on the same server, against the same data: a VM started in one is instantly running in the other, a backup job created in XO 5 immediately shows its health in XO 6. There is no migration step and nothing to synchronize.

- **XO 6** is the default interface and the future of Xen Orchestra.
- **XO 5** remains fully available for everything XO 6 does not cover yet: use the **XO 5** link in the top-right corner, or the marked links that XO 6 shows contextually (they open the right XO 5 page for the object you are on).

## XO 6 highlights

Compared to XO 5, XO 6 brings:

- **A tree view of your whole infrastructure**: every pool, host and VM in one always-visible, searchable tree. No more jumping between list pages to find an object.
- **Dashboards at every level**: Xen Orchestra, pool, host and VM each open on a dashboard that summarizes status, alarms, patches, resources and backup health at that scale.
- **Consistent pages**: every object follows the same tab pattern, every table has the same query builder and details side panel. Learn one page, know them all.
- **First-class consoles**: VM and host consoles in the browser, with fullscreen, a chrome-less dedicated tab mode and Ctrl+Alt+Del.
- **Make it yours**: light and dark color modes, five interface themes, and 21 languages.
- **Task visibility**: a Tasks tab at every level records operations, API calls and authentications with their outcomes.
- **Backup awareness everywhere**: protection status is visible from the global dashboard down to each VM, including the VMs that no job protects.
- **Side-by-side with XO 5**: both interfaces run on the same Xen Orchestra and the same data. Anything not yet in XO 6 is one clearly marked click away.

## What lives where today

XO 6 is under active development, so this table evolves with every release. As a rule of thumb: observing and operating your infrastructure day to day happens in XO 6; deep configuration still happens in XO 5.

| Area                     | In XO 6                                                                                                                                                                                                                                                                                          | Still in XO 5                                                                        |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------ |
| Navigation and search    | Tree view of all pools, hosts, VMs, with live filtering and a query builder on every major table                                                                                                                                                                                                 | Object list pages                                                                    |
| Dashboards               | Global, pool, host and VM dashboards: status, alarms, patches, resources, usage charts, backup health                                                                                                                                                                                            | Global dashboard, health view                                                        |
| VM lifecycle             | Start (including on a specific host), pause, suspend, resume, reboot, shutdown (normal and forced), duplicate, export as XVA or OVA, delete                                                                                                                                                      | Migrate, copy between pools, convert to template, import, self-service               |
| VM creation              | Full single-VM form: template, cloud-init or SSH key or ISO or PXE install, boot firmware, vTPM, Secure Boot, affinity, HA, vCPUs, RAM, VIFs, disks                                                                                                                                              | Multiple VMs at once, tags at creation                                               |
| Consoles                 | VM and host consoles: fullscreen, chrome-less dedicated tab, Ctrl+Alt+Del                                                                                                                                                                                                                        | Console clipboard (coming soon in XO 6)                                              |
| Snapshots                | List, take, revert, delete                                                                                                                                                                                                                                                                       | Snapshot detail view                                                                 |
| Networks                 | Inspect pool, host and VM networking; create networks (bonded, host internal), create and manage VIFs, traffic rules                                                                                                                                                                             | Edit existing networks, SDN controller                                               |
| Storage                  | Inspect SRs and VDIs; connect, disconnect and delete SRs; create, attach, export, delete VDIs and migrate them between SRs                                                                                                                                                                       | SR creation, advanced disk operations                                                |
| Performance stats        | Usage charts on every dashboard; a Stats tab on pools, hosts and VMs: CPU, RAM, network and load (or disk for VMs) over the last 10 minutes, 2 hours, week or year                                                                                                                               | Storage repository stats, global stats views (heatmap, visualizations)               |
| Backups                  | Create and edit VM backup, mirror and metadata jobs, health checks included; job list with run history and per-job pages; backup repositories; backup archives, with delete and health check; proxies: status, updates, edit, upgrade, delete; per-VM protection status, dashboard health panels | Restore, sequences, jobs with several schedules, proxy deployment                    |
| VMware migration (V2V)   | Migration wizard: several VMs at once, a storage repository per disk and a network per network adapter, resume from the last sync                                                                                                                                                                | VMware import form                                                                   |
| Tasks                    | Full task history at every level, last-24-hours quick view                                                                                                                                                                                                                                       | Task list                                                                            |
| Users and access         | Create and delete users, groups and roles; add users to groups; assign roles to users and groups; roles from templates, with their privileges; authentication tokens                                                                                                                             | User editing, LDAP and other auth providers, ACLs                                    |
| Settings                 | Color mode, five themes, 21 languages                                                                                                                                                                                                                                                            | Servers, plugins, licenses, everything under Settings                                |
| Pool and host operations | Connect and disconnect pools, host start, shutdown, enable, disable, PIF scan, bug-tools archive; rolling pool update from the pool Updates tab: missing patches, checks before the start, progress per host, resume or close                                                                    | Patches installed without a rolling pool update, host maintenance and evacuation, HA |

Users who are not administrators are redirected to XO 5 by default. Since XO 6.12, they can use XO 6 when `allowNonAdminUsers = true` is set in the `[xo6]` section of the `xo-server` configuration: XO 6 then shows them their own objects, and marks as restricted the actions they are not allowed to run.

## Which one should I use?

Start every session in XO 6: navigation, monitoring, consoles, task forensics and backup oversight are simply better there. When you hit an operation XO 6 does not do yet, it will either show you the action marked with an external-link icon, or you switch to XO 5 manually and come right back.

If you prefer to keep XO 5 as your default interface for now, the welcome message of XO 6 links to [the procedure to do so](../getting-started/configuration.md#using-xo-5-as-the-default-interface).
