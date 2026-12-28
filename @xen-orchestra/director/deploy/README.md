# XO Director PoC deployment

Lab only: plain HTTP, development passwords.

1. Copy this folder to the host, with `server/` (the Director service) and `portal/` (the built portal, optional).
2. `cp director.env.example director.env` and fill the XO service account password and the OpenMetrics secret.
3. `DIRECTOR_HOST=http://<host ip> docker compose up -d`

The realm `director` is imported at the first start: client `director`, groups `/helios/production`,
`/helios/staging`, `/helios/org-admins`, `/nova/lab`, users `camille.martin`, `leo.bernard`, `nora.petit`,
`sam.dubois` (password `helios-demo-2026`). Access tokens carry the groups (full path), `sub`,
`preferred_username`, `email` and the audience `xen-orchestra` expected by `xo-server-auth-jwt`.

The realm also has `provider.admin`, member of `/director/admins`: the provider administrators of Director
(Catalogue page). XO setup: see `xo-setup.md`.
