export function getUsageRatio(used: number, total: number) {
  return total === 0 ? 0 : used / total
}
