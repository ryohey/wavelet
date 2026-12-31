// SoundFont 2.04 generator definitions (section 8.1)

// Generator names indexed by the generator operator number defined in the spec.
// Unused / reserved operators are `undefined`.
export const GeneratorNames = [
  "startAddrsOffset", // 0
  "endAddrsOffset", // 1
  "startloopAddrsOffset", // 2
  "endloopAddrsOffset", // 3
  "startAddrsCoarseOffset", // 4
  "modLfoToPitch", // 5
  "vibLfoToPitch", // 6
  "modEnvToPitch", // 7
  "initialFilterFc", // 8
  "initialFilterQ", // 9
  "modLfoToFilterFc", // 10
  "modEnvToFilterFc", // 11
  "endAddrsCoarseOffset", // 12
  "modLfoToVolume", // 13
  undefined, // 14 unused1
  "chorusEffectsSend", // 15
  "reverbEffectsSend", // 16
  "pan", // 17
  undefined, // 18 unused2
  undefined, // 19 unused3
  undefined, // 20 unused4
  "delayModLFO", // 21
  "freqModLFO", // 22
  "delayVibLFO", // 23
  "freqVibLFO", // 24
  "delayModEnv", // 25
  "attackModEnv", // 26
  "holdModEnv", // 27
  "decayModEnv", // 28
  "sustainModEnv", // 29
  "releaseModEnv", // 30
  "keynumToModEnvHold", // 31
  "keynumToModEnvDecay", // 32
  "delayVolEnv", // 33
  "attackVolEnv", // 34
  "holdVolEnv", // 35
  "decayVolEnv", // 36
  "sustainVolEnv", // 37
  "releaseVolEnv", // 38
  "keynumToVolEnvHold", // 39
  "keynumToVolEnvDecay", // 40
  "instrument", // 41
  undefined, // 42 reserved1
  "keyRange", // 43
  "velRange", // 44
  "startloopAddrsCoarseOffset", // 45
  "keynum", // 46
  "velocity", // 47
  "initialAttenuation", // 48
  undefined, // 49 reserved2
  "endloopAddrsCoarseOffset", // 50
  "coarseTune", // 51
  "fineTune", // 52
  "sampleID", // 53
  "sampleModes", // 54
  undefined, // 55 reserved3
  "scaleTuning", // 56
  "exclusiveClass", // 57
  "overridingRootKey", // 58
] as const

export type GeneratorName = Exclude<(typeof GeneratorNames)[number], undefined>

export const GeneratorCount = GeneratorNames.length

export const generatorIndex = (() => {
  const table = {} as Record<GeneratorName, number>
  GeneratorNames.forEach((name, i) => {
    if (name !== undefined) {
      table[name] = i
    }
  })
  return table
})()

// Numeric generator values. keyRange / velRange are handled separately as ranges.
export type GeneratorValues = Partial<
  Record<Exclude<GeneratorName, "keyRange" | "velRange">, number>
>

// Default values defined in section 8.1.3.
// keynum, velocity and overridingRootKey default to -1 which means "not used".
export const DefaultGeneratorValues: Required<GeneratorValues> = {
  startAddrsOffset: 0,
  endAddrsOffset: 0,
  startloopAddrsOffset: 0,
  endloopAddrsOffset: 0,
  startAddrsCoarseOffset: 0,
  modLfoToPitch: 0,
  vibLfoToPitch: 0,
  modEnvToPitch: 0,
  initialFilterFc: 13500,
  initialFilterQ: 0,
  modLfoToFilterFc: 0,
  modEnvToFilterFc: 0,
  endAddrsCoarseOffset: 0,
  modLfoToVolume: 0,
  chorusEffectsSend: 0,
  reverbEffectsSend: 0,
  pan: 0,
  delayModLFO: -12000,
  freqModLFO: 0,
  delayVibLFO: -12000,
  freqVibLFO: 0,
  delayModEnv: -12000,
  attackModEnv: -12000,
  holdModEnv: -12000,
  decayModEnv: -12000,
  sustainModEnv: 0,
  releaseModEnv: -12000,
  keynumToModEnvHold: 0,
  keynumToModEnvDecay: 0,
  delayVolEnv: -12000,
  attackVolEnv: -12000,
  holdVolEnv: -12000,
  decayVolEnv: -12000,
  sustainVolEnv: 0,
  releaseVolEnv: -12000,
  keynumToVolEnvHold: 0,
  keynumToVolEnvDecay: 0,
  instrument: -1,
  startloopAddrsCoarseOffset: 0,
  keynum: -1,
  velocity: -1,
  initialAttenuation: 0,
  endloopAddrsCoarseOffset: 0,
  coarseTune: 0,
  fineTune: 0,
  sampleID: -1,
  sampleModes: 0,
  scaleTuning: 100,
  exclusiveClass: 0,
  overridingRootKey: -1,
}

// Generators which must be ignored when they appear in a preset zone (section 8.1.2).
// They are only meaningful at the instrument level.
export const InstrumentOnlyGenerators: ReadonlySet<GeneratorName> = new Set([
  "startAddrsOffset",
  "endAddrsOffset",
  "startloopAddrsOffset",
  "endloopAddrsOffset",
  "startAddrsCoarseOffset",
  "endAddrsCoarseOffset",
  "startloopAddrsCoarseOffset",
  "endloopAddrsCoarseOffset",
  "keynum",
  "velocity",
  "sampleModes",
  "exclusiveClass",
  "overridingRootKey",
] satisfies GeneratorName[])

// Generators that are not added from the preset level because they are
// terminal generators or ranges.
export const NonAdditiveGenerators: ReadonlySet<GeneratorName> = new Set([
  "instrument",
  "sampleID",
  "keyRange",
  "velRange",
] satisfies GeneratorName[])

// Valid ranges of generators which are clamped after the preset values are added.
// (section 8.1.3, "Min" and "Max" columns)
export const GeneratorLimits: Partial<
  Record<GeneratorName, readonly [number, number]>
> = {
  modLfoToPitch: [-12000, 12000],
  vibLfoToPitch: [-12000, 12000],
  modEnvToPitch: [-12000, 12000],
  initialFilterFc: [1500, 13500],
  initialFilterQ: [0, 960],
  modLfoToFilterFc: [-12000, 12000],
  modEnvToFilterFc: [-12000, 12000],
  modLfoToVolume: [-960, 960],
  chorusEffectsSend: [0, 1000],
  reverbEffectsSend: [0, 1000],
  pan: [-500, 500],
  delayModLFO: [-12000, 5000],
  freqModLFO: [-16000, 4500],
  delayVibLFO: [-12000, 5000],
  freqVibLFO: [-16000, 4500],
  delayModEnv: [-12000, 5000],
  attackModEnv: [-12000, 8000],
  holdModEnv: [-12000, 5000],
  decayModEnv: [-12000, 8000],
  sustainModEnv: [0, 1000],
  releaseModEnv: [-12000, 8000],
  keynumToModEnvHold: [-1200, 1200],
  keynumToModEnvDecay: [-1200, 1200],
  delayVolEnv: [-12000, 5000],
  attackVolEnv: [-12000, 8000],
  holdVolEnv: [-12000, 5000],
  decayVolEnv: [-12000, 8000],
  sustainVolEnv: [0, 1440],
  releaseVolEnv: [-12000, 8000],
  keynumToVolEnvHold: [-1200, 1200],
  keynumToVolEnvDecay: [-1200, 1200],
  initialAttenuation: [0, 1440],
  coarseTune: [-120, 120],
  fineTune: [-99, 99],
  scaleTuning: [0, 1200],
}

// The E-mu sound cards SoundFont was designed for apply only 40% of
// initialAttenuation in generators (0.04 dB per unit, not the 0.1 dB of the spec).
// SoundFonts are balanced for that by ear, and other synthesizers follow it too.
// The outputs of modulators to initialAttenuation are true centibels.
export const AttenuationGeneratorScale = 0.4

export const clampGenerator = (name: GeneratorName, value: number) => {
  const limit = GeneratorLimits[name]
  if (limit === undefined) {
    return value
  }
  return Math.min(limit[1], Math.max(limit[0], value))
}
