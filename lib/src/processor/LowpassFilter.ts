// Two-pole resonant lowpass filter of SoundFont 2.04 (initialFilterFc, initialFilterQ).
// The resonance is given as the height of the peak at the cutoff frequency above the
// response without resonance, which is 3 dB down there. The whole output is lowered
// by half of the resonance so that a high resonance does not make the sound much louder.
export class LowpassFilter {
  private b0 = 1
  private b1 = 0
  private b2 = 0
  private a1 = 0
  private a2 = 0
  // transposed direct form II state
  private z1 = 0
  private z2 = 0
  private _isBypassed = true
  // the latest input while bypassed, used to start filtering without a click
  private lastInput = 0

  constructor(private readonly sampleRate: number) {}

  get isBypassed() {
    return this._isBypassed
  }

  // cutoff: Hz, resonance: dB
  setParameters(cutoff: number, resonance: number) {
    const nyquistLimit = this.sampleRate * 0.45
    if (cutoff >= nyquistLimit && resonance <= 0) {
      // The filter is effectively transparent.
      this._isBypassed = true
      return
    }

    const fc = Math.min(nyquistLimit, Math.max(5, cutoff))
    const peak = Math.pow(10, Math.max(0, resonance) / 20)
    // The gain at the cutoff frequency equals q for this design.
    // q = 1 / sqrt(2) has no peak.
    const q = peak * Math.SQRT1_2
    const gain = 1 / Math.sqrt(peak)
    const w0 = (2 * Math.PI * fc) / this.sampleRate
    const cos = Math.cos(w0)
    const alpha = Math.sin(w0) / (2 * q)
    const a0 = 1 + alpha

    this.b1 = (gain * (1 - cos)) / a0
    this.b0 = this.b1 / 2
    this.b2 = this.b0
    this.a1 = (-2 * cos) / a0
    this.a2 = (1 - alpha) / a0

    if (this._isBypassed) {
      // Start from the steady state for the latest input so that the output
      // continues smoothly from the unfiltered signal.
      const x = this.lastInput
      this.z1 = x * (1 - this.b0)
      this.z2 = x * (this.b2 - this.a2)
      this._isBypassed = false
    }
  }

  process(input: number): number {
    if (this._isBypassed) {
      this.lastInput = input
      return input
    }
    const output = this.b0 * input + this.z1
    this.z1 = this.b1 * input - this.a1 * output + this.z2
    this.z2 = this.b2 * input - this.a2 * output
    return output
  }

  reset() {
    this.z1 = 0
    this.z2 = 0
    this.lastInput = 0
    this._isBypassed = true
  }
}
