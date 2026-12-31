import {
  AttenuationGeneratorScale,
  DefaultGeneratorValues,
  GeneratorCount,
  generatorIndex as G,
  GeneratorName,
  GeneratorValues,
} from "../soundfont/generator"
import { DefaultModulators, Modulator } from "../soundfont/modulator"
import { ControllerState } from "./ControllerState"
import {
  ModulationEnvelope,
  ModulationEnvelopeParameter,
  VolumeEnvelope,
  VolumeEnvelopeParameter,
} from "./Envelope"
import { LFO } from "./LFO"
import { LowpassFilter } from "./LowpassFilter"
import { evaluateModulators, NoteContext } from "./ModulatorEvaluator"
import { Sample } from "./SampleTable"

// Parameters such as pitch, filter and gain are updated at this interval (in frames).
const SubBlockSize = 64

// Release time used when a note must stop immediately (exclusive class, all sounds off)
const FastReleaseTime = 0.05

// Frequency of 0 absolute cents
const BaseFrequency = 8.176

// timecents to seconds
export const timecentToSecond = (value: number) =>
  value <= -32768 ? 0 : Math.pow(2, value / 1200)

// absolute cents to Hz
export const absoluteCentToHz = (value: number) =>
  BaseFrequency * Math.pow(2, value / 1200)

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value))

// Builds the base generator values of a sample. When the sample has no
// generator values (built without the SoundFont loader), they are derived
// from the legacy fields.
const createBaseGenerators = (sample: Sample): Float64Array => {
  const values = new Float64Array(GeneratorCount)
  const assign = (gens: GeneratorValues) => {
    for (const key in gens) {
      const value = gens[key as keyof GeneratorValues]
      if (value !== undefined) {
        values[G[key as GeneratorName]] = value
      }
    }
  }
  assign(DefaultGeneratorValues)

  if (sample.generators !== undefined) {
    assign(sample.generators)
    values[G.initialAttenuation] *= AttenuationGeneratorScale
    return values
  }

  const secondToTimecent = (sec: number) =>
    sec <= 0 ? -32768 : 1200 * Math.log2(sec)
  const linearToCentibel = (value: number) =>
    value <= 0 ? 1440 : Math.max(0, -200 * Math.log10(value))

  const env = sample.amplitudeEnvelope
  values[G.attackVolEnv] = secondToTimecent(env.attackTime)
  values[G.holdVolEnv] = secondToTimecent(env.holdTime)
  values[G.decayVolEnv] = secondToTimecent(env.decayTime)
  values[G.releaseVolEnv] = secondToTimecent(env.releaseTime)
  values[G.sustainVolEnv] = linearToCentibel(env.sustainLevel)
  values[G.initialAttenuation] = linearToCentibel(sample.volume)
  values[G.pan] = sample.pan * 500
  values[G.scaleTuning] = sample.scaleTuning * 100
  return values
}

export class WavetableOscillator {
  readonly sample: Sample
  private readonly sampleRate: number
  private readonly controllers: ControllerState
  private readonly modulators: readonly Modulator[]

  // generator values without modulators
  private readonly baseGenerators: Float64Array
  // sum of modulator outputs for each generator
  private readonly modulatorOutputs = new Float64Array(GeneratorCount)
  // base + modulator outputs
  private readonly generators = new Float64Array(GeneratorCount)
  private controllerVersion = -1
  private readonly noteContext: NoteContext

  private readonly volumeEnvelope = new VolumeEnvelope()
  private readonly modulationEnvelope = new ModulationEnvelope()
  private readonly modulationLFO = new LFO()
  private readonly vibratoLFO = new LFO()
  private readonly filter: LowpassFilter
  private readonly volumeEnvelopeParameter: VolumeEnvelopeParameter = {
    delayTime: 0,
    attackTime: 0,
    holdTime: 0,
    decayTime: 0,
    releaseTime: 0,
    sustainAttenuation: 0,
  }
  private readonly modulationEnvelopeParameter: ModulationEnvelopeParameter = {
    delayTime: 0,
    attackTime: 0,
    holdTime: 0,
    decayTime: 0,
    releaseTime: 0,
    sustainLevel: 1,
  }

  private sampleIndex = 0
  private readonly sampleEnd: number
  private _isPlaying = false
  private _isNoteOff = false
  private isForceStopped = false
  private leftGain = 0
  private rightGain = 0

  // Playback speed multiplier applied on top of the SoundFont pitch
  speed = 1

  // This oscillator should be note off when hold pedal off
  isHold = false

  constructor(
    sample: Sample,
    sampleRate: number,
    controllers: ControllerState = new ControllerState()
  ) {
    this.sample = sample
    this.sampleRate = sampleRate
    this.controllers = controllers
    this.modulators = sample.modulators ?? DefaultModulators
    this.baseGenerators = createBaseGenerators(sample)
    this.filter = new LowpassFilter(sampleRate)
    this.sampleEnd = Math.min(sample.sampleEnd, sample.buffer.length)
    this.noteContext = { key: 0, velocity: 0, controllers }
  }

  // key: MIDI key number, velocity: 0 to 127
  noteOn(key: number, velocity: number) {
    // keynum and velocity generators force the values (section 8.1.2, #46 and #47)
    const fixedKey = this.baseGenerators[G.keynum]
    const fixedVelocity = this.baseGenerators[G.velocity]
    this.noteContext.key = fixedKey >= 0 ? fixedKey : key
    this.noteContext.velocity = fixedVelocity >= 0 ? fixedVelocity : velocity

    this._isPlaying = true
    this._isNoteOff = false
    this.isForceStopped = false
    this.sampleIndex = Math.max(0, this.sample.sampleStart)
    this.leftGain = 0
    this.rightGain = 0
    this.controllerVersion = -1
    this.volumeEnvelope.noteOn()
    this.modulationEnvelope.noteOn()
    this.modulationLFO.reset()
    this.vibratoLFO.reset()
    this.filter.reset()
  }

  noteOff() {
    this._isNoteOff = true
    this.volumeEnvelope.noteOff()
    this.modulationEnvelope.noteOff()
  }

  // Stop quickly regardless of the release time
  forceStop() {
    this._isNoteOff = true
    this.isForceStopped = true
    this.volumeEnvelope.noteOff()
    this.modulationEnvelope.noteOff()
  }

  private updateGenerators() {
    if (this.controllerVersion === this.controllers.version) {
      return
    }
    this.controllerVersion = this.controllers.version
    evaluateModulators(this.modulators, this.noteContext, this.modulatorOutputs)
    for (let i = 0; i < GeneratorCount; i++) {
      this.generators[i] = this.baseGenerators[i] + this.modulatorOutputs[i]
    }
  }

  private updateEnvelopeParameters() {
    const g = this.generators
    const keyOffset = 60 - this.noteContext.key

    const vol = this.volumeEnvelopeParameter
    vol.delayTime = timecentToSecond(g[G.delayVolEnv])
    vol.attackTime = timecentToSecond(g[G.attackVolEnv])
    vol.holdTime = timecentToSecond(
      g[G.holdVolEnv] + g[G.keynumToVolEnvHold] * keyOffset
    )
    vol.decayTime = timecentToSecond(
      g[G.decayVolEnv] + g[G.keynumToVolEnvDecay] * keyOffset
    )
    const releaseTime = timecentToSecond(g[G.releaseVolEnv])
    vol.releaseTime = this.isForceStopped
      ? Math.min(FastReleaseTime, releaseTime)
      : releaseTime
    // centibels to dB
    vol.sustainAttenuation = clamp(g[G.sustainVolEnv], 0, 1440) / 10

    const mod = this.modulationEnvelopeParameter
    mod.delayTime = timecentToSecond(g[G.delayModEnv])
    mod.attackTime = timecentToSecond(g[G.attackModEnv])
    mod.holdTime = timecentToSecond(
      g[G.holdModEnv] + g[G.keynumToModEnvHold] * keyOffset
    )
    mod.decayTime = timecentToSecond(
      g[G.decayModEnv] + g[G.keynumToModEnvDecay] * keyOffset
    )
    mod.releaseTime = timecentToSecond(g[G.releaseModEnv])
    // sustainModEnv is a decrease in 0.1% units
    mod.sustainLevel = 1 - clamp(g[G.sustainModEnv], 0, 1000) / 1000
  }

  // Returns the pitch of the note in cents relative to the original pitch of the sample
  private getPitchCents(): number {
    const g = this.generators
    const key = this.noteContext.key
    const { sample } = this
    const scaleTuning = g[G.scaleTuning]
    const tuningDelta =
      this.modulatorOutputs[G.coarseTune] * 100 +
      this.modulatorOutputs[G.fineTune]

    if (sample.rootKey !== undefined) {
      // sample.pitch = rootKey - (coarseTune, fineTune and the sample's pitch correction)
      const tuning = (sample.rootKey - sample.pitch) * 100
      return scaleTuning * (key - sample.rootKey) + tuning + tuningDelta
    }
    return (key - sample.pitch) * scaleTuning + tuningDelta
  }

  process(outputs: Float32Array[]) {
    const length = outputs[0].length
    for (let offset = 0; offset < length && this.isPlaying; ) {
      const frames = Math.min(SubBlockSize, length - offset)
      this.processSubBlock(outputs, offset, frames)
      offset += frames
    }
  }

  private processSubBlock(
    outputs: Float32Array[],
    offset: number,
    frames: number
  ) {
    this.updateGenerators()
    this.updateEnvelopeParameters()

    const g = this.generators
    const duration = frames / this.sampleRate

    // Values at the beginning of this block
    const modEnv = this.modulationEnvelope.value
    const modLFO = this.modulationLFO.advance(
      duration,
      timecentToSecond(g[G.delayModLFO]),
      absoluteCentToHz(g[G.freqModLFO])
    )
    const vibLFO = this.vibratoLFO.advance(
      duration,
      timecentToSecond(g[G.delayVibLFO]),
      absoluteCentToHz(g[G.freqVibLFO])
    )
    this.modulationEnvelope.advance(duration, this.modulationEnvelopeParameter)
    // The value at the end of this block is the target of the gain ramp
    const volEnv = this.volumeEnvelope.advance(
      duration,
      this.volumeEnvelopeParameter
    )

    // Pitch
    const pitch =
      this.getPitchCents() +
      modEnv * g[G.modEnvToPitch] +
      modLFO * g[G.modLfoToPitch] +
      vibLFO * g[G.vibLfoToPitch]
    const step =
      Math.pow(2, pitch / 1200) *
      this.speed *
      (this.sample.sampleRate / this.sampleRate)

    // Filter
    const cutoff =
      g[G.initialFilterFc] +
      modEnv * g[G.modEnvToFilterFc] +
      modLFO * g[G.modLfoToFilterFc]
    this.filter.setParameters(
      absoluteCentToHz(cutoff),
      clamp(g[G.initialFilterQ], 0, 960) / 10
    )

    // Gain. A positive modLfoToVolume makes a positive LFO excursion louder.
    const attenuation = clamp(
      g[G.initialAttenuation] - modLFO * g[G.modLfoToVolume],
      0,
      1440
    )
    const gain = volEnv * Math.pow(10, -attenuation / 200)
    // zero to pi/2
    const panTheta = ((clamp(g[G.pan], -500, 500) / 500 + 1) * Math.PI) / 4
    const targetLeftGain = gain * Math.cos(panTheta)
    const targetRightGain = gain * Math.sin(panTheta)
    const leftGainStep = (targetLeftGain - this.leftGain) / frames
    const rightGainStep = (targetRightGain - this.rightGain) / frames

    const { buffer, loop } = this.sample
    const isLooping =
      (loop.type === "loop_continuous" ||
        (loop.type === "loop_sustain" && !this._isNoteOff)) &&
      loop.end > loop.start &&
      loop.end <= this.sampleEnd
    const loopStart = isLooping ? loop.start : 0
    const loopEnd = isLooping ? loop.end : 0
    const loopLength = loopEnd - loopStart
    const sampleEnd = this.sampleEnd
    const left = outputs[0]
    const right = outputs[1]
    const filter = this.filter

    let leftGain = this.leftGain
    let rightGain = this.rightGain
    let position = this.sampleIndex

    for (let i = offset; i < offset + frames; i++) {
      const index = Math.floor(position)
      let nextIndex = index + 1
      if (isLooping && nextIndex >= loopEnd) {
        nextIndex -= loopLength
      }
      const current = buffer[index]
      const next = nextIndex < sampleEnd ? buffer[nextIndex] : 0
      const value = filter.process(
        current + (next - current) * (position - index)
      )

      leftGain += leftGainStep
      rightGain += rightGainStep
      left[i] += value * leftGain
      right[i] += value * rightGain

      position += step
      if (isLooping) {
        while (position >= loopEnd) {
          position -= loopLength
        }
      } else if (position >= sampleEnd) {
        this._isPlaying = false
        break
      }
    }

    this.sampleIndex = position
    this.leftGain = targetLeftGain
    this.rightGain = targetRightGain
  }

  get isPlaying() {
    return this._isPlaying && !this.volumeEnvelope.isFinished
  }

  get isNoteOff() {
    return this._isNoteOff
  }

  get exclusiveClass() {
    return this.sample.exclusiveClass
  }
}
