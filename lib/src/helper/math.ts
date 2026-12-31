/**
 * This is a custom implementation of Math.max to prevent call stack size exceeded error
 *   when using Math.max(...arr).
 */
export function max(arr: number[]): number | undefined {
  if (arr.length === 0) {
    return undefined
  }
  let max = arr[0]
  for (let i = 1; i < arr.length; i++) {
    if (arr[i] > max) {
      max = arr[i]
    }
  }
  return max
}

// Log of the curve range: 96 dB expressed as a 0..1 value of 20 * log10 / 96
const curveScale = 40 / 96

/**
 * Concave and convex curves of the SoundFont spec. x is 0 to 1
 */
export const concave = (x: number): number =>
  x >= 1 ? 1 : Math.min(1, Math.max(0, -curveScale * Math.log10(1 - x)))

export const convex = (x: number): number =>
  x <= 0 ? 0 : Math.min(1, Math.max(0, 1 + curveScale * Math.log10(x)))
