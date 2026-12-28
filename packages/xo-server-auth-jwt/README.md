# xo-server-auth-jwt

Accepts a signed OpenID Connect access token as XO credentials. Meant for a front portal (XO Director) that keeps
the browser session itself and relays the user's own token to XO in `Authorization: Bearer <token>`, for the REST
API and the console websocket.

- Verifies signature (JWKS of the issuer), issuer, audience and expiration.
- Creates or updates the XO user (`jwt:<issuer>` provider, identified by `sub`, name prefixed per issuer so it can never be merged into a local XO account) and mirrors its groups from the
  token, prefixed per issuer so two issuers never share an XO group.
- Returns the token expiration so the XO session never outlives the token.
- Always refuses an XO administrator.

Each issuer is configured with `issuer`, `audience`, optional `jwksUri` (discovered otherwise), `usernameClaim`,
`groupsClaim` and `groupPrefix`.
