import { GeneratorCount } from "../soundfont/generator"
import {
  Modulator,
  ModulatorCurve,
  ModulatorSourceIndex,
} from "../soundfont/modulator"
import { ControllerState } from "./ControllerState"

export interface NoteContext {
  key: number
  velocity: number
  controllers: ControllerState
}

// MIDI CC numbers which must not be used as modulator sources (section 8.2.1)
const isInvalidCCSource = (index: number) =>
  index === 0 ||
  index === 6 ||
  index === 32 ||
  index === 38 ||
  (index >= 98 && index <= 101) ||
  index >= 120

// Log of the curve range: 96 dB expressed as a 0..1 value of 20 * log10 / 96
const curveScale = 40 / 96

// x is 0 to 1
const applyCurve = (curve: number, x: number): number => {
  switch (curve) {
    case ModulatorCurve.linear:
      return x
    case ModulatorCurve.concave:
      if (x >= 1) {
        return 1
      }
      return Math.min(1, Math.max(0, -curveScale * Math.log10(1 - x)))
    case ModulatorCurve.convex:
      if (x <= 0) {
        return 0
      }
      return Math.min(1, Math.max(0, 1 + curveScale * Math.log10(x)))
    case ModulatorCurve.switch:
      return x >= 0.5 ? 1 : 0
    default:
      return x
  }
}

// Returns the raw controller value and its maximum value,
// or undefined if the source is not supported.
const readSource = (
  index: number,
  isCC: boolean,
  context: NoteContext
): [value: number, max: number] | undefined => {
  const { controllers } = context
  if (isCC) {
    if (isInvalidCCSource(index)) {
      return undefined
    }
    return [controllers.cc[index], 127]
  }
  switch (index) {
    case ModulatorSourceIndex.noteOnVelocity:
      return [context.velocity, 127]
    case ModulatorSourceIndex.noteOnKeyNumber:
      return [context.key, 127]
    case ModulatorSourceIndex.polyPressure:
      return [controllers.polyPressure[context.key], 127]
    case ModulatorSourceIndex.channelPressure:
      return [controllers.channelPressure, 127]
    case ModulatorSourceIndex.pitchWheel:
      return [controllers.pitchWheel, 16383]
    case ModulatorSourceIndex.pitchWheelSensitivity:
      return [controllers.pitchWheelSensitivity, 127]
    default:
      return undefined
  }
}

// Evaluates an SFModulator source enumerator. Returns undefined if unsupported.
export const evaluateModulatorSource = (
  source: number,
  context: NoteContext
): number | undefined => {
  const index = source & 0x7f
  const isCC = (source & 0x80) !== 0
  const negative = (source & 0x100) !== 0
  const bipolar = (source & 0x200) !== 0
  const curve = source >> 10

  if (!isCC && index === ModulatorSourceIndex.noController) {
    // The output of "no controller" is treated as 1.
    return 1
  }

  const raw = readSource(index, isCC, context)
  if (raw === undefined) {
    return undefined
  }
  const [rawValue, max] = raw

  if (!bipolar) {
    const x = rawValue / max
    return applyCurve(curve, negative ? 1 - x : x)
  }

  // bipolar: -1 to 1, where the center of the controller (64 or 8192) is exactly 0
  const center = (max + 1) / 2
  let value = Math.max(-1, Math.min(1, (rawValue - center) / center))
  if (negative) {
    value = -value
  }
  if (curve === ModulatorCurve.switch) {
    return value >= 0 ? 1 : -1
  }
  return Math.sign(value) * applyCurve(curve, Math.abs(value))
}

const isSupportedDestination = (destination: number) =>
  destination >= 0 && destination < GeneratorCount

// Computes the sum of modulator outputs for each generator.
// The result is added to the generator values of a voice.
export const evaluateModulators = (
  modulators: readonly Modulator[],
  context: NoteContext,
  output: Float64Array
) => {
  output.fill(0)
  for (const mod of modulators) {
    // linked modulators (destination bit 15) are not supported
    if (!isSupportedDestination(mod.destination)) {
      continue
    }
    const source = evaluateModulatorSource(mod.source, context)
    if (source === undefined) {
      continue
    }
    const amountSource = evaluateModulatorSource(mod.amountSource, context)
    if (amountSource === undefined) {
      continue
    }
    let value = source * amountSource * mod.amount
    if (mod.transform === 2) {
      value = Math.abs(value)
    }
    output[mod.destination] += value
  }
}
