import { MIDIControlEvents } from "midifile-ts"
import { getSampleEventsFromSoundFont } from "../soundfont/loader"
import { MIDIEventBody, SynthEvent } from "../SynthEvent"
import {
  createSoundFont,
  sineWave,
  TestGenerator,
  TestSample,
} from "../test/createSoundFont"
import { renderAudio } from "./renderAudio"

const sampleRate = 44100

// 441 Hz at the original pitch
const sine441: TestSample = {
  name: "sine441",
  data: sineWave(10000, 100),
  loopStart: 100,
  loopEnd: 9900,
  sampleRate,
  originalPitch: 60,
  pitchCorrection: 0,
}

// 11025 Hz at the original pitch
const sine11k: TestSample = {
  ...sine441,
  name: "sine11k",
  data: sineWave(10000, 4),
  loopStart: 100,
  loopEnd: 9900,
}

const createSamples = (
  sample: TestSample,
  generators: TestGenerator[],
  zoneCount = 1
) =>
  getSampleEventsFromSoundFont(
    createSoundFont({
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
          zones: Array.from({ length: zoneCount }, () => ({
            generators: [
              ...generators,
              ["sampleModes", 1],
              ["sampleID", 0],
            ] as TestGenerator[],
          })),
        },
      ],
      samples: [sample],
    })
  ).map(({ event }) => event)

const midi = (delaySec: number, body: MIDIEventBody): SynthEvent => ({
  type: "midi",
  midi: body,
  delayTime: Math.round(delaySec * sampleRate),
})

const noteOn = (delay: number, noteNumber: number, velocity = 127) =>
  midi(delay, {
    type: "channel",
    subtype: "noteOn",
    channel: 0,
    noteNumber,
    velocity,
  })

const noteOff = (delay: number, noteNumber: number) =>
  midi(delay, {
    type: "channel",
    subtype: "noteOff",
    channel: 0,
    noteNumber,
    velocity: 0,
  })

const controller = (delay: number, controllerType: number, value: number) =>
  midi(delay, {
    type: "channel",
    subtype: "controller",
    channel: 0,
    controllerType,
    value,
  })

const render = async (
  samples: ReturnType<typeof createSamples>,
  events: SynthEvent[]
) => {
  const result = await renderAudio(samples as any, events, {
    sampleRate,
    bufferSize: 128,
  })
  return new Float32Array(result.leftData)
}

const rms = (data: Float32Array, from: number, to: number) => {
  let sum = 0
  const start = Math.floor(from * sampleRate)
  const end = Math.floor(to * sampleRate)
  for (let i = start; i < end; i++) {
    sum += data[i] * data[i]
  }
  return Math.sqrt(sum / (end - start))
}

// Counts rising zero crossings per second
const frequency = (data: Float32Array, from: number, to: number) => {
  let count = 0
  const start = Math.floor(from * sampleRate)
  const end = Math.floor(to * sampleRate)
  for (let i = start + 1; i < end; i++) {
    if (data[i - 1] < 0 && data[i] >= 0) {
      count++
    }
  }
  return count / (to - from)
}

const decibel = (value: number) => 20 * Math.log10(value)

describe("renderAudio", () => {
  it("plays at the pitch of the key and follows the pitch bend", async () => {
    const samples = createSamples(sine441, [["releaseVolEnv", -6000]])
    const data = await render(samples, [
      noteOn(0, 72),
      midi(0.5, {
        type: "channel",
        subtype: "pitchBend",
        channel: 0,
        value: 16383,
      }),
      noteOff(1, 72),
    ])
    expect(frequency(data, 0.1, 0.5)).toBeCloseTo(882, -1)
    // +2 semitones with the default pitch bend sensitivity
    expect(frequency(data, 0.6, 1)).toBeCloseTo(882 * Math.pow(2, 2 / 12), -1)
  })

  it("modulates the pitch with the vibrato LFO", async () => {
    const samples = createSamples(sine441, [
      // 1 Hz, +-1 octave
      ["freqVibLFO", Math.round(1200 * Math.log2(1 / 8.176))],
      ["vibLfoToPitch", 1200],
    ])
    const data = await render(samples, [noteOn(0, 60), noteOff(1, 60)])
    // the triangle wave peaks at 0.25 sec and bottoms out at 0.75 sec
    expect(frequency(data, 0.2, 0.3)).toBeGreaterThan(441 * 1.7)
    expect(frequency(data, 0.7, 0.8)).toBeLessThan(441 / 1.7)
  })

  it("plays a sample parameter which has no generator values", async () => {
    const data = await render(
      [
        {
          type: "loadSample",
          sampleID: 0,
          data: new Float32Array(sineWave(10000, 100)).map((v) => v / 32767)
            .buffer,
        },
        {
          type: "sampleParameter",
          parameter: {
            name: "sine",
            sampleID: 0,
            pitch: 60,
            loop: { type: "loop_continuous", start: 100, end: 9900 },
            sampleStart: 0,
            sampleEnd: 10000,
            sampleRate,
            amplitudeEnvelope: {
              attackTime: 0,
              holdTime: 0,
              decayTime: 0,
              sustainLevel: 1,
              releaseTime: 0.1,
            },
            scaleTuning: 1,
            pan: 0,
            volume: 1,
          },
          range: {
            bank: 0,
            instrument: 0,
            keyRange: [0, 127],
            velRange: [0, 127],
          },
        },
      ],
      [noteOn(0, 67), noteOff(0.5, 67)]
    )
    expect(frequency(data, 0.1, 0.4)).toBeCloseTo(441 * Math.pow(2, 7 / 12), -1)
    // silent soon after the release time
    expect(data.length / sampleRate).toBeLessThan(0.7)
    expect(data.subarray(data.length - 128).every((v) => v === 0)).toBe(true)
  })

  it("applies 40% of the initialAttenuation generator", async () => {
    const reference = createSamples(sine441, [])
    const attenuated = createSamples(sine441, [["initialAttenuation", 250]])
    const events = [noteOn(0, 60), noteOff(1, 60)]
    const a = rms(await render(reference, events), 0.1, 0.9)
    const b = rms(await render(attenuated, events), 0.1, 0.9)
    expect(decibel(b / a)).toBeCloseTo(-10, 1)
  })

  it("applies the lowpass filter", async () => {
    const events = [noteOn(0, 60), noteOff(0.5, 60)]
    const open = await render(createSamples(sine11k, []), events)
    // about 263 Hz, which is 5 octaves below the signal
    const closed = await render(
      createSamples(sine11k, [["initialFilterFc", 6000]]),
      events
    )
    expect(decibel(rms(closed, 0.1, 0.4) / rms(open, 0.1, 0.4))).toBeLessThan(
      -48
    )
  })

  it("sweeps the filter with the modulation envelope", async () => {
    const samples = createSamples(sine11k, [
      ["initialFilterFc", 6000],
      ["modEnvToFilterFc", 7000],
      ["attackModEnv", -12000],
      ["holdModEnv", -12000],
      // decays 100% in 1 sec, down to the sustain level 0
      ["decayModEnv", 0],
      ["sustainModEnv", 1000],
    ])
    const data = await render(samples, [noteOn(0, 60), noteOff(1.5, 60)])
    // bright at first, then darker
    expect(decibel(rms(data, 1.1, 1.4) / rms(data, 0.01, 0.1))).toBeLessThan(
      -30
    )
  })

  it("follows volume, expression and velocity with the default modulators", async () => {
    const samples = createSamples(sine441, [])
    const loud = await render(samples, [
      controller(0, MIDIControlEvents.MSB_MAIN_VOLUME, 127),
      noteOn(0, 60, 127),
      noteOff(0.5, 60),
    ])
    const soft = await render(samples, [
      controller(0, MIDIControlEvents.MSB_MAIN_VOLUME, 127),
      noteOn(0, 60, 64),
      noteOff(0.5, 60),
    ])
    const quiet = await render(samples, [
      controller(0, MIDIControlEvents.MSB_MAIN_VOLUME, 64),
      noteOn(0, 60, 127),
      noteOff(0.5, 60),
    ])
    const expected = 40 * Math.log10(64 / 127)
    expect(decibel(rms(soft, 0.1, 0.4) / rms(loud, 0.1, 0.4))).toBeCloseTo(
      expected,
      0
    )
    expect(decibel(rms(quiet, 0.1, 0.4) / rms(loud, 0.1, 0.4))).toBeCloseTo(
      expected,
      0
    )
  })

  it("stops notes in the same exclusive class but keeps the samples of the new note", async () => {
    // two zones per note, like a stereo pair
    const samples = createSamples(
      sine441,
      [
        ["exclusiveClass", 1],
        ["releaseVolEnv", 2400],
      ],
      2
    )
    const single = await render(samples, [noteOn(0, 60), noteOff(1, 60)])
    const data = await render(samples, [
      noteOn(0, 60),
      noteOn(0.5, 64),
      noteOff(1, 60),
      noteOff(1, 64),
    ])
    // the first note is gone; only the two zones of the second note are sounding
    expect(frequency(data, 0.7, 0.95)).toBeCloseTo(
      441 * Math.pow(2, 4 / 12),
      -1
    )
    expect(rms(data, 0.7, 0.95) / rms(single, 0.7, 0.95)).toBeCloseTo(1, 1)
  })
})
