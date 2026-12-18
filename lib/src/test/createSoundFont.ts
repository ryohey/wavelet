// Builds a minimal SoundFont 2 binary for tests.

import { generatorIndex, GeneratorName } from "../soundfont/generator"
import { Modulator } from "../soundfont/modulator"

export type TestGenerator =
  | [GeneratorName, number]
  | ["keyRange" | "velRange", [number, number]]

export interface TestZone {
  generators: TestGenerator[]
  modulators?: Modulator[]
}

export interface TestPreset {
  name: string
  preset: number
  bank: number
  zones: TestZone[]
}

export interface TestInstrument {
  name: string
  zones: TestZone[]
}

export interface TestSample {
  name: string
  data: Int16Array
  loopStart: number
  loopEnd: number
  sampleRate: number
  originalPitch: number
  pitchCorrection: number
}

class Writer {
  private bytes: number[] = []

  u8(v: number) {
    this.bytes.push(v & 0xff)
  }
  u16(v: number) {
    this.u8(v)
    this.u8(v >> 8)
  }
  i16(v: number) {
    this.u16(v < 0 ? v + 0x10000 : v)
  }
  u32(v: number) {
    this.u16(v & 0xffff)
    this.u16(v >>> 16)
  }
  str(s: string, length: number) {
    for (let i = 0; i < length; i++) {
      this.u8(i < s.length ? s.charCodeAt(i) : 0)
    }
  }
  append(data: number[]) {
    this.bytes.push(...data)
  }
  get data() {
    return this.bytes
  }
}

const chunk = (id: string, body: number[]) => {
  const w = new Writer()
  w.str(id, 4)
  w.u32(body.length)
  w.append(body)
  if (body.length % 2 === 1) {
    w.u8(0)
  }
  return w.data
}

const list = (type: string, chunks: number[][]) => {
  const w = new Writer()
  w.str(type, 4)
  chunks.forEach((c) => w.append(c))
  return chunk("LIST", w.data)
}

const writeGenerators = (w: Writer, gens: TestGenerator[]) => {
  for (const [name, value] of gens) {
    w.u16(generatorIndex[name])
    if (Array.isArray(value)) {
      w.u8(value[0])
      w.u8(value[1])
    } else {
      w.i16(value)
    }
  }
}

const writeModulators = (w: Writer, mods: Modulator[]) => {
  for (const m of mods) {
    w.u16(m.source)
    w.u16(m.destination)
    w.i16(m.amount)
    w.u16(m.amountSource)
    w.u16(m.transform)
  }
}

export const createSoundFont = ({
  presets,
  instruments,
  samples,
}: {
  presets: TestPreset[]
  instruments: TestInstrument[]
  samples: TestSample[]
}): Uint8Array => {
  // sample data
  const smpl = new Writer()
  const sampleOffsets: number[] = []
  let offset = 0
  for (const s of samples) {
    sampleOffsets.push(offset)
    s.data.forEach((v) => smpl.i16(v))
    for (let i = 0; i < 46; i++) {
      smpl.i16(0)
    }
    offset += s.data.length + 46
  }

  const phdr = new Writer()
  const pbag = new Writer()
  const pmod = new Writer()
  const pgen = new Writer()
  let bagIndex = 0
  let genIndex = 0
  let modIndex = 0
  for (const p of presets) {
    phdr.str(p.name, 20)
    phdr.u16(p.preset)
    phdr.u16(p.bank)
    phdr.u16(bagIndex)
    phdr.u32(0)
    phdr.u32(0)
    phdr.u32(0)
    for (const z of p.zones) {
      pbag.u16(genIndex)
      pbag.u16(modIndex)
      writeGenerators(pgen, z.generators)
      writeModulators(pmod, z.modulators ?? [])
      genIndex += z.generators.length
      modIndex += z.modulators?.length ?? 0
      bagIndex++
    }
  }
  phdr.str("EOP", 20)
  phdr.u16(0)
  phdr.u16(0)
  phdr.u16(bagIndex)
  phdr.u32(0)
  phdr.u32(0)
  phdr.u32(0)
  pbag.u16(genIndex)
  pbag.u16(modIndex)
  pgen.u32(0)
  writeModulators(pmod, [
    { source: 0, destination: 0, amount: 0, amountSource: 0, transform: 0 },
  ])

  const inst = new Writer()
  const ibag = new Writer()
  const imod = new Writer()
  const igen = new Writer()
  bagIndex = 0
  genIndex = 0
  modIndex = 0
  for (const instrument of instruments) {
    inst.str(instrument.name, 20)
    inst.u16(bagIndex)
    for (const z of instrument.zones) {
      ibag.u16(genIndex)
      ibag.u16(modIndex)
      writeGenerators(igen, z.generators)
      writeModulators(imod, z.modulators ?? [])
      genIndex += z.generators.length
      modIndex += z.modulators?.length ?? 0
      bagIndex++
    }
  }
  inst.str("EOI", 20)
  inst.u16(bagIndex)
  ibag.u16(genIndex)
  ibag.u16(modIndex)
  igen.u32(0)
  writeModulators(imod, [
    { source: 0, destination: 0, amount: 0, amountSource: 0, transform: 0 },
  ])

  const shdr = new Writer()
  samples.forEach((s, i) => {
    const start = sampleOffsets[i]
    shdr.str(s.name, 20)
    shdr.u32(start)
    shdr.u32(start + s.data.length)
    shdr.u32(start + s.loopStart)
    shdr.u32(start + s.loopEnd)
    shdr.u32(s.sampleRate)
    shdr.u8(s.originalPitch)
    shdr.u8(s.pitchCorrection < 0 ? s.pitchCorrection + 256 : s.pitchCorrection)
    shdr.u16(0)
    shdr.u16(1) // mono
  })
  shdr.str("EOS", 20)
  for (let i = 0; i < 26; i++) {
    shdr.u8(0)
  }

  const ifil = new Writer()
  ifil.u16(2)
  ifil.u16(4)

  const body = new Writer()
  body.str("sfbk", 4)
  body.append(
    list("INFO", [chunk("ifil", ifil.data), chunk("INAM", strz("test"))])
  )
  body.append(list("sdta", [chunk("smpl", smpl.data)]))
  body.append(
    list("pdta", [
      chunk("phdr", phdr.data),
      chunk("pbag", pbag.data),
      chunk("pmod", pmod.data),
      chunk("pgen", pgen.data),
      chunk("inst", inst.data),
      chunk("ibag", ibag.data),
      chunk("imod", imod.data),
      chunk("igen", igen.data),
      chunk("shdr", shdr.data),
    ])
  )
  return new Uint8Array(chunk("RIFF", body.data))
}

const strz = (s: string) => {
  const bytes = Array.from(s, (c) => c.charCodeAt(0))
  bytes.push(0)
  if (bytes.length % 2 === 1) {
    bytes.push(0)
  }
  return bytes
}

export const sineWave = (length: number, period: number, amplitude = 16000) =>
  Int16Array.from({ length }, (_, i) =>
    Math.round(Math.sin((2 * Math.PI * i) / period) * amplitude)
  )
