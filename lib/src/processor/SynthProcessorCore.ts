import { SampleParameter, SampleRange, SynthEvent } from "../SynthEvent"
import { ControllerState } from "./ControllerState"
import { logger } from "./logger"
import { Sample, SampleTable } from "./SampleTable"
import { SynthEventHandler } from "./SynthEventHandler"
import { SynthEventScheduler } from "./SynthEventScheduler"
import { WavetableOscillator } from "./WavetableOscillator"

interface ChannelState {
  bank: number
  instrument: number
  // MIDI controllers used as the sources of SoundFont modulators
  // (volume, expression, pan, modulation, pitch bend, ...)
  controllers: ControllerState
  oscillators: { [key: number]: WavetableOscillator[] }
  hold: boolean
}

const initialChannelState = (): ChannelState => ({
  bank: 0,
  instrument: 0,
  controllers: new ControllerState(),
  oscillators: {},
  hold: false,
})

const RHYTHM_CHANNEL = 9
const RHYTHM_BANK = 128

export class SynthProcessorCore {
  private sampleTable = new SampleTable()
  private channels: { [key: number]: ChannelState } = {}
  private readonly eventScheduler: SynthEventScheduler

  constructor(
    private readonly sampleRate: number,
    private readonly getCurrentFrame: () => number
  ) {
    const eventHandler = new SynthEventHandler(this)
    this.eventScheduler = new SynthEventScheduler(
      getCurrentFrame,
      (e) => eventHandler.handleImmediateEvent(e),
      (e) => eventHandler.handleDelayableEvent(e)
    )
    this.sampleRate = sampleRate
    this.getCurrentFrame = getCurrentFrame
  }

  get currentFrame(): number {
    return this.getCurrentFrame()
  }

  private getSamples(
    channel: number,
    pitch: number,
    velocity: number
  ): Sample[] {
    const state = this.getChannelState(channel)
    // Play drums for CH.10
    const bank = channel === RHYTHM_CHANNEL ? RHYTHM_BANK : state.bank
    return this.sampleTable.getSamples(bank, state.instrument, pitch, velocity)
  }

  addSample(data: ArrayBuffer, sampleID: number) {
    this.sampleTable.addSample(new Float32Array(data), sampleID)
  }

  addSampleParameter(parameter: SampleParameter, range: SampleRange) {
    this.sampleTable.addSampleParameter(parameter, range)
  }

  addEvent(e: SynthEvent & { sequenceNumber: number }) {
    this.eventScheduler.addEvent(e)
  }

  noteOn(channel: number, pitch: number, velocity: number) {
    const state = this.getChannelState(channel)

    const samples = this.getSamples(channel, pitch, velocity)

    if (samples.length === 0) {
      logger.warn(
        `There is no sample for noteNumber ${pitch} in instrument ${state.instrument} in bank ${state.bank}`
      )
      return
    }

    // Exclusive classes of this note. Notes already sounding in the same
    // classes are terminated, but the samples of this note itself are not.
    const exclusiveClasses = new Set(
      samples
        .map((sample) => sample.exclusiveClass)
        .filter((c): c is number => c !== undefined && c !== 0)
    )
    if (exclusiveClasses.size > 0) {
      for (const key in state.oscillators) {
        for (const osc of state.oscillators[key]) {
          const exclusiveClass = osc.exclusiveClass
          if (
            exclusiveClass !== undefined &&
            exclusiveClasses.has(exclusiveClass)
          ) {
            osc.forceStop()
          }
        }
      }
    }

    for (const sample of samples) {
      const oscillator = new WavetableOscillator(
        sample,
        this.sampleRate,
        state.controllers
      )
      oscillator.noteOn(pitch, velocity)

      if (state.oscillators[pitch] === undefined) {
        state.oscillators[pitch] = []
      }

      state.oscillators[pitch].push(oscillator)
    }
  }

  noteOff(channel: number, pitch: number) {
    const state = this.getChannelState(channel)

    if (state.oscillators[pitch] === undefined) {
      return
    }

    for (const osc of state.oscillators[pitch]) {
      if (!osc.isNoteOff) {
        if (state.hold) {
          osc.isHold = true
        } else {
          osc.noteOff()
        }
      }
    }
  }

  // value: 0 to 16383 (8192 is center)
  pitchBend(channel: number, value: number) {
    const state = this.getChannelState(channel)
    state.controllers.setPitchWheel(value)
  }

  programChange(channel: number, value: number) {
    const state = this.getChannelState(channel)
    state.instrument = value
  }

  setPitchBendSensitivity(channel: number, value: number) {
    const state = this.getChannelState(channel)
    state.controllers.setPitchWheelSensitivity(value)
  }

  setMainVolume(channel: number, value: number) {
    this.controlChange(channel, 7, value)
  }

  expression(channel: number, value: number) {
    this.controlChange(channel, 11, value)
  }

  // Stores the controller value which is used as a modulator source
  controlChange(channel: number, controller: number, value: number) {
    const state = this.getChannelState(channel)
    state.controllers.setCC(controller, value)
  }

  channelPressure(channel: number, value: number) {
    const state = this.getChannelState(channel)
    state.controllers.setChannelPressure(value)
  }

  polyPressure(channel: number, pitch: number, value: number) {
    const state = this.getChannelState(channel)
    state.controllers.setPolyPressure(pitch, value)
  }

  allSoundsOff(channel: number) {
    this.eventScheduler.removeScheduledEvents(channel)
    const state = this.getChannelState(channel)

    for (const key in state.oscillators) {
      for (const osc of state.oscillators[key]) {
        osc.forceStop()
      }
    }
  }

  allNotesOff(channel: number) {
    const state = this.getChannelState(channel)

    for (const key in state.oscillators) {
      for (const osc of state.oscillators[key]) {
        osc.noteOff()
      }
    }
  }

  hold(channel: number, value: number) {
    const hold = value >= 64
    const state = this.getChannelState(channel)
    state.hold = hold

    if (hold) {
      return
    }

    for (const key in state.oscillators) {
      for (const osc of state.oscillators[key]) {
        if (osc.isHold) {
          osc.noteOff()
        }
      }
    }
  }

  setPan(channel: number, value: number) {
    this.controlChange(channel, 10, value)
  }

  bankSelect(channel: number, value: number) {
    const state = this.getChannelState(channel)
    state.bank = value
  }

  modulation(channel: number, value: number) {
    this.controlChange(channel, 1, value)
  }

  resetChannel(channel: number) {
    delete this.channels[channel]
  }

  private getChannelState(channel: number): ChannelState {
    const state = this.channels[channel]
    if (state !== undefined) {
      return state
    }
    const newState = initialChannelState()
    this.channels[channel] = newState
    return newState
  }

  process(outputs: Float32Array[]): void {
    this.eventScheduler.processScheduledEvents()

    for (const channel in this.channels) {
      const state = this.channels[channel]

      for (let key in state.oscillators) {
        state.oscillators[key] = state.oscillators[key].filter((oscillator) => {
          oscillator.process([outputs[0], outputs[1]])

          if (!oscillator.isPlaying) {
            return false
          }
          return true
        })
      }
    }
  }
}
