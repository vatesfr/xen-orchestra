export default {
  'allow-vif': true,
  create: true,
  delete: true,
  read: true,
  update: {
    tags: true,
    other_config: true,
    automatic: true,
    defaultIsLocked: true,
    insecureNbd: true,
    MTU: true,
    name_description: true,
    name_label: true,
    nbd: true,
  },
}
