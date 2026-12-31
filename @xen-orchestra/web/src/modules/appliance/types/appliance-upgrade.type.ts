export type ApplianceUpgradePhase = 'snapshot' | 'upgrade'

export type ApplianceUpgrade = {
  phase: ApplianceUpgradePhase
  start?: number
}
