// MIDI controller values of a channel, used as modulator sources.
export class ControllerState {
  // 0 to 127
  readonly cc = new Uint8Array(128)
  // 0 to 127, indexed by key number
  readonly polyPressure = new Uint8Array(128)
  // 0 to 127
  channelPressure = 0
  // 0 to 16383, 8192 is center
  pitchWheel = 8192
  // in semitones
  pitchWheelSensitivity = 2
  // incremented each time any value changes so that voices can cache modulator outputs
  version = 0

  constructor() {
    this.reset()
  }

  reset() {
    this.cc.fill(0)
    this.polyPressure.fill(0)
    this.cc[7] = 100 // Main Volume (GM default)
    this.cc[10] = 64 // Pan
    this.cc[11] = 127 // Expression
    this.channelPressure = 0
    this.pitchWheel = 8192
    this.pitchWheelSensitivity = 2
    this.version++
  }

  setCC(index: number, value: number) {
    this.cc[index] = value
    this.version++
  }

  setPolyPressure(key: number, value: number) {
    this.polyPressure[key] = value
    this.version++
  }

  setChannelPressure(value: number) {
    this.channelPressure = value
    this.version++
  }

  setPitchWheel(value: number) {
    this.pitchWheel = value
    this.version++
  }

  setPitchWheelSensitivity(value: number) {
    this.pitchWheelSensitivity = value
    this.version++
  }
}
