// SoundFont 2.04 modulators (section 8.2)

import { generatorIndex } from "./generator"

export interface Modulator {
  // SFModulator source enumerator (16 bit)
  source: number
  // generator operator number of the destination
  destination: number
  // signed amount
  amount: number
  // SFModulator enumerator which scales the amount
  amountSource: number
  // SFTransform: 0 = linear, 2 = absolute value
  transform: number
}

// General controller palette (section 8.2.1, CC flag = 0)
export const ModulatorSourceIndex = {
  noController: 0,
  noteOnVelocity: 2,
  noteOnKeyNumber: 3,
  polyPressure: 10,
  channelPressure: 13,
  pitchWheel: 14,
  pitchWheelSensitivity: 16,
  link: 127,
} as const

export const ModulatorCurve = {
  linear: 0,
  concave: 1,
  convex: 2,
  switch: 3,
} as const

export interface ModulatorSourceOptions {
  index: number
  isCC?: boolean
  negative?: boolean
  bipolar?: boolean
  curve?: number
}

export const modulatorSource = ({
  index,
  isCC = false,
  negative = false,
  bipolar = false,
  curve = ModulatorCurve.linear,
}: ModulatorSourceOptions) =>
  (index & 0x7f) |
  (isCC ? 1 << 7 : 0) |
  (negative ? 1 << 8 : 0) |
  (bipolar ? 1 << 9 : 0) |
  ((curve & 0x3f) << 10)

const cc = (index: number, options: Omit<ModulatorSourceOptions, "index">) =>
  modulatorSource({ index, isCC: true, ...options })

// Default modulators (section 8.4)
export const DefaultModulators: readonly Modulator[] = [
  // 8.4.1 MIDI Note-On Velocity to Initial Attenuation
  {
    source: modulatorSource({
      index: ModulatorSourceIndex.noteOnVelocity,
      negative: true,
      curve: ModulatorCurve.concave,
    }),
    destination: generatorIndex.initialAttenuation,
    amount: 960,
    amountSource: 0,
    transform: 0,
  },
  // 8.4.2 MIDI Note-On Velocity to Filter Cutoff is left out on purpose.
  // Its definition differs between the versions of the spec (2.01 has a secondary
  // source), so SoundFonts that turn off the 2.01 one would still be darkened by
  // the 2.04 one. Other SoundFont synthesizers do not apply it either.
  // 8.4.3 MIDI Channel Pressure to Vibrato LFO Pitch Depth
  {
    source: modulatorSource({ index: ModulatorSourceIndex.channelPressure }),
    destination: generatorIndex.vibLfoToPitch,
    amount: 50,
    amountSource: 0,
    transform: 0,
  },
  // 8.4.4 MIDI Continuous Controller 1 to Vibrato LFO Pitch Depth
  {
    source: cc(1, {}),
    destination: generatorIndex.vibLfoToPitch,
    amount: 50,
    amountSource: 0,
    transform: 0,
  },
  // 8.4.5 MIDI Continuous Controller 7 to Initial Attenuation
  {
    source: cc(7, { negative: true, curve: ModulatorCurve.concave }),
    destination: generatorIndex.initialAttenuation,
    amount: 960,
    amountSource: 0,
    transform: 0,
  },
  // 8.4.6 MIDI Continuous Controller 10 to Pan Position
  // The spec lists 1000 as the amount, but a bipolar source already spans -1 to 1,
  // which would reach the hard left/right (-500/500) at CC values 32 and 96.
  // 500 is used so that CC 0 to 127 covers the whole pan range, as other
  // SoundFont synthesizers do.
  {
    source: cc(10, { bipolar: true }),
    destination: generatorIndex.pan,
    amount: 500,
    amountSource: 0,
    transform: 0,
  },
  // 8.4.7 MIDI Continuous Controller 11 to Initial Attenuation
  {
    source: cc(11, { negative: true, curve: ModulatorCurve.concave }),
    destination: generatorIndex.initialAttenuation,
    amount: 960,
    amountSource: 0,
    transform: 0,
  },
  // 8.4.8 MIDI Continuous Controller 91 to Reverb Effects Send
  {
    source: cc(91, {}),
    destination: generatorIndex.reverbEffectsSend,
    amount: 200,
    amountSource: 0,
    transform: 0,
  },
  // 8.4.9 MIDI Continuous Controller 93 to Chorus Effects Send
  {
    source: cc(93, {}),
    destination: generatorIndex.chorusEffectsSend,
    amount: 200,
    amountSource: 0,
    transform: 0,
  },
  // 8.4.10 MIDI Pitch Wheel to Initial Pitch Controlled by MIDI Pitch Wheel Sensitivity
  {
    source: modulatorSource({
      index: ModulatorSourceIndex.pitchWheel,
      bipolar: true,
    }),
    destination: generatorIndex.fineTune,
    amount: 12700,
    amountSource: modulatorSource({
      index: ModulatorSourceIndex.pitchWheelSensitivity,
    }),
    transform: 0,
  },
]

// Two modulators are identical when their sources, destination and transform match.
export const isIdenticalModulator = (a: Modulator, b: Modulator) =>
  a.source === b.source &&
  a.destination === b.destination &&
  a.amountSource === b.amountSource &&
  a.transform === b.transform

// Returns `base` where modulators identical to one in `overrides` are replaced,
// followed by the modulators in `overrides` which have no counterpart.
export const overrideModulators = (
  base: readonly Modulator[],
  overrides: readonly Modulator[]
): Modulator[] => {
  const result = base.map(
    (m) => overrides.find((o) => isIdenticalModulator(m, o)) ?? m
  )
  for (const o of overrides) {
    if (!result.includes(o)) {
      result.push(o)
    }
  }
  return result
}

// Removes later duplicates in the same zone (only the first one is used).
export const uniqueModulators = (modulators: readonly Modulator[]) => {
  const result: Modulator[] = []
  for (const m of modulators) {
    if (!result.some((r) => isIdenticalModulator(r, m))) {
      result.push(m)
    }
  }
  return result
}

// Combines the modulator lists of instrument and preset levels.
// The instrument level overrides the default modulators. The preset level
// modulators add their output to the instrument level ones.
export const combineModulators = ({
  instrumentGlobal = [],
  instrumentLocal = [],
  presetGlobal = [],
  presetLocal = [],
}: {
  instrumentGlobal?: readonly Modulator[]
  instrumentLocal?: readonly Modulator[]
  presetGlobal?: readonly Modulator[]
  presetLocal?: readonly Modulator[]
}): Modulator[] => {
  const instrument = overrideModulators(
    overrideModulators(DefaultModulators, uniqueModulators(instrumentGlobal)),
    uniqueModulators(instrumentLocal)
  )
  const preset = overrideModulators(
    uniqueModulators(presetGlobal),
    uniqueModulators(presetLocal)
  )
  return [...instrument, ...preset]
}
