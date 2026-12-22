export default {
  export: true, // can export the content ( full or file by file )
  read: true, // can read the metadata of an archive
  mount: true, // can mount the archive for file level restore
  'health-check': true, // can run a health check using a backup archive
  restore: {
    vm: true, // can restore a VM backup archive as a new VM
    'xo-config': true, // can import the XO configuration of an archive: it rewrites the users, so it gives administrator access
    'pool-metadata': true, // can restore the metadata of an archive on any pool: it overwrites the database of the pool
  },
  delete: true,
}
