export default {
  'add-host': true,
  create: {
    network: true,
    vm: true,
  },
  'emergency-shutdown': true,
  read: true,
  /**
   * Overwrites the database of the pool with the one saved in a pool metadata backup archive.
   */
  'restore-metadata': true,
  'rolling-reboot': true,
  'rolling-update': true,
  update: {
    tags: true,
  },
}
