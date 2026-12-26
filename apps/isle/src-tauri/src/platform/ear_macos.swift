// Isle's own ear: the open speech model Parakeet (NVIDIA, CC BY 4.0; tuned further by Moondream) on the Neural Engine.
// It hears a whole piece of sound at once, which is what makes it good: about 50 ms for up to 15 seconds. Sound comes in
// from speech_macos.rs and only words go out. Written from the published description of the model (a transducer that says
// for every step which piece of a word it hears and how many steps to go on).
import AVFoundation
import CoreML
import Foundation

private let RATE = 16000.0, ROOM = 240_000, STEP = 1280, WIDE = 1024, DEEP = 640, NONE = 8192

@available(macOS 14.0, *)
private final class Ear: @unchecked Sendable {
    /// A piece of a word: which one, at which step, how many steps long, how sure.
    struct Bit { var id: Int, at: Int, long: Int, sure: Float }
    private let sound: MLModel, listen: MLModel, speak: MLModel, choose: MLModel, words: [Int: String]

    init(_ dir: URL) throws {
        func part(_ n: String, _ on: MLComputeUnits) throws -> MLModel { let c = MLModelConfiguration(); c.computeUnits = on; return try MLModel(contentsOf: dir.appendingPathComponent("\(n).mlmodelc"), configuration: c) }
        sound = try part("Preprocessor", .cpuOnly); speak = try part("Decoder", .cpuOnly); choose = try part("JointDecisionv3", .cpuOnly)
        listen = try part("Encoder", .cpuAndNeuralEngine)
        guard let j = try JSONSerialization.jsonObject(with: Data(contentsOf: dir.appendingPathComponent("parakeet_vocab.json"))) as? [String: String] else { throw CocoaError(.fileReadCorruptFile) }
        words = Dictionary(j.compactMap { k, v in Int(k).map { ($0, v) } }, uniquingKeysWith: { a, _ in a })
        _ = try hear([Float](repeating: 0, count: STEP * 4)) // the first time is slow, so it is not the person's
    }

    private func floats(_ shape: [NSNumber]) throws -> MLMultiArray { let a = try MLMultiArray(shape: shape, dataType: .float32); memset(a.dataPointer, 0, a.count * 4); return a }
    private func whole(_ v: Int, _ shape: [NSNumber]) throws -> MLMultiArray { let a = try MLMultiArray(shape: shape, dataType: .int32); a[0] = NSNumber(value: v); return a }
    private func ask(_ m: MLModel, _ given: [String: MLMultiArray]) throws -> (String) throws -> MLMultiArray {
        let r = try m.prediction(from: MLDictionaryFeatureProvider(dictionary: given))
        return { n in guard let a = r.featureValue(for: n)?.multiArrayValue else { throw CocoaError(.featureUnsupported) }; return a }
    }

    private func bits(_ x: ArraySlice<Float>) throws -> [Bit] {
        let n = min(x.count, ROOM); if n < STEP * 2 { return [] }
        let a = try floats([1, NSNumber(value: ROOM)]); x.withUnsafeBufferPointer { _ = memcpy(a.dataPointer, $0.baseAddress!, n * 4) }
        let mel = try ask(sound, ["audio_signal": a, "audio_length": whole(n, [1])])
        let heard = try ask(listen, ["mel": mel("mel"), "mel_length": mel("mel_length")])
        let out = try heard("encoder"), steps = try heard("encoder_length")[0].intValue, by = out.strides.map(\.intValue)
        guard out.dataType == .float32, steps <= out.shape[2].intValue else { throw CocoaError(.featureUnsupported) }
        let from = out.dataPointer.assumingMemoryBound(to: Float.self), one = try floats([1, NSNumber(value: WIDE), 1]), to = one.dataPointer.assumingMemoryBound(to: Float.self), apart = one.strides[1].intValue
        var h = try floats([2, 1, NSNumber(value: DEEP)]), c = try floats([2, 1, NSNumber(value: DEEP)])
        let single = try whole(1, [1])
        func after(_ id: Int) throws -> MLMultiArray { let r = try ask(speak, ["targets": whole(id, [1, 1]), "target_length": single, "h_in": h, "c_in": c]); h = try r("h_out"); c = try r("c_out"); return try r("decoder") }
        var said: [Bit] = [], state = try after(NONE), t = 0, stay = 0
        while t < steps {
            for i in 0..<WIDE { to[i * apart] = from[i * by[1] + t * by[2]] }
            let r = try ask(choose, ["encoder_step": one, "decoder_step": state]); let id = try r("token_id")[0].intValue; var on = try r("duration")[0].intValue
            if id == NONE { t += max(1, on); stay = 0; continue }
            said.append(Bit(id: id, at: t, long: on, sure: try r("token_prob")[0].floatValue)); state = try after(id)
            stay = on == 0 ? stay + 1 : 0; if stay >= 8 { on = 1; stay = 0 }; t += on
        }
        return said
    }
    private func text(_ b: [Bit]) -> String { b.compactMap { words[$0.id] }.filter { !$0.hasPrefix("<") }.joined().replacingOccurrences(of: "\u{2581}", with: " ").trimmingCharacters(in: .whitespaces) }

    /// How loud every step is, in decibels.
    private func levels(_ x: [Float]) -> [Float] {
        stride(from: 0, to: x.count, by: STEP).map { i in let p = x[i..<min(i + STEP, x.count)]; return 10 * log10(p.reduce(0) { $0 + $1 * $1 } / Float(p.count) + 1e-10) }
    }
    /// Up to 15 seconds. This kind of model sometimes stops listening in the middle, so where somebody spoke and it wrote
    /// nothing, that part is heard once more on its own.
    private func piece(_ x: [Float]) throws -> String {
        var b = try bits(x[...]); let v = levels(x), order = v.sorted(); guard !order.isEmpty else { return "" }
        let low = max(order[order.count / 10] + 9, order[order.count * 95 / 100] - 25, -62)
        var from = 0
        for _ in 0..<4 {
            var hole: Range<Int>?, a = from
            for (s, e) in b.filter({ $0.at >= from }).map({ ($0.at, $0.at + $0.long) }) + [(v.count, v.count)] {
                let end = min(s, v.count); if end - a >= 8, v[a..<end].filter({ $0 > low }).count >= 6 { hole = a..<end; break }; a = max(a, e)
            }
            guard let hole else { break }
            let start = max(0, hole.lowerBound - 1), more = try bits(x[(start * STEP)..<min(x.count, hole.upperBound * STEP)]).map { Bit(id: $0.id, at: $0.at + start, long: $0.long, sure: $0.sure) }
            let sure = more.reduce(0) { $0 + $1.sure } / Float(max(1, more.count))
            if more.count > 1, sure > 0.6 { b.insert(contentsOf: more, at: b.firstIndex { $0.at >= hole.upperBound } ?? b.count) }
            from = hole.upperBound
        }
        return text(b)
    }
    /// Any length: cut in the quietest place between 9 and 14.5 seconds.
    func hear(_ x: [Float]) throws -> String {
        var out: [String] = [], at = 0
        while x.count - at > ROOM {
            let from = at + 9 * 16000, v = levels(Array(x[from..<(at + 232_000)])), near = v.indices.min { i, j in (v[max(0, i - 1)] + v[i] + v[min(v.count - 1, i + 1)]) < (v[max(0, j - 1)] + v[j] + v[min(v.count - 1, j + 1)]) } ?? 0
            let cut = from + near * STEP + STEP / 2; out.append(try piece(Array(x[at..<cut]))); at = cut
        }
        out.append(try piece(Array(x[at...]))); return out.filter { !$0.isEmpty }.joined(separator: " ")
    }
}

/// To what the model wants: 16000 a second.
private func slower(_ p: UnsafePointer<Float>, _ n: Int, _ rate: Double) -> [Float]? {
    if rate == RATE { return Array(UnsafeBufferPointer(start: p, count: n)) }
    guard let a = AVAudioFormat(standardFormatWithSampleRate: rate, channels: 1), let b = AVAudioFormat(standardFormatWithSampleRate: RATE, channels: 1), let turn = AVAudioConverter(from: a, to: b),
          let i = AVAudioPCMBuffer(pcmFormat: a, frameCapacity: AVAudioFrameCount(n)), let o = AVAudioPCMBuffer(pcmFormat: b, frameCapacity: AVAudioFrameCount(Double(n) * RATE / rate) + 1024) else { return nil }
    i.frameLength = i.frameCapacity; i.floatChannelData![0].update(from: p, count: n)
    nonisolated(unsafe) var once: AVAudioPCMBuffer? = i
    turn.convert(to: o, error: nil) { _, state in guard let x = once else { state.pointee = .endOfStream; return nil }; once = nil; state.pointee = .haveData; return x }
    return Array(UnsafeBufferPointer(start: o.floatChannelData![0], count: Int(o.frameLength)))
}

/// Loads the model from its folder. Null when it cannot; `isle_ear_drop` lets go of it.
@_cdecl("isle_ear_open") public func earOpen(_ dir: UnsafePointer<CChar>) -> UnsafeMutableRawPointer? {
    guard #available(macOS 14.0, *) else { return nil }
    return autoreleasepool { (try? Ear(URL(fileURLWithPath: String(cString: dir)))).map { Unmanaged.passRetained($0).toOpaque() } }
}
/// The words in this sound, given to `say` before it returns. False when it could not be done.
@_cdecl("isle_ear_hear") public func earHear(_ e: UnsafeMutableRawPointer, _ p: UnsafePointer<Float>, _ n: Int, _ rate: Double, _ to: UnsafeMutableRawPointer, _ say: @convention(c) (UnsafeMutableRawPointer, UnsafePointer<CChar>) -> Void) -> Bool {
    guard #available(macOS 14.0, *) else { return false }
    return autoreleasepool {
        guard let x = slower(p, n, rate), let t = try? Unmanaged<Ear>.fromOpaque(e).takeUnretainedValue().hear(x) else { return false }
        t.withCString { say(to, $0) }; return true
    }
}
@_cdecl("isle_ear_drop") public func earDrop(_ e: UnsafeMutableRawPointer) { if #available(macOS 14.0, *) { Unmanaged<Ear>.fromOpaque(e).release() } }
