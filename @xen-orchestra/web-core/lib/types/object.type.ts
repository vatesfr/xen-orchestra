export type ObjectType = 'vm' | 'host' | 'proxy' | 'kubernetes-cluster' | 'kubernetes-node'

export type VmActions = 'reboot' | 'shutdown' | 'force-reboot' | 'force-shutdown'
export type HostActions =
  | 'enable'
  | 'disable'
  | 'shutdown'
  | 'start'
  | 'forget'
  | 'disable-and-evacuate-vms'
  | 'reboot'
  | 'force-reboot'
  | 'smart-reboot'
  | 'restart-toolstack'
  | 'detach'
  | 'emergency-shutdown'
  | 'enable-ssh'
  | 'disable-ssh'
export type ProxyActions = 'upgrade' | 'force-upgrade' | 'upgrade-anyway'

export type KubernetesClusterActions = 'pause-reconciliation'

export type KubernetesNodeActions = 'pause-reconciliation'

export type VmBlockedOperations =
  | 'clean_shutdown'
  | 'hard_shutdown'
  | 'pause'
  | 'clean_reboot'
  | 'hard_reboot'
  | 'suspend'
  | 'destroy'
  | 'migrate_send'

export type ActionsByObject = {
  vm: VmActions
  host: HostActions
  proxy: ProxyActions
  'kubernetes-cluster': KubernetesClusterActions
  'kubernetes-node': KubernetesNodeActions
}
