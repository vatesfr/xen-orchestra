import type { AppliancePackage } from '@/modules/appliance/types/appliance-package.type.ts'

export function isAppliancePackageOutdated(appliancePackage: AppliancePackage) {
  return appliancePackage.installedVersion !== appliancePackage.availableVersion
}
