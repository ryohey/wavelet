import {
  EnvelopePhase,
  ModulationEnvelope,
  ModulationEnvelopeParameter,
  VolumeEnvelope,
  VolumeEnvelopeParameter,
} from "./Envelope"

const step = 0.001

const run = (
  envelope: { advance(duration: number, p: any): number },
  parameter: object,
  duration: number
) => {
  let value = 0
  const count = Math.round(duration / step)
  for (let i = 0; i < count; i++) {
    value = envelope.advance(step, parameter)
  }
  return value
}

describe("VolumeEnvelope", () => {
  const parameter: VolumeEnvelopeParameter = {
    delayTime: 0.1,
    attackTime: 0.1,
    holdTime: 0.1,
    decayTime: 1,
    sustainAttenuation: 48,
    releaseTime: 2,
  }

  it("goes through delay, attack, hold, decay and sustain", () => {
    const env = new VolumeEnvelope()
    env.noteOn()
    expect(run(env, parameter, 0.05)).toBe(0)
    expect(env.phase).toBe(EnvelopePhase.delay)
    // middle of the attack: linear in amplitude
    expect(run(env, parameter, 0.1)).toBeCloseTo(0.5)
    expect(run(env, parameter, 0.1)).toBeCloseTo(1)
    expect(env.phase).toBe(EnvelopePhase.hold)
    // decay changes 96 dB per decay time; 24 dB after 0.25 sec
    run(env, parameter, 0.05)
    expect(env.phase).toBe(EnvelopePhase.decay)
    expect(run(env, parameter, 0.25)).toBeCloseTo(Math.pow(10, -24 / 20), 3)
    // reaches the sustain level (48 dB) after 0.5 sec of decay
    expect(run(env, parameter, 0.3)).toBeCloseTo(Math.pow(10, -48 / 20), 4)
    expect(env.phase).toBe(EnvelopePhase.sustain)
  })

  it("releases from the current level", () => {
    const env = new VolumeEnvelope()
    env.noteOn()
    run(env, parameter, 1)
    env.noteOff()
    expect(env.phase).toBe(EnvelopePhase.release)
    // 48 dB remaining to the silence takes 1 sec with releaseTime = 2
    run(env, parameter, 0.99)
    expect(env.isFinished).toBe(false)
    run(env, parameter, 0.02)
    expect(env.isFinished).toBe(true)
  })

  it("releases during the attack phase", () => {
    const env = new VolumeEnvelope()
    env.noteOn()
    run(env, { ...parameter, delayTime: 0 }, 0.05)
    env.noteOff()
    // amplitude 0.5 is about 6 dB, so 90 dB remains
    expect(run(env, parameter, 0.5)).toBeCloseTo(
      0.5 * Math.pow(10, -24 / 20),
      2
    )
  })

  it("finishes when the sustain level is silent", () => {
    const env = new VolumeEnvelope()
    env.noteOn()
    run(env, { ...parameter, sustainAttenuation: 144 }, 2)
    expect(env.isFinished).toBe(true)
  })
})

describe("ModulationEnvelope", () => {
  const parameter: ModulationEnvelopeParameter = {
    delayTime: 0,
    attackTime: 0.2,
    holdTime: 0,
    decayTime: 1,
    sustainLevel: 0.6,
    releaseTime: 1,
  }

  it("rises with the convex curve and falls linearly", () => {
    const env = new ModulationEnvelope()
    env.noteOn()
    // 6 dB of the 96 dB range (as 40 * log10) below the peak at the half of the attack
    expect(run(env, parameter, 0.1)).toBeCloseTo(
      1 + (40 / 96) * Math.log10(0.5)
    )
    expect(run(env, parameter, 0.1)).toBeCloseTo(1)
    expect(run(env, parameter, 0.2)).toBeCloseTo(0.8)
    expect(run(env, parameter, 0.5)).toBeCloseTo(0.6)
    env.noteOff()
    expect(run(env, parameter, 0.3)).toBeCloseTo(0.3)
    expect(run(env, parameter, 0.4)).toBe(0)
    expect(env.isFinished).toBe(true)
  })
})
