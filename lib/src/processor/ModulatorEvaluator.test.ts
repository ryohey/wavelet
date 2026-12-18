import { GeneratorCount, generatorIndex as G } from "../soundfont/generator"
import {
  DefaultModulators,
  ModulatorCurve,
  modulatorSource,
} from "../soundfont/modulator"
import { ControllerState } from "./ControllerState"
import {
  evaluateModulators,
  evaluateModulatorSource,
  NoteContext,
} from "./ModulatorEvaluator"

const createContext = (velocity = 127, key = 60): NoteContext => ({
  key,
  velocity,
  controllers: new ControllerState(),
})

const evaluateDefaults = (context: NoteContext) => {
  const output = new Float64Array(GeneratorCount)
  evaluateModulators(DefaultModulators, context, output)
  return output
}

describe("evaluateModulatorSource", () => {
  it("maps controllers with curves, direction and polarity", () => {
    const context = createContext()
    const cc = (options: {
      negative?: boolean
      bipolar?: boolean
      curve?: number
    }) => modulatorSource({ index: 20, isCC: true, ...options })

    context.controllers.setCC(20, 127)
    expect(evaluateModulatorSource(cc({}), context)).toBe(1)
    expect(evaluateModulatorSource(cc({ negative: true }), context)).toBe(0)
    expect(
      evaluateModulatorSource(cc({ curve: ModulatorCurve.concave }), context)
    ).toBe(1)

    context.controllers.setCC(20, 0)
    expect(
      evaluateModulatorSource(cc({ curve: ModulatorCurve.convex }), context)
    ).toBe(0)
    expect(evaluateModulatorSource(cc({ bipolar: true }), context)).toBe(-1)

    context.controllers.setCC(20, 64)
    expect(evaluateModulatorSource(cc({ bipolar: true }), context)).toBe(0)
    expect(
      evaluateModulatorSource(cc({ curve: ModulatorCurve.switch }), context)
    ).toBe(1)
    // concave is below linear, convex is above linear
    const concave = evaluateModulatorSource(
      cc({ curve: ModulatorCurve.concave }),
      context
    )!
    const convex = evaluateModulatorSource(
      cc({ curve: ModulatorCurve.convex }),
      context
    )!
    expect(concave).toBeLessThan(64 / 127)
    expect(convex).toBeGreaterThan(64 / 127)
  })

  it("rejects invalid sources", () => {
    const context = createContext()
    // CC 0 (bank select) and the link source are not supported
    expect(
      evaluateModulatorSource(
        modulatorSource({ index: 0, isCC: true }),
        context
      )
    ).toBeUndefined()
    expect(
      evaluateModulatorSource(modulatorSource({ index: 127 }), context)
    ).toBeUndefined()
    // "no controller" is treated as 1
    expect(evaluateModulatorSource(0, context)).toBe(1)
  })
})

describe("default modulators", () => {
  it("does not attenuate at full velocity, volume and expression", () => {
    const context = createContext(127)
    context.controllers.setCC(7, 127)
    const output = evaluateDefaults(context)
    expect(output[G.initialAttenuation]).toBeCloseTo(0)
    expect(output[G.initialFilterFc]).toBeCloseTo(0)
    expect(output[G.pan]).toBeCloseTo(0)
    expect(output[G.fineTune]).toBeCloseTo(0)
  })

  it("attenuates by velocity with the concave curve", () => {
    const context = createContext(64)
    context.controllers.setCC(7, 127)
    const output = evaluateDefaults(context)
    // about 40 * log10(64 / 127) dB
    expect(output[G.initialAttenuation] / 10).toBeCloseTo(
      -40 * Math.log10(64 / 127),
      0
    )
    // velocity to filter cutoff: -2400 cents at velocity 0
    expect(output[G.initialFilterFc]).toBeCloseTo((-2400 * 63) / 127)
  })

  it("follows volume, pan, modulation and pitch bend controllers", () => {
    const context = createContext(127)
    const { controllers } = context
    controllers.setCC(7, 0)
    controllers.setCC(10, 0)
    controllers.setCC(1, 127)
    controllers.setPitchWheel(16383)
    controllers.setPitchWheelSensitivity(12)
    const output = evaluateDefaults(context)
    expect(output[G.initialAttenuation]).toBeGreaterThanOrEqual(960)
    expect(output[G.pan]).toBeCloseTo(-500)
    expect(output[G.vibLfoToPitch]).toBeCloseTo(50)
    expect(output[G.fineTune]).toBeCloseTo(1200, -1)

    controllers.setPitchWheel(0)
    controllers.setPitchWheelSensitivity(2)
    expect(evaluateDefaults(context)[G.fineTune]).toBeCloseTo(-200)
  })
})
