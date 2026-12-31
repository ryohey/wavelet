# Wavelet

The single AudioWorkletProcessor which plays midi

## Features

- Wavetable synthesizer
- Never stops the UI thread
- Ability to specify playback timing to prevent rhythm disruptions
- Multi-channel support
- Faster offline rendering

## SoundFont 2 support

Playback follows the synthesis model of the SoundFont 2.04 specification.

- Instrument and preset zones (global zones, key/velocity range intersection, preset generators added to instrument generators)
- Volume envelope (delay, attack, hold, decay, sustain, release, key number scaling)
- Modulation envelope to pitch and filter cutoff
- Resonant lowpass filter (`initialFilterFc`, `initialFilterQ`)
- Modulation LFO (to pitch, filter cutoff and volume) and vibrato LFO
- Modulators, including the default modulators (velocity, volume, expression, pan, modulation wheel, channel pressure, pitch wheel)
- Exclusive class, `keynum` and `velocity` generators, sample modes and address offsets

Some values follow what SoundFonts are made for (E-mu sound cards) and what FluidSynth and SpessaSynth do, rather than the text of the specification:

- `initialAttenuation` generators are applied at 40% (0.04 dB per unit)
- The default modulator from velocity to filter cutoff is not applied
- A preset missing in the requested bank is substituted by the same program of another bank (bank 0 first), and a missing drum kit by the standard kit

Not supported yet: modulators to sample address offsets, reverb and chorus effects (`reverbEffectsSend`, `chorusEffectsSend`), linked modulators, and 24-bit samples.
