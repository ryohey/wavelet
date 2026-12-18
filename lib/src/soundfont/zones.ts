import { ParseResult } from "@ryohey/sf2parser"
import type {
  GeneratorList,
  ModulatorList,
} from "@ryohey/sf2parser/bin/Structs"
import { GeneratorName, GeneratorNames, GeneratorValues } from "./generator"
import { Modulator } from "./modulator"

export interface KeyRange {
  lo: number
  hi: number
}

export interface Zone {
  generators: GeneratorValues
  keyRange?: KeyRange
  velRange?: KeyRange
  modulators: Modulator[]
}

export interface ZoneList {
  globalZone?: Zone
  // zones which have the terminal generator (instrument or sampleID)
  zones: Zone[]
}

type RangeLike = { lo: number; hi: number }

const isRange = (value: unknown): value is RangeLike =>
  typeof value === "object" && value !== null && "lo" in value && "hi" in value

const createZone = (
  generators: readonly GeneratorList[],
  modulators: readonly ModulatorList[]
): Zone => {
  const zone: Zone = { generators: {}, modulators: [] }

  for (const gen of generators) {
    const name: GeneratorName | undefined = GeneratorNames[gen.code]
    if (name === undefined) {
      continue
    }
    const value = gen.value
    switch (name) {
      case "keyRange":
      case "velRange":
        if (isRange(value)) {
          zone[name] = { lo: value.lo, hi: value.hi }
        }
        break
      default:
        if (isRange(value)) {
          // The parser reads some word-sized generators (keynum, velocity) as a range.
          // Restore the little-endian word value.
          zone.generators[name] = value.lo | (value.hi << 8)
        } else {
          zone.generators[name] = value
        }
        break
    }
  }

  for (const mod of modulators) {
    zone.modulators.push({
      source: mod.sourceOper,
      destination: mod.destinationOper,
      amount: typeof mod.value === "number" ? mod.value : 0,
      amountSource: mod.amountSourceOper,
      transform: mod.transOper,
    })
  }

  return zone
}

// Splits zones into the global zone and the others (section 7.3 and 7.7).
// The first zone without the terminal generator is the global zone.
// Other zones without the terminal generator are ignored.
const splitZones = (
  zones: Zone[],
  terminal: "instrument" | "sampleID"
): ZoneList => {
  const hasTerminal = (zone: Zone) => zone.generators[terminal] !== undefined
  const first = zones[0]
  return {
    globalZone: first !== undefined && !hasTerminal(first) ? first : undefined,
    zones: zones.filter(hasTerminal),
  }
}

const range = (start: number, end: number) =>
  Array.from({ length: Math.max(0, end - start) }, (_, i) => start + i)

export const getPresetZoneList = (
  parsed: ParseResult,
  presetIndex: number
): ZoneList => {
  const header = parsed.presetHeaders[presetIndex]
  const nextHeader = parsed.presetHeaders[presetIndex + 1]
  const bagEnd = nextHeader?.presetBagIndex ?? parsed.presetZone.length

  const zones = range(header.presetBagIndex, bagEnd).map((bagIndex) => {
    const bag = parsed.presetZone[bagIndex]
    const nextBag = parsed.presetZone[bagIndex + 1]
    return createZone(
      parsed.presetGenerators.slice(
        bag.presetGeneratorIndex,
        nextBag?.presetGeneratorIndex ?? parsed.presetGenerators.length
      ),
      parsed.presetModulators.slice(
        bag.presetModulatorIndex,
        nextBag?.presetModulatorIndex ?? parsed.presetModulators.length
      )
    )
  })

  return splitZones(zones, "instrument")
}

export const getInstrumentZoneList = (
  parsed: ParseResult,
  instrumentIndex: number
): ZoneList => {
  const instrument = parsed.instruments[instrumentIndex]
  const nextInstrument = parsed.instruments[instrumentIndex + 1]
  const bagEnd =
    nextInstrument?.instrumentBagIndex ?? parsed.instrumentZone.length

  const zones = range(instrument.instrumentBagIndex, bagEnd).map((bagIndex) => {
    const bag = parsed.instrumentZone[bagIndex]
    const nextBag = parsed.instrumentZone[bagIndex + 1]
    return createZone(
      parsed.instrumentGenerators.slice(
        bag.instrumentGeneratorIndex,
        nextBag?.instrumentGeneratorIndex ?? parsed.instrumentGenerators.length
      ),
      parsed.instrumentModulators.slice(
        bag.instrumentModulatorIndex,
        nextBag?.instrumentModulatorIndex ?? parsed.instrumentModulators.length
      )
    )
  })

  return splitZones(zones, "sampleID")
}
