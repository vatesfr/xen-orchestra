<!-- DO NOT EDIT MANUALLY, THIS FILE HAS BEEN GENERATED -->

# xo-server-package-manager

> XO Server plugin for managing the system packages (apt) of the Debian-based server running XO

## Usage

Lists and upgrades the packages of the server running XO, on any Debian-based system (apt only, XOA or not: loading
the plugin fails with an explicit error elsewhere). Once loaded, the following REST routes are available to
administrators:

| Route                                                           | Description                                                                                                    |
| --------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| `GET /rest/v0/plugins/package-manager/updates`                  | Upgradable packages (from the local indexes), their download size, reboot flag and packages, last refresh time |
| `POST /rest/v0/plugins/package-manager/updates/actions/refresh` | `apt-get update`                                                                                               |
| `POST /rest/v0/plugins/package-manager/updates/actions/plan`    | What the upgrade would do (packages, download size, disk space) and the pre-checks, changes nothing            |
| `POST /rest/v0/plugins/package-manager/updates/actions/upgrade` | Upgrade the packages, returns a task                                                                           |
| `POST /rest/v0/plugins/package-manager/actions/reboot`          | Reboot the server, refused with a 409 while a package operation is in progress                                 |

`plan` and `upgrade` take a JSON body: `packages`, the names to upgrade (all upgradable packages when omitted), and for
`upgrade` `reboot`, to reboot the server right after the upgrade if a package requires it (the task ends first).

The pre-checks of the plan are reported, not enforced: XO tasks still running (a reboot would interrupt them), the
package lock held by another apt or dpkg, an installation interrupted earlier (`dpkg --audit`), and the free disk
space against the download and installation sizes.

Upgrades never prompt: a configuration file which has been modified locally is kept as is, and the version shipped by
the package is written next to it with a `.dpkg-dist` suffix, to be merged by hand.

The full apt output is in `/var/log/apt/term.log`.

## Contributions

Contributions are _very_ welcomed, either on the documentation or on
the code.

You may:

- report any [issue](https://github.com/vatesfr/xen-orchestra/issues)
  you've encountered;
- fork and create a pull request.

## License

[AGPL-3.0-or-later](https://spdx.org/licenses/AGPL-3.0-or-later) © [Vates SAS](https://vates.fr)
