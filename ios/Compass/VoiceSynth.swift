import Foundation

/// Written by the main thread, read by the audio thread. Plain numbers only, no allocations.
struct VoiceControl {
    var active = false
    /// Bumped by the main thread when the voice starts playing a different hazard.
    /// The synth then fades out quickly and starts the new sound from silence.
    var generation: UInt32 = 0
    var typeIndex = HazardType.object.rawValue
    /// Subtle harmonic pitch multiplier per simultaneous voice so two objects stay distinct in space.
    var pitchScale: Float = 1.0
    /// False = calm continuous sound field; true = soft alternating organic wooden/marimba tap.
    var tapMode: Bool = false
    /// Incremented on the main thread to trigger one crisp wooden tap when `tapMode` is true.
    var tapTrigger: UInt32 = 0
    var params = VoiceParams(gain: 0, cutoff: 1000, breathHz: 0.25, breathDepth: 0, pulseHz: 2, pulseDepth: 0)
}

/// Synthesises one voice. Wall and object are continuous "sound fields": a harmonic tone
/// (optionally with a second note a fifth up) plus noise, through a low-pass filter whose
/// cutoff opens as the hazard gets closer, with a slow swell and, very close, soft taps.
/// Drop is a falling tone that repeats.
///
/// Matches the voice code in prototype/sound-lab.html. Only the audio thread calls render().
/// Never allocate, lock or read SoundConfig in here.
final class VoiceSynth {
    private let control: UnsafeMutablePointer<VoiceControl>
    private let specs: [ToneSpec]
    private let harmonics: [SIMD4<Float>]
    private let dt: Float
    private let sampleRate: Float
    private let smoothK: Float    // about 35 ms: smooths active parameter changes, no zipper noise
    private let releaseK: Float   // about 220 ms: silky crossfade-out when a voice is released
    private let switchK: Float    // about 18 ms: fallback quick fade if a busy slot must be reused

    private var generation: UInt32 = 0
    private var type = HazardType.object.rawValue
    private var pitchScale: Float = 1.0
    private var switching = false
    private var gain: Float = 0
    private var cutoff: Float = 1000
    private var breathDepth: Float = 0
    private var pulseDepth: Float = 0
    private var phase1: Float = 0
    private var phase2: Float = 0
    private var breathPhase: Float = 0
    private var pulsePhase: Float = 0
    private var noteTime: Float = 10
    private var lastTapTrigger: UInt32 = 0
    private var tapTime: Float = 10
    private var noiseState: UInt32 = 0x1234_5678
    private var filter = Biquad()
    private var appliedCutoff: Float = -1
    private var filterCountdown = 0

    init(control: UnsafeMutablePointer<VoiceControl>, specs: [ToneSpec], sampleRate: Float, seed: UInt32 = 0x1234_5678) {
        self.control = control
        self.specs = specs
        self.sampleRate = sampleRate
        self.dt = 1 / sampleRate
        self.smoothK = 1 - exp(-1 / (0.035 * sampleRate))
        self.releaseK = 1 - exp(-1 / (0.22 * sampleRate))
        self.switchK = 1 - exp(-1 / (0.018 * sampleRate))
        self.noiseState = seed
        self.harmonics = specs.map { spec in
            let sum = spec.harmonics.sum()
            return sum > 0 ? spec.harmonics / sum : SIMD4<Float>(1, 0, 0, 0)
        }
        adopt(control.pointee)
    }

    /// Starts a new sound from silence.
    private func adopt(_ c: VoiceControl) {
        generation = c.generation
        type = min(max(c.typeIndex, 0), specs.count - 1)
        pitchScale = max(0.5, min(2.0, c.pitchScale))
        cutoff = c.params.cutoff
        breathDepth = c.params.breathDepth
        pulseDepth = c.params.pulseDepth
        breathPhase = 0
        pulsePhase = 0.999     // a drop plays its first note at once
        noteTime = 10
        tapTime = 10
        filter.reset()
        appliedCutoff = -1
        filterCountdown = 0
    }

    func render(frameCount: Int, into out: UnsafeMutablePointer<Float>) {
        let c = control.pointee
        let p = c.params
        if c.generation != generation {
            if gain > 0.0005 && !c.tapMode { switching = true } else { gain = 0; adopt(c) }
        }
        if c.tapTrigger != lastTapTrigger {
            lastTapTrigger = c.tapTrigger
            tapTime = 0
            phase1 = 0
            phase2 = 0
            if c.tapMode && c.active {
                // Snap gain cleanly toward target before attack so the tap begins crisply at 0 envelope.
                gain = max(gain, p.gain)
            }
        }
        let twoPi = 2 * Float.pi

        for i in 0..<frameCount {
            if switching {
                gain -= gain * switchK
                if gain < 0.0005 {
                    gain = 0
                    switching = false
                    adopt(c)
                }
            } else if c.active {
                gain += (p.gain - gain) * smoothK
            } else {
                gain -= gain * releaseK
            }
            if gain < 0.00002 && !c.active && (!c.tapMode || tapTime >= 0.13) {
                out[i] = 0
                continue
            }

            cutoff += (p.cutoff - cutoff) * smoothK
            breathDepth += (p.breathDepth - breathDepth) * smoothK
            pulseDepth += (p.pulseDepth - pulseDepth) * smoothK
            if filterCountdown <= 0 {
                if abs(cutoff - appliedCutoff) > 1 {
                    filter.setLowpass(cutoff: cutoff, sampleRate: sampleRate)
                    appliedCutoff = cutoff
                }
                filterCountdown = 32
            }
            filterCountdown -= 1

            let spec = specs[type]
            var frequency = spec.pulsed ? spec.frequency : spec.frequency * pitchScale

            if c.tapMode && !spec.pulsed {
                // Organic wooden/marimba tap (~130 ms): crisp 3 ms attack + woody decay + complete silence between taps.
                let tapLength: Float = 0.13
                if tapTime < tapLength {
                    let attack: Float = 0.003
                    let env: Float
                    if tapTime < attack {
                        env = tapTime / attack
                    } else {
                        let decay = exp(-(tapTime - attack) / 0.032)
                        let tail = max(0, 1 - (tapTime - (tapLength - 0.015)) / 0.015)
                        env = decay * min(1, tail)
                    }
                    let h = harmonics[type]
                    var tone = h.x * sin(phase1) + h.y * sin(2 * phase1) + h.z * sin(3 * phase1) + h.w * sin(4 * phase1)
                    if spec.chordRatio > 0 && spec.chordMix > 0 {
                        tone += spec.chordMix * (h.x * sin(phase2) + h.y * sin(2 * phase2) + h.z * sin(3 * phase2) + h.w * sin(4 * phase2))
                        tone /= 1 + spec.chordMix
                    }
                    noiseState = noiseState &* 1_664_525 &+ 1_013_904_223
                    let noise = Float(noiseState >> 8) / Float(1 << 24) * 2 - 1
                    // Tiny 5 ms woody mallet knock at attack gives sharp pinpoint HRTF localization.
                    let mallet: Float = tapTime < 0.005 ? (1 - tapTime / 0.005) * 0.22 : 0
                    let mixed = tone * (1 - spec.noise) + noise * (spec.noise + mallet)
                    out[i] = filter.process(mixed) * gain * env * 1.25

                    phase1 += twoPi * frequency * dt
                    if phase1 >= twoPi { phase1 -= twoPi }
                    phase2 += twoPi * frequency * spec.chordRatio * dt
                    if phase2 >= twoPi { phase2 -= twoPi }
                } else {
                    out[i] = 0
                }
                tapTime += dt
                continue
            }

            pulsePhase += p.pulseHz * dt
            let newPulse = pulsePhase >= 1
            if newPulse { pulsePhase -= 1 }

            let pulseMul: Float
            if spec.pulsed {
                // Drop: one falling note per pulse.
                if newPulse { noteTime = 0 }
                let length = max(0.02, spec.noteMs / 1000)
                if noteTime < length {
                    frequency *= pow(spec.glide, noteTime / length)
                    let attack: Float = 0.005
                    var env = noteTime < attack ? noteTime / attack : 1 - (noteTime - attack) / (length - attack)
                    env *= env
                    pulseMul = env
                } else {
                    pulseMul = 0
                }
                noteTime += dt
            } else {
                // Field: soft taps that grow in as you get very close.
                let tap = 0.5 + 0.5 * cos(twoPi * pulsePhase)
                pulseMul = 1 - pulseDepth + pulseDepth * tap * tap * tap
            }

            breathPhase += p.breathHz * dt
            if breathPhase >= 1 { breathPhase -= 1 }
            let breathMul = 1 - breathDepth * (0.5 - 0.5 * cos(twoPi * breathPhase))

            let h = harmonics[type]
            var tone = h.x * sin(phase1) + h.y * sin(2 * phase1) + h.z * sin(3 * phase1) + h.w * sin(4 * phase1)
            if spec.chordRatio > 0 && spec.chordMix > 0 {
                tone += spec.chordMix * (h.x * sin(phase2) + h.y * sin(2 * phase2) + h.z * sin(3 * phase2) + h.w * sin(4 * phase2))
                tone /= 1 + spec.chordMix
            }
            noiseState = noiseState &* 1_664_525 &+ 1_013_904_223
            let noise = Float(noiseState >> 8) / Float(1 << 24) * 2 - 1
            let mixed = tone * (1 - spec.noise) + noise * spec.noise
            out[i] = filter.process(mixed) * gain * breathMul * pulseMul

            phase1 += twoPi * frequency * dt
            if phase1 >= twoPi { phase1 -= twoPi }
            phase2 += twoPi * frequency * spec.chordRatio * dt
            if phase2 >= twoPi { phase2 -= twoPi }
        }
    }
}

/// Standard low-pass biquad (Butterworth, Q = 0.707), same as the Web Audio filter in the Sound Lab.
struct Biquad {
    private var b0: Float = 1, b1: Float = 0, b2: Float = 0, a1: Float = 0, a2: Float = 0
    private var x1: Float = 0, x2: Float = 0, y1: Float = 0, y2: Float = 0

    mutating func setLowpass(cutoff: Float, sampleRate: Float, q: Float = 0.7071) {
        let w0 = 2 * Float.pi * min(max(cutoff, 20), sampleRate * 0.45) / sampleRate
        let alpha = sin(w0) / (2 * q)
        let cosw = cos(w0)
        let a0 = 1 + alpha
        b0 = (1 - cosw) / 2 / a0
        b1 = (1 - cosw) / a0
        b2 = b0
        a1 = -2 * cosw / a0
        a2 = (1 - alpha) / a0
    }

    mutating func reset() {
        x1 = 0; x2 = 0; y1 = 0; y2 = 0
    }

    mutating func process(_ x: Float) -> Float {
        let y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2
        x2 = x1; x1 = x
        y2 = y1; y1 = y
        return y
    }
}
