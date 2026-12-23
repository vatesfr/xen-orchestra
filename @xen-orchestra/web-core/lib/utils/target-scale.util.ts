export type TargetScale = number | { x: number; y: number }

export function toCssTargetScale(targetScale: TargetScale) {
  if (typeof targetScale === 'number') {
    return `scale(${targetScale})`
  }

  return `scale(${targetScale.x}, ${targetScale.y})`
}
