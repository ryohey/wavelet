import { LowpassFilter } from "./LowpassFilter"

const sampleRate = 44100

// Returns the gain of the steady-state response to a sine wave
const measureGain = (filter: LowpassFilter, frequency: number) => {
  let peak = 0
  const length = sampleRate
  for (let i = 0; i < length; i++) {
    const output = filter.process(
      Math.sin((2 * Math.PI * frequency * i) / sampleRate)
    )
    if (i > length / 2) {
      peak = Math.max(peak, Math.abs(output))
    }
  }
  return peak
}

describe("LowpassFilter", () => {
  it("is bypassed when the cutoff is close to the Nyquist frequency", () => {
    const filter = new LowpassFilter(sampleRate)
    filter.setParameters(20000, 0)
    expect(filter.isBypassed).toBe(true)
    expect(filter.process(0.3)).toBe(0.3)
  })

  it("passes low frequencies and cuts high frequencies by 12 dB/oct", () => {
    const filter = new LowpassFilter(sampleRate)
    filter.setParameters(1000, 0)
    expect(measureGain(filter, 100)).toBeCloseTo(1, 1)
    filter.reset()
    filter.setParameters(1000, 0)
    const gain4k = measureGain(filter, 4000)
    filter.reset()
    filter.setParameters(1000, 0)
    const gain8k = measureGain(filter, 8000)
    // about -24 dB at 2 octaves above the cutoff, and 12 dB more per octave
    expect(20 * Math.log10(gain4k)).toBeLessThan(-20)
    expect(20 * Math.log10(gain4k / gain8k)).toBeGreaterThan(10)
  })

  it("has a resonance peak of the given height at the cutoff", () => {
    const filter = new LowpassFilter(sampleRate)
    filter.setParameters(1000, 12)
    expect(20 * Math.log10(measureGain(filter, 1000))).toBeCloseTo(12, 0)
  })

  it("starts filtering without a jump from the bypassed state", () => {
    const filter = new LowpassFilter(sampleRate)
    filter.setParameters(20000, 0)
    filter.process(0.5)
    filter.setParameters(500, 0)
    expect(filter.process(0.5)).toBeCloseTo(0.5)
  })
})
