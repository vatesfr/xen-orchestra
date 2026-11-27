export type ApplianceUpgradePhase = 'snapshot' | 'upgrade'

export type ApplianceUpgrade = {
  phase: ApplianceUpgradePhase
  // undefined until the upgrade task is known
  start?: number
}
