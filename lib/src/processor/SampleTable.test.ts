import { SampleParameter } from "../SynthEvent"
import { SampleTable } from "./SampleTable"

const createTable = (presets: [bank: number, instrument: number][]) => {
  const table = new SampleTable()
  table.addSample(new Float32Array(1), 0)
  for (const [bank, instrument] of presets) {
    const parameter: SampleParameter = {
      name: `${bank}:${instrument}`,
      sampleID: 0,
      pitch: 60,
      loop: { type: "no_loop" },
      sampleStart: 0,
      sampleEnd: 1,
      sampleRate: 44100,
      amplitudeEnvelope: {
        attackTime: 0,
        holdTime: 0,
        decayTime: 0,
        sustainLevel: 1,
        releaseTime: 0,
      },
      scaleTuning: 1,
      pan: 0,
      volume: 1,
    }
    table.addSampleParameter(parameter, {
      bank,
      instrument,
      keyRange: [0, 100],
      velRange: [0, 127],
    })
  }
  return table
}

const names = (table: SampleTable, bank: number, instrument: number) =>
  table.getSamples(bank, instrument, 60, 100).map((s) => s.name)

describe("SampleTable", () => {
  it("returns the preset of the requested bank", () => {
    const table = createTable([
      [0, 5],
      [8, 5],
    ])
    expect(names(table, 8, 5)).toEqual(["8:5"])
  })

  it("substitutes the same program of another bank, bank 0 first", () => {
    const table = createTable([
      [127, 76],
      [8, 76],
      [127, 5],
      [0, 5],
      [128, 9],
    ])
    expect(names(table, 1, 5)).toEqual(["0:5"])
    expect(names(table, 0, 76)).toEqual(["8:76"])
    // drum kits are not used for melodic channels
    expect(names(table, 0, 9)).toEqual([])
  })

  it("substitutes the standard kit for a missing drum kit", () => {
    const table = createTable([
      [128, 0],
      [0, 1],
    ])
    expect(names(table, 128, 1)).toEqual(["128:0"])
  })

  it("does not substitute a preset which has no sample for the key", () => {
    const table = createTable([
      [0, 5],
      [8, 5],
    ])
    expect(table.getSamples(0, 5, 110, 100)).toEqual([])
  })
})
