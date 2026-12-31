// Envelope generators of SoundFont 2.04 (see the envelope generators in section 8.1.2)
//
// Both envelopes have six phases: delay, attack, hold, decay, sustain and release.
// Phase durations are given in seconds and may change while the note is playing
// because they can be the destinations of modulators.

import { convex } from "../helper/math"

export enum EnvelopePhase {
  delay,
  attack,
  hold,
  decay,
  sustain,
  release,
  finished,
}

export interface EnvelopeTimes {
  delayTime: number
  attackTime: number
  holdTime: number
  decayTime: number
  releaseTime: number
}

export interface VolumeEnvelopeParameter extends EnvelopeTimes {
  // Attenuation of the sustain phase in dB (0 = peak level)
  sustainAttenuation: number
}

export interface ModulationEnvelopeParameter extends EnvelopeTimes {
  // 0 to 1
  sustainLevel: number
}

// The level of 96 dB below peak is regarded as silence (100% of the envelope range).
export const SilenceAttenuation = 96

const decibelToLinear = (db: number) => Math.pow(10, db / 20)
const linearToDecibel = (value: number) => 20 * Math.log10(value)

abstract class Envelope<P extends EnvelopeTimes> {
  protected _phase = EnvelopePhase.finished
  protected phaseTime = 0

  get phase() {
    return this._phase
  }

  get isFinished() {
    return this._phase === EnvelopePhase.finished
  }

  noteOn() {
    this.enter(EnvelopePhase.delay)
    this.onNoteOn()
  }

  noteOff() {
    if (
      this._phase === EnvelopePhase.release ||
      this._phase === EnvelopePhase.finished
    ) {
      return
    }
    this.onEnterRelease()
    this.enter(EnvelopePhase.release)
  }

  protected enter(phase: EnvelopePhase) {
    this._phase = phase
    this.phaseTime = 0
  }

  // Advances the envelope by `duration` seconds and returns the output value at the end.
  advance(duration: number, parameter: P): number {
    let remaining = duration
    // Each iteration either consumes the remaining time or moves to the next phase.
    for (let i = 0; i < 8 && remaining > 0; i++) {
      const phase = this._phase
      const consumed = this.step(remaining, parameter)
      remaining -= consumed
      // entering a new phase resets phaseTime in step()
      if (this._phase === phase) {
        this.phaseTime += consumed
      }
    }
    return this.value
  }

  // Processes the current phase for up to `duration` seconds.
  // Returns the time actually spent in the current phase.
  protected abstract step(duration: number, parameter: P): number
  protected abstract onNoteOn(): void
  protected abstract onEnterRelease(): void
  abstract get value(): number
}

// The volume envelope. The attack phase rises linearly in amplitude, the decay and
// release phases change linearly in dB (96 dB per decay/release time).
export class VolumeEnvelope extends Envelope<VolumeEnvelopeParameter> {
  // linear amplitude used during the attack phase
  private amplitude = 0
  // attenuation in dB used after the attack phase
  private attenuation = SilenceAttenuation

  protected onNoteOn() {
    this.amplitude = 0
    this.attenuation = SilenceAttenuation
  }

  protected onEnterRelease() {
    if (
      this._phase === EnvelopePhase.delay ||
      this._phase === EnvelopePhase.attack
    ) {
      this.attenuation =
        this.amplitude > 0
          ? Math.min(SilenceAttenuation, -linearToDecibel(this.amplitude))
          : SilenceAttenuation
    }
  }

  get value() {
    switch (this._phase) {
      case EnvelopePhase.delay:
      case EnvelopePhase.attack:
        return this.amplitude
      case EnvelopePhase.finished:
        return 0
      default:
        return decibelToLinear(-this.attenuation)
    }
  }

  protected step(duration: number, p: VolumeEnvelopeParameter): number {
    switch (this._phase) {
      case EnvelopePhase.delay: {
        const left = p.delayTime - this.phaseTime
        if (left <= duration) {
          this.enter(EnvelopePhase.attack)
          return Math.max(0, left)
        }
        return duration
      }
      case EnvelopePhase.attack: {
        const left = p.attackTime - this.phaseTime
        if (left <= duration) {
          this.amplitude = 1
          this.attenuation = 0
          this.enter(EnvelopePhase.hold)
          return Math.max(0, left)
        }
        this.amplitude = (this.phaseTime + duration) / p.attackTime
        return duration
      }
      case EnvelopePhase.hold: {
        const left = p.holdTime - this.phaseTime
        if (left <= duration) {
          this.enter(EnvelopePhase.decay)
          return Math.max(0, left)
        }
        return duration
      }
      case EnvelopePhase.decay: {
        const target = Math.max(0, p.sustainAttenuation)
        if (this.attenuation >= target) {
          this.attenuation = target
          this.enterSustain()
          return 0
        }
        const rate =
          p.decayTime > 0 ? SilenceAttenuation / p.decayTime : Infinity
        const left = (target - this.attenuation) / rate
        if (left <= duration) {
          this.attenuation = target
          this.enterSustain()
          return left
        }
        this.attenuation += rate * duration
        return duration
      }
      case EnvelopePhase.sustain: {
        // the sustain level can be modulated
        this.attenuation = Math.max(0, p.sustainAttenuation)
        if (this.attenuation >= SilenceAttenuation) {
          this.enter(EnvelopePhase.finished)
        }
        return duration
      }
      case EnvelopePhase.release: {
        const rate =
          p.releaseTime > 0 ? SilenceAttenuation / p.releaseTime : Infinity
        const left = (SilenceAttenuation - this.attenuation) / rate
        if (left <= duration) {
          this.attenuation = SilenceAttenuation
          this.enter(EnvelopePhase.finished)
          return left
        }
        this.attenuation += rate * duration
        return duration
      }
      case EnvelopePhase.finished:
        return duration
    }
  }

  private enterSustain() {
    if (this.attenuation >= SilenceAttenuation) {
      this.enter(EnvelopePhase.finished)
    } else {
      this.enter(EnvelopePhase.sustain)
    }
  }
}

// The modulation envelope. Its output is 0 to 1. The attack phase is convex, so that
// it is linear in Hz when applied to the pitch or the cutoff. Other phases are linear.
export class ModulationEnvelope extends Envelope<ModulationEnvelopeParameter> {
  private level = 0

  protected onNoteOn() {
    this.level = 0
  }

  protected onEnterRelease() {}

  get value() {
    return this.level
  }

  protected step(duration: number, p: ModulationEnvelopeParameter): number {
    switch (this._phase) {
      case EnvelopePhase.delay: {
        const left = p.delayTime - this.phaseTime
        if (left <= duration) {
          this.enter(EnvelopePhase.attack)
          return Math.max(0, left)
        }
        return duration
      }
      case EnvelopePhase.attack: {
        const left = p.attackTime - this.phaseTime
        if (left <= duration) {
          this.level = 1
          this.enter(EnvelopePhase.hold)
          return Math.max(0, left)
        }
        this.level = convex((this.phaseTime + duration) / p.attackTime)
        return duration
      }
      case EnvelopePhase.hold: {
        const left = p.holdTime - this.phaseTime
        if (left <= duration) {
          this.enter(EnvelopePhase.decay)
          return Math.max(0, left)
        }
        return duration
      }
      case EnvelopePhase.decay: {
        const target = Math.min(1, Math.max(0, p.sustainLevel))
        if (this.level <= target) {
          this.level = target
          this.enter(EnvelopePhase.sustain)
          return 0
        }
        const rate = p.decayTime > 0 ? 1 / p.decayTime : Infinity
        const left = (this.level - target) / rate
        if (left <= duration) {
          this.level = target
          this.enter(EnvelopePhase.sustain)
          return left
        }
        this.level -= rate * duration
        return duration
      }
      case EnvelopePhase.sustain:
        this.level = Math.min(1, Math.max(0, p.sustainLevel))
        return duration
      case EnvelopePhase.release: {
        const rate = p.releaseTime > 0 ? 1 / p.releaseTime : Infinity
        const left = this.level / rate
        if (left <= duration) {
          this.level = 0
          this.enter(EnvelopePhase.finished)
          return left
        }
        this.level -= rate * duration
        return duration
      }
      case EnvelopePhase.finished:
        return duration
    }
  }
}
