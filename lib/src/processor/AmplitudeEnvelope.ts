// Volume envelope parameters in seconds (and linear sustain level).
// Kept for compatibility. The playback uses VolumeEnvelope in Envelope.ts.
export interface AmplitudeEnvelopeParameter {
  attackTime: number
  holdTime: number
  decayTime: number
  sustainLevel: number // 0 to 1
  releaseTime: number
}
