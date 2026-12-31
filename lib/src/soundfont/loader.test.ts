import { SampleParameterEvent } from "../SynthEvent"
import { createSoundFont, sineWave, TestSample } from "../test/createSoundFont"
import { generatorIndex } from "./generator"
import { getSampleEventsFromSoundFont } from "./loader"
import { DefaultModulators, modulatorSource } from "./modulator"

const sample: TestSample = {
  name: "sine",
  data: sineWave(1000, 100),
  loopStart: 100,
  loopEnd: 900,
  sampleRate: 44100,
  originalPitch: 60,
  pitchCorrection: 0,
}

const getParameters = (data: Uint8Array) =>
  getSampleEventsFromSoundFont(data)
    .map(({ event }) => event)
    .filter((e): e is SampleParameterEvent => e.type === "sampleParameter")

describe("getSampleEventsFromSoundFont", () => {
  it("adds preset generators to instrument generators", () => {
    const sf2 = createSoundFont({
      presets: [
        {
          name: "piano",
          preset: 0,
          bank: 0,
          zones: [
            {
              generators: [
                ["initialFilterFc", -1000],
                ["initialAttenuation", 30],
                // instrument-only generators are ignored at the preset level
                ["sampleModes", 1],
                ["overridingRootKey", 10],
                ["instrument", 0],
              ],
            },
          ],
        },
      ],
      instruments: [
        {
          name: "inst",
          zones: [
            {
              generators: [
                ["initialFilterFc", 9000],
                ["initialFilterQ", 100],
                ["attackModEnv", -1200],
                ["modEnvToFilterFc", 2400],
                ["initialAttenuation", 50],
                ["sampleID", 0],
              ],
            },
          ],
        },
      ],
      samples: [sample],
    })

    const [{ parameter }] = getParameters(sf2)
    const gens = parameter.generators!
    expect(gens.initialFilterFc).toBe(8000)
    expect(gens.initialFilterQ).toBe(100)
    expect(gens.attackModEnv).toBe(-1200)
    expect(gens.modEnvToFilterFc).toBe(2400)
    expect(gens.initialAttenuation).toBe(80)
    // 0.04 dB per unit
    expect(20 * Math.log10(parameter.volume)).toBeCloseTo(-3.2)
    expect(gens.sampleModes).toBe(0)
    expect(parameter.loop.type).toBe("no_loop")
    expect(parameter.rootKey).toBe(60)
    // spec defaults which differ from sf2parser's defaults
    expect(gens.delayVibLFO).toBe(-12000)
    expect(gens.delayModLFO).toBe(-12000)
  })

  it("uses the global zones and intersects the key ranges", () => {
    const sf2 = createSoundFont({
      presets: [
        {
          name: "preset",
          preset: 1,
          bank: 0,
          zones: [
            // global zone
            { generators: [["coarseTune", 2]] },
            {
              generators: [
                ["keyRange", [40, 80]],
                ["instrument", 0],
              ],
            },
          ],
        },
      ],
      instruments: [
        {
          name: "inst",
          zones: [
            // global zone
            {
              generators: [
                ["releaseVolEnv", 1200],
                ["exclusiveClass", 3],
              ],
            },
            {
              generators: [
                ["keyRange", [0, 50]],
                ["sampleID", 0],
              ],
            },
            {
              generators: [
                ["keyRange", [51, 127]],
                ["releaseVolEnv", 0],
                ["sampleID", 0],
              ],
            },
            {
              // out of the preset key range
              generators: [
                ["keyRange", [100, 127]],
                ["sampleID", 0],
              ],
            },
          ],
        },
      ],
      samples: [sample],
    })

    const parameters = getParameters(sf2)
    expect(parameters.map((p) => p.range.keyRange)).toEqual([
      [40, 50],
      [51, 80],
    ])
    expect(
      parameters.map((p) => p.parameter.generators!.releaseVolEnv)
    ).toEqual([1200, 0])
    expect(parameters.map((p) => p.parameter.generators!.coarseTune)).toEqual([
      2, 2,
    ])
    expect(parameters[0].parameter.exclusiveClass).toBe(3)
  })

  it("applies the default modulators and overrides identical ones", () => {
    const cc1ToVibrato = {
      source: modulatorSource({ index: 1, isCC: true }),
      destination: generatorIndex.vibLfoToPitch,
      amount: 100,
      amountSource: 0,
      transform: 0,
    }
    const cc74ToFilter = {
      source: modulatorSource({ index: 74, isCC: true, bipolar: true }),
      destination: generatorIndex.initialFilterFc,
      amount: 1200,
      amountSource: 0,
      transform: 0,
    }
    const sf2 = createSoundFont({
      presets: [
        {
          name: "preset",
          preset: 0,
          bank: 0,
          zones: [
            { generators: [["instrument", 0]], modulators: [cc74ToFilter] },
          ],
        },
      ],
      instruments: [
        {
          name: "inst",
          zones: [
            {
              generators: [["sampleID", 0]],
              modulators: [cc1ToVibrato],
            },
          ],
        },
      ],
      samples: [sample],
    })

    const [{ parameter }] = getParameters(sf2)
    const modulators = parameter.modulators!
    expect(modulators).toHaveLength(DefaultModulators.length + 1)
    const vibrato = modulators.filter(
      (m) =>
        m.destination === generatorIndex.vibLfoToPitch &&
        m.source === cc1ToVibrato.source
    )
    expect(vibrato).toEqual([cc1ToVibrato])
    expect(modulators[modulators.length - 1]).toEqual(cc74ToFilter)
  })

  it("handles the sample offsets", () => {
    const sf2 = createSoundFont({
      presets: [
        {
          name: "preset",
          preset: 0,
          bank: 0,
          zones: [{ generators: [["instrument", 0]] }],
        },
      ],
      instruments: [
        {
          name: "inst",
          zones: [
            {
              generators: [
                ["startAddrsOffset", 10],
                ["endAddrsOffset", -20],
                ["startloopAddrsOffset", 5],
                ["sampleModes", 1],
                ["sampleID", 0],
              ],
            },
          ],
        },
      ],
      samples: [sample],
    })

    const [{ parameter }] = getParameters(sf2)
    expect(parameter.sampleStart).toBe(10)
    expect(parameter.sampleEnd).toBe(980)
    expect(parameter.loop).toEqual({
      type: "loop_continuous",
      start: 105,
      end: 900,
    })
  })

  it("scales the sample offsets of upsampled samples", () => {
    const sf2 = createSoundFont({
      presets: [
        {
          name: "preset",
          preset: 0,
          bank: 0,
          zones: [{ generators: [["instrument", 0]] }],
        },
      ],
      instruments: [
        {
          name: "inst",
          zones: [
            {
              generators: [
                ["startAddrsOffset", 10],
                ["endAddrsOffset", -20],
                ["startloopAddrsOffset", 5],
                ["endloopAddrsOffset", -5],
                ["sampleModes", 1],
                ["sampleID", 0],
              ],
            },
          ],
        },
      ],
      // the parser upsamples this to 24000 Hz
      samples: [{ ...sample, sampleRate: 6000 }],
    })

    const [{ parameter }] = getParameters(sf2)
    expect(parameter.sampleRate).toBe(24000)
    expect(parameter.sampleStart).toBe(40)
    expect(parameter.sampleEnd).toBe(3920)
    expect(parameter.loop).toEqual({
      type: "loop_continuous",
      start: 420,
      end: 3580,
    })
  })
})
