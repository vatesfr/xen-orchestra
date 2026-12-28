// All settings come from the environment (see deploy/director.env.example)

function env(name, fallback) {
  const value = process.env[name] ?? fallback
  if (value === undefined) {
    throw new Error(`missing environment variable ${name}`)
  }
  return value
}

export const config = {
  port: Number(env('DIRECTOR_PORT', '3000')),
  publicUrl: env('DIRECTOR_PUBLIC_URL'), // e.g. http://192.168.1.181:3000
  portalDir: env('DIRECTOR_PORTAL_DIR', ''), // built portal served at /, optional

  oidc: {
    issuer: env('OIDC_ISSUER'),
    clientId: env('OIDC_CLIENT_ID'),
    clientSecret: env('OIDC_CLIENT_SECRET'),
  },

  xo: {
    url: env('XO_URL').replace(/\/$/, ''), // e.g. http://192.168.1.8
    // read-only service account: tier tags on SRs, group names, never VMs
    serviceUser: env('XO_SERVICE_USER'),
    servicePassword: env('XO_SERVICE_PASSWORD'),
    metricsSecret: env('XO_METRICS_SECRET'),
  },

  databaseUrl: env('DATABASE_URL'),
  collectIntervalSeconds: Number(env('COLLECT_INTERVAL_SECONDS', '300')),
  // a gap in collection is filled with the last known state, at most this long (périmètre v1 §7.5)
  maxGapSeconds: Number(env('MAX_GAP_SECONDS', '900')),
  // prefix the XO plugin puts in front of the groups of this issuer
  groupPrefix: env('XO_GROUP_PREFIX', ''),
}
