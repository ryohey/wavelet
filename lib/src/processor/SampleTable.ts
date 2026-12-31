import { SampleParameter, SampleRange } from "../SynthEvent"

export type SampleTableItem = SampleParameter & {
  velRange: [number, number]
}

export type Sample = SampleParameter & {
  buffer: Float32Array
}

const RHYTHM_BANK = 128

export class SampleTable {
  private samples: {
    [sampleID: number]: Float32Array
  } = {}

  private sampleParameters: {
    [bank: number]: {
      [instrument: number]: { [pitch: number]: SampleTableItem[] }
    }
  } = {}

  addSample(data: Float32Array, sampleID: number) {
    this.samples[sampleID] = data
  }

  addSampleParameter(parameter: SampleParameter, range: SampleRange) {
    const { bank, instrument, keyRange, velRange } = range
    for (let i = keyRange[0]; i <= keyRange[1]; i++) {
      if (this.sampleParameters[bank] === undefined) {
        this.sampleParameters[bank] = {}
      }
      if (this.sampleParameters[bank][instrument] === undefined) {
        this.sampleParameters[bank][instrument] = {}
      }
      if (this.sampleParameters[bank][instrument][i] === undefined) {
        this.sampleParameters[bank][instrument][i] = []
      }
      this.sampleParameters[bank][instrument][i].push({
        ...parameter,
        velRange,
      })
    }
  }

  // Returns the parameters of the preset, or of a substitute if the SoundFont
  // does not have it.
  private getInstrument(bank: number, instrument: number) {
    const exact = this.sampleParameters[bank]?.[instrument]
    if (exact !== undefined) {
      return exact
    }
    if (bank === RHYTHM_BANK) {
      // the standard drum kit
      return this.sampleParameters[RHYTHM_BANK]?.[0]
    }
    // The same program of the melodic bank with the lowest number (bank 0 first).
    // Integer keys are enumerated in ascending order.
    for (const key in this.sampleParameters) {
      if (Number(key) !== RHYTHM_BANK) {
        const substitute = this.sampleParameters[key][instrument]
        if (substitute !== undefined) {
          return substitute
        }
      }
    }
    return undefined
  }

  getSamples(
    bank: number,
    instrument: number,
    pitch: number,
    velocity: number
  ): Sample[] {
    const parameters =
      this.getInstrument(bank, instrument)?.[pitch]?.filter(
        (s) => velocity >= s.velRange[0] && velocity <= s.velRange[1]
      ) ?? []

    const samples: Sample[] = []

    for (const parameter of parameters) {
      const buffer = this.samples[parameter.sampleID]
      if (buffer === undefined) {
        console.warn(`sample not found: ${parameter.sampleID}`)
        continue
      }
      samples.push({
        ...parameter,
        buffer,
      })
    }

    return samples
  }
}
