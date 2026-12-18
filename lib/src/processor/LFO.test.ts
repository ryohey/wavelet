import { LFO } from "./LFO"

describe("LFO", () => {
  it("outputs a triangle wave after the delay", () => {
    const lfo = new LFO()
    const values: number[] = []
    // delay 0.5 sec, 1 Hz, sampled every 0.125 sec
    for (let i = 0; i < 13; i++) {
      values.push(lfo.advance(0.125, 0.5, 1))
    }
    expect(values.map((v) => Math.round(v * 100) / 100)).toEqual([
      0, 0, 0, 0, 0, 0.5, 1, 0.5, 0, -0.5, -1, -0.5, 0,
    ])
  })
})
