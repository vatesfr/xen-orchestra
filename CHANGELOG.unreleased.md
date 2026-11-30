> This file contains all changes that have not been released yet.
>
> Keep in mind the changelog is addressed to **users** and should be
> understandable by them.

### Security

- [Auth/LDAP] Prevent signing in with an empty or null password on directories that accept unauthenticated binds (e.g. Active Directory)
- [REST API] Add CSRF protection
- Cookies set by xo-server now default to `SameSite=Lax`, overridable with `[http.cookie] sameSite` in the xo-server configuration

### Enhancements

> Users must be able to say: "Nice enhancement, I'm eager to test it"

- [i18n] Update Czech, Danish, Dutch, German, Korean, Portuguese, Portuguese (Brasil), Slovak, Spanish, Swedish and Turkish translations (PR [#10680](https://github.com/vatesfr/xen-orchestra/pull/10680))
- [VDI] Disks of running VMs can be resized when XAPI supports online resize (PR [#10845](https://github.com/vatesfr/xen-orchestra/pull/10845))

### Bug fixes

> Users must be able to say: "I had this issue, happy to know it's fixed"

- [Tasks] Fix XO 6 freezes caused by the "My tasks" sidebar (PR [#10935](https://github.com/vatesfr/xen-orchestra/pull/10935))
- [REST API] Fix Basic authentication when the password contains a colon, contribution by [@pcbeingused333](https://github.com/pcbeingused333) [#10782](https://github.com/vatesfr/xen-orchestra/issues/10782) (PR [#10801](https://github.com/vatesfr/xen-orchestra/pull/10801))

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
- @xen-orchestra/rest-api patch
- @xen-orchestra/web patch
- @xen-orchestra/web-core minor
- @xen-orchestra/xapi minor
- xo-server patch
- xo-server-auth-ldap patch

<!--packages-end-->
