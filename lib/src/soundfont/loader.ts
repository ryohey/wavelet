import { parse } from "@ryohey/sf2parser"
import { AmplitudeEnvelopeParameter } from "../processor/AmplitudeEnvelope"
import {
  LoadSampleEvent,
  SampleLoop,
  SampleParameter,
  SampleParameterEvent,
  SampleRange,
} from "../SynthEvent"
import {
  AttenuationGeneratorScale,
  clampGenerator,
  DefaultGeneratorValues,
  GeneratorValues,
  InstrumentOnlyGenerators,
  NonAdditiveGenerators,
} from "./generator"
import { combineModulators } from "./modulator"
import { getInstrumentZoneList, getPresetZoneList, KeyRange } from "./zones"

export interface BufferCreator {
  createBuffer(
    numberOfChannels: number,
    length: number,
    sampleRate: number
  ): AudioBuffer
}

const FullRange: KeyRange = { lo: 0, hi: 127 }

const intersectRange = (a: KeyRange, b: KeyRange): KeyRange | null => {
  const lo = Math.max(a.lo, b.lo)
  const hi = Math.min(a.hi, b.hi)
  return lo <= hi ? { lo, hi } : null
}

const removeInstrumentOnlyGenerators = (gens: GeneratorValues) => {
  const result: GeneratorValues = {}
  for (const key in gens) {
    const name = key as keyof GeneratorValues
    if (!InstrumentOnlyGenerators.has(name)) {
      result[name] = gens[name]
    }
  }
  return result
}

// Combines the generator values of the instrument level and the preset level (section 9.4).
// Instrument values are absolute (defaults are applied first), preset values are
// added to them, except generators which are only valid in instruments.
export const combineGenerators = (
  instrument: GeneratorValues,
  preset: GeneratorValues
): Required<GeneratorValues> => {
  const result = { ...DefaultGeneratorValues }
  for (const key in result) {
    const name = key as keyof GeneratorValues
    let value = instrument[name] ?? DefaultGeneratorValues[name]
    const presetValue = preset[name]
    if (
      presetValue !== undefined &&
      !InstrumentOnlyGenerators.has(name) &&
      !NonAdditiveGenerators.has(name)
    ) {
      value += presetValue
    }
    result[name] = clampGenerator(name, value)
  }
  return result
}

const parseSamplesFromSoundFont = (data: Uint8Array) => {
  const parsed = parse(data)
  const result: { parameter: SampleParameter; range: SampleRange }[] = []
  const convertedSampleBuffers: { [key: number]: Float32Array } = {}

  function addSampleIfNeeded(sampleID: number) {
    const cached = convertedSampleBuffers[sampleID]
    if (cached) {
      return cached
    }

    const sample = parsed.samples[sampleID]
    const audioData = new Float32Array(sample.length)
    for (let i = 0; i < sample.length; i++) {
      audioData[i] = sample[i] / 32767
    }

    convertedSampleBuffers[sampleID] = audioData
    return audioData
  }

  for (let i = 0; i < parsed.presetHeaders.length; i++) {
    const presetHeader = parsed.presetHeaders[i]
    const presetZones = getPresetZoneList(parsed, i)
    const presetGlobal = presetZones.globalZone

    for (const presetZone of presetZones.zones) {
      const presetGen = removeInstrumentOnlyGenerators({
        ...presetGlobal?.generators,
        ...presetZone.generators,
      })
      const presetKeyRange =
        presetZone.keyRange ?? presetGlobal?.keyRange ?? FullRange
      const presetVelRange =
        presetZone.velRange ?? presetGlobal?.velRange ?? FullRange

      const instrumentID = presetZone.generators.instrument!
      if (parsed.instruments[instrumentID] === undefined) {
        continue
      }
      const instrumentZones = getInstrumentZoneList(parsed, instrumentID)
      const instrumentGlobal = instrumentZones.globalZone

      for (const zone of instrumentZones.zones) {
        const sampleID = zone.generators.sampleID!
        const sampleHeader = parsed.sampleHeaders[sampleID]
        if (
          sampleHeader === undefined ||
          parsed.samples[sampleID] === undefined
        ) {
          continue
        }

        // The key and velocity ranges of both levels must match (section 9.4)
        const keyRange = intersectRange(
          presetKeyRange,
          zone.keyRange ?? instrumentGlobal?.keyRange ?? FullRange
        )
        const velRange = intersectRange(
          presetVelRange,
          zone.velRange ?? instrumentGlobal?.velRange ?? FullRange
        )
        if (keyRange === null || velRange === null) {
          continue
        }

        const gen = combineGenerators(
          { ...instrumentGlobal?.generators, ...zone.generators },
          presetGen
        )

        const modulators = combineModulators({
          instrumentGlobal: instrumentGlobal?.modulators,
          instrumentLocal: zone.modulators,
          presetGlobal: presetGlobal?.modulators,
          presetLocal: presetZone.modulators,
        })

        // An original pitch of 255 means an unpitched sound; 60 is used then.
        const originalPitch =
          sampleHeader.originalPitch <= 127 ? sampleHeader.originalPitch : 60
        const rootKey =
          gen.overridingRootKey >= 0 ? gen.overridingRootKey : originalPitch

        const tune = gen.coarseTune + gen.fineTune / 100

        const basePitch = tune + sampleHeader.pitchCorrection / 100 - rootKey

        const audioData = addSampleIfNeeded(sampleID)

        // The parser upsamples low sample rates, and has scaled the loop points of
        // the header. The offsets of the generators need the same scale.
        const originalLength = sampleHeader.end - sampleHeader.start
        const addressScale =
          originalLength > 0 ? audioData.length / originalLength : 1
        const addressOffset = (coarse: number, fine: number) =>
          (coarse * 32768 + fine) * addressScale

        const sampleStart = Math.min(
          audioData.length,
          Math.max(
            0,
            addressOffset(gen.startAddrsCoarseOffset, gen.startAddrsOffset)
          )
        )

        // endAddrsOffset is relative to the end of the sample
        const sampleEnd = Math.min(
          audioData.length,
          Math.max(
            sampleStart,
            audioData.length +
              addressOffset(gen.endAddrsCoarseOffset, gen.endAddrsOffset)
          )
        )

        const loopStart =
          sampleHeader.loopStart +
          addressOffset(
            gen.startloopAddrsCoarseOffset,
            gen.startloopAddrsOffset
          )

        const loopEnd =
          sampleHeader.loopEnd +
          addressOffset(gen.endloopAddrsCoarseOffset, gen.endloopAddrsOffset)

        const amplitudeEnvelope: AmplitudeEnvelopeParameter = {
          attackTime: timeCentToSec(gen.attackVolEnv),
          holdTime: timeCentToSec(gen.holdVolEnv),
          decayTime: timeCentToSec(gen.decayVolEnv),
          sustainLevel: 1 / centibelToLinear(gen.sustainVolEnv),
          releaseTime: timeCentToSec(gen.releaseVolEnv),
        }

        const loop: SampleLoop = (() => {
          switch (gen.sampleModes) {
            case 0:
              // no_loop
              break
            case 1:
              if (loopEnd > 0) {
                return {
                  type: "loop_continuous",
                  start: loopStart,
                  end: loopEnd,
                }
              }
            case 3:
              if (loopEnd > 0) {
                return {
                  type: "loop_sustain",
                  start: loopStart,
                  end: loopEnd,
                }
              }
              break
          }
          // fallback as no_loop
          return { type: "no_loop" }
        })()

        const parameter: SampleParameter = {
          sampleID: sampleID,
          pitch: -basePitch,
          name: sampleHeader.sampleName,
          sampleStart,
          sampleEnd,
          loop,
          sampleRate: sampleHeader.sampleRate,
          amplitudeEnvelope,
          scaleTuning: gen.scaleTuning / 100,
          pan: gen.pan / 500,
          exclusiveClass:
            gen.exclusiveClass !== 0 ? gen.exclusiveClass : undefined,
          volume: centibelToLinear(
            -gen.initialAttenuation * AttenuationGeneratorScale
          ),
          rootKey,
          generators: gen,
          modulators,
        }

        const range: SampleRange = {
          instrument: presetHeader.preset,
          bank: presetHeader.bank,
          keyRange: [keyRange.lo, keyRange.hi],
          velRange: [velRange.lo, velRange.hi],
        }

        result.push({ parameter, range })
      }
    }
  }

  return {
    parameters: result,
    samples: convertedSampleBuffers,
  }
}

export const getSampleEventsFromSoundFont = (
  data: Uint8Array
): {
  event: LoadSampleEvent | SampleParameterEvent
  transfer?: Transferable[]
}[] => {
  const { samples, parameters } = parseSamplesFromSoundFont(data)

  const loadSampleEvents: LoadSampleEvent[] = Object.entries(samples).map(
    ([key, value]) => ({
      type: "loadSample",
      sampleID: Number(key),
      data: value.buffer as ArrayBuffer,
    })
  )

  const sampleParameterEvents: SampleParameterEvent[] = parameters.map(
    ({ parameter, range }) => ({ type: "sampleParameter", parameter, range })
  )

  return [
    ...loadSampleEvents.map((event) => ({ event, transfer: [event.data] })),
    ...sampleParameterEvents.map((event) => ({ event })),
  ]
}

function convertTime(value: number) {
  return Math.pow(2, value / 1200)
}

function timeCentToSec(value: number) {
  if (value <= -32768) {
    return 0
  }

  if (value < -12000) {
    value = -12000
  }

  if (value > 8000) {
    value = 8000
  }

  return convertTime(value)
}

function centibelToLinear(value: number) {
  return Math.pow(10, value / 200)
}
