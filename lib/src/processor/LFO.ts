// Low frequency oscillator of SoundFont 2.04.
// It outputs a triangle wave from -1 to 1 which starts at 0 and rises first,
// after the delay time has elapsed.
export class LFO {
  private elapsed = 0
  // 0 to 1
  private phase = 0

  reset() {
    this.elapsed = 0
    this.phase = 0
  }

  // Returns the current value and advances the time by `duration` seconds.
  advance(duration: number, delay: number, frequency: number): number {
    const value = this.elapsed < delay ? 0 : triangle(this.phase)

    const start = this.elapsed
    this.elapsed += duration
    if (this.elapsed > delay) {
      const running = this.elapsed - Math.max(start, delay)
      this.phase = (this.phase + running * frequency) % 1
    }
    return value
  }
}

const triangle = (phase: number) => {
  if (phase < 0.25) {
    return phase * 4
  }
  if (phase < 0.75) {
    return 2 - phase * 4
  }
  return phase * 4 - 4
}
