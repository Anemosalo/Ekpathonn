import ARKit
import CoreImage
import Foundation
import ImageIO
import simd

/// Periodically sends a small upright camera frame + LiDAR summary to the local Gemini backend
/// and caches the resulting SceneContext. Never blocks the 30 Hz ARKit loop, and gracefully
/// falls back to offline LiDAR if the server is unreachable or slow.
final class ContextAdvisor {
    /// True = fast updates (~1.8 s active / 4.5 s idle — fits gemini-decision-1 Free Tier & Paid Tier).
    /// False = conservative (~4.6 s active / 8.0 s idle — fits 15 RPM Flash-Lite Free Tier).
    var fastPolling: Bool = true
    /// Max image edge in pixels before JPEG upload.
    var maxImageDimension: CGFloat = 512
    /// JPEG compression quality (0…1).
    var jpegQuality: CGFloat = 0.65

    private var activeInterval: TimeInterval { fastPolling ? 1.8 : 4.6 }
    private var idleInterval: TimeInterval { fastPolling ? 4.5 : 8.0 }
    private var minTriggerInterval: TimeInterval { fastPolling ? 1.4 : 4.2 }
    private var policyTTL: TimeInterval { fastPolling ? 6.5 : 11.0 }

    var serverURL: String = "" {
        didSet {
            if serverURL != oldValue {
                cooldownUntil = 0
            }
        }
    }

    var onUpdate: (() -> Void)?

    private(set) var latestContext: SceneContext?
    private(set) var statusText: String = "Idle"

    private let encodeQueue = DispatchQueue(label: "com.example.compass.contextEncode", qos: .userInitiated)
    private let ciContext = CIContext(options: [.useSoftwareRenderer: false])
    private let colorSpace = CGColorSpaceCreateDeviceRGB()
    private let session: URLSession

    private var lastRequestTime: TimeInterval = -100
    private var lastRequestPos: SIMD2<Float> = .zero
    private var lastRequestYaw: Float = 0
    private var lastHazardCount: Int = 0
    private var cooldownUntil: TimeInterval = 0
    private var inFlight = false
    private var activeTask: URLSessionDataTask?
    private var generation = 0

    init() {
        let config = URLSessionConfiguration.ephemeral
        config.timeoutIntervalForRequest = 3.5
        config.timeoutIntervalForResource = 4.0
        config.waitsForConnectivity = false
        self.session = URLSession(configuration: config)
    }

    func reset() {
        generation &+= 1
        activeTask?.cancel()
        activeTask = nil
        inFlight = false
        latestContext = nil
        lastRequestTime = -100
        lastRequestPos = .zero
        lastHazardCount = 0
        cooldownUntil = 0
        statusText = "Idle"
    }

    /// Returns the latest SceneContext if it is still fresh, otherwise nil (offline fallback).
    func activeContext(at now: TimeInterval) -> SceneContext? {
        guard let ctx = latestContext else { return nil }
        if now - ctx.receivedAt > policyTTL {
            return nil
        }
        return ctx
    }

    /// Called on the main thread from the 30 Hz tick. Returns immediately; encodes and uploads off-main.
    func consider(frame: ARFrame, result: DepthResult, hazards: [Hazard], walkingSpeed: Float) {
        let now = frame.timestamp
        guard !inFlight else { return }
        if now < cooldownUntil { return }
        guard let endpoint = makeURL(path: "/context") else {
            if statusText != "Set server URL" {
                statusText = "Set server URL"
                onUpdate?()
            }
            return
        }

        let elapsed = now - lastRequestTime
        let moved = simd_distance(result.position, lastRequestPos)
        let yawDelta = abs(wrapRadians(result.bodyYaw - lastRequestYaw))
        let hazardDelta = abs(hazards.count - lastHazardCount)
        let significantChange = moved > 0.5 || yawDelta > 0.35 || hazardDelta >= 1
        let desiredInterval = (walkingSpeed > 0.25 || significantChange) ? activeInterval : idleInterval

        let shouldSend = elapsed >= desiredInterval || (significantChange && elapsed >= minTriggerInterval)
        guard shouldSend else { return }

        // Snapshot everything we need synchronously so we NEVER retain ARFrame across async work.
        let pixelBuffer = frame.capturedImage
        let (orientation, hfovRadians) = uprightOrientationAndHFOV(camera: frame.camera)
        let capturePos = result.position
        let captureForward = result.forward
        let captureTime = now
        let wallStart = ProcessInfo.processInfo.systemUptime
        let hazardPayloads = hazards.prefix(6).map { h in
            ContextHazardPayload(
                angleDeg: h.angle * 180 / .pi,
                distanceM: h.distance,
                type: h.type.label.lowercased(),
                remembered: h.remembered
            )
        }

        inFlight = true
        lastRequestTime = now
        lastRequestPos = result.position
        lastRequestYaw = result.bodyYaw
        lastHazardCount = hazards.count
        let reqGen = generation

        // Encode on utility queue; pixelBuffer is released immediately once JPEG bytes are built,
        // before the network request starts.
        encodeQueue.async { [weak self] in
            guard let self = self else { return }
            let jpegData = self.encodeJPEG(pixelBuffer: pixelBuffer, orientation: orientation)
            guard let jpegData = jpegData else {
                DispatchQueue.main.async {
                    guard self.generation == reqGen else { return }
                    self.inFlight = false
                    self.statusText = "Frame encode failed"
                    self.onUpdate?()
                }
                return
            }

            let payload = ContextRequestPayload(
                imageJpegB64: jpegData.base64EncodedString(),
                hfovDeg: hfovRadians * 180 / .pi,
                walkingSpeedMps: walkingSpeed,
                hazards: Array(hazardPayloads)
            )
            guard let body = try? JSONEncoder().encode(payload) else {
                DispatchQueue.main.async {
                    guard self.generation == reqGen else { return }
                    self.inFlight = false
                }
                return
            }

            var request = URLRequest(url: endpoint)
            request.httpMethod = "POST"
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
            request.httpBody = body

            let task = self.session.dataTask(with: request) { [weak self] data, response, error in
                guard let self = self else { return }
                let elapsedWall = max(0.01, ProcessInfo.processInfo.systemUptime - wallStart)
                let recvTimestamp = captureTime + elapsedWall
                self.handleResponse(
                    data: data,
                    response: response,
                    error: error,
                    capturePosition: capturePos,
                    captureForward: captureForward,
                    hfovRadians: hfovRadians,
                    capturedAt: captureTime,
                    receivedAt: recvTimestamp,
                    reqGen: reqGen
                )
            }
            DispatchQueue.main.async {
                guard self.generation == reqGen else { return }
                self.activeTask = task
                task.resume()
            }
        }
    }

    /// Tests GET /health and calls completion on the main thread with a human-readable status.
    func checkHealth(completion: @escaping (Bool, String) -> Void) {
        guard let url = makeURL(path: "/health") else {
            DispatchQueue.main.async { completion(false, "Invalid server URL") }
            return
        }
        var request = URLRequest(url: url)
        request.timeoutInterval = 3.0
        session.dataTask(with: request) { data, response, error in
            if let error = error {
                DispatchQueue.main.async {
                    completion(false, "Cannot reach server: \(error.localizedDescription)")
                }
                return
            }
            guard let http = response as? HTTPURLResponse, (200..<300).contains(http.statusCode),
                  let data = data,
                  let health = try? JSONDecoder().decode(HealthResponsePayload.self, from: data) else {
                let code = (response as? HTTPURLResponse)?.statusCode ?? 0
                DispatchQueue.main.async {
                    completion(false, "Server responded HTTP \(code)")
                }
                return
            }
            DispatchQueue.main.async {
                if health.hasKey {
                    completion(true, "Connected (\(health.model))")
                } else {
                    completion(false, "Server up, but GEMINI_API_KEY missing in backend/.env")
                }
            }
        }.resume()
    }

    /// On-demand "What am I looking at?" request (Step 6).
    /// Encodes a higher-detail 768 px upright JPEG off-main without retaining ARFrame,
    /// posts to POST /describe, and calls completion on the main thread.
    func describe(
        frame: ARFrame,
        hazards: [Hazard],
        language: CalloutLanguage,
        question: String? = nil,
        completion: @escaping (Result<DescribeResponsePayload, Error>) -> Void
    ) {
        guard let endpoint = makeURL(path: "/describe") else {
            DispatchQueue.main.async {
                completion(.failure(NSError(domain: "Compass", code: -1,
                                            userInfo: [NSLocalizedDescriptionKey: "Server URL is not set"])))
            }
            return
        }

        let pixelBuffer = frame.capturedImage
        let (orientation, _) = uprightOrientationAndHFOV(camera: frame.camera)
        let hazardPayloads = hazards.prefix(6).map { h in
            ContextHazardPayload(
                angleDeg: h.angle * 180 / .pi,
                distanceM: h.distance,
                type: h.isStepUp ? "step up" : h.type.label.lowercased(),
                remembered: h.remembered
            )
        }

        encodeQueue.async { [weak self] in
            guard let self = self else { return }
            guard let jpegData = self.encodeJPEG(
                pixelBuffer: pixelBuffer,
                orientation: orientation,
                maxDim: 768,
                quality: 0.72
            ) else {
                DispatchQueue.main.async {
                    completion(.failure(NSError(domain: "Compass", code: -2,
                                                userInfo: [NSLocalizedDescriptionKey: "Could not encode camera frame"])))
                }
                return
            }

            let payload = DescribeRequestPayload(
                imageJpegB64: jpegData.base64EncodedString(),
                language: language.rawValue,
                question: question,
                hazards: Array(hazardPayloads)
            )
            guard let body = try? JSONEncoder().encode(payload) else {
                DispatchQueue.main.async {
                    completion(.failure(NSError(domain: "Compass", code: -3,
                                                userInfo: [NSLocalizedDescriptionKey: "Request encoding failed"])))
                }
                return
            }

            var request = URLRequest(url: endpoint)
            request.httpMethod = "POST"
            request.timeoutInterval = 12.0
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
            request.httpBody = body

            URLSession.shared.dataTask(with: request) { data, response, error in
                if let error = error {
                    DispatchQueue.main.async { completion(.failure(error)) }
                    return
                }
                guard let http = response as? HTTPURLResponse else {
                    DispatchQueue.main.async {
                        completion(.failure(NSError(domain: "Compass", code: -4,
                                                    userInfo: [NSLocalizedDescriptionKey: "No response from server"])))
                    }
                    return
                }
                guard (200..<300).contains(http.statusCode), let data = data else {
                    let detail = data.flatMap { String(data: $0, encoding: .utf8) } ?? "HTTP \(http.statusCode)"
                    DispatchQueue.main.async {
                        completion(.failure(NSError(domain: "Compass", code: http.statusCode,
                                                    userInfo: [NSLocalizedDescriptionKey: String(detail.prefix(140))])))
                    }
                    return
                }
                do {
                    let decoded = try JSONDecoder().decode(DescribeResponsePayload.self, from: data)
                    DispatchQueue.main.async { completion(.success(decoded)) }
                } catch {
                    DispatchQueue.main.async { completion(.failure(error)) }
                }
            }.resume()
        }
    }

    /// Push-to-talk question (POST /ask): the recorded question, one upright 768 px frame taken now,
    /// the LiDAR readings and the last few turns. The backend hears the question and answers it in one call.
    func ask(
        frame: ARFrame,
        audioWAV: Data?,
        typedQuestion: String? = nil,
        hazards: [Hazard],
        language: CalloutLanguage,
        history: [AskTurnPayload],
        completion: @escaping (Result<AskResponsePayload, Error>) -> Void
    ) {
        func fail(_ code: Int, _ message: String) {
            DispatchQueue.main.async {
                completion(.failure(NSError(domain: "Compass", code: code,
                                            userInfo: [NSLocalizedDescriptionKey: message])))
            }
        }
        guard let endpoint = makeURL(path: "/ask") else { return fail(-1, "Server URL is not set") }

        let pixelBuffer = frame.capturedImage
        let (orientation, hfov) = uprightOrientationAndHFOV(camera: frame.camera)
        let hazardPayloads = hazards.prefix(6).map { h in
            ContextHazardPayload(
                angleDeg: h.angle * 180 / .pi,
                distanceM: h.distance,
                type: h.isStepUp ? "step up" : h.type.label.lowercased(),
                remembered: h.remembered
            )
        }

        encodeQueue.async { [weak self] in
            guard let self = self else { return }
            guard let jpegData = self.encodeJPEG(pixelBuffer: pixelBuffer, orientation: orientation,
                                                 maxDim: 768, quality: 0.72) else {
                return fail(-2, "Could not encode camera frame")
            }
            let payload = AskRequestPayload(
                imageJpegB64: jpegData.base64EncodedString(),
                audioWavB64: audioWAV?.base64EncodedString(),
                question: typedQuestion,
                language: language.rawValue,
                hfovDeg: min(120, max(20, hfov * 180 / .pi)),
                hazards: Array(hazardPayloads),
                history: history
            )
            guard let body = try? JSONEncoder().encode(payload) else { return fail(-3, "Request encoding failed") }

            var request = URLRequest(url: endpoint)
            request.httpMethod = "POST"
            request.timeoutInterval = 15.0
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
            request.httpBody = body

            URLSession.shared.dataTask(with: request) { data, response, error in
                if let error = error {
                    DispatchQueue.main.async { completion(.failure(error)) }
                    return
                }
                guard let http = response as? HTTPURLResponse else { return fail(-4, "No response from server") }
                guard (200..<300).contains(http.statusCode), let data = data else {
                    let detail = data.flatMap { String(data: $0, encoding: .utf8) } ?? "HTTP \(http.statusCode)"
                    return fail(http.statusCode, String(detail.prefix(140)))
                }
                do {
                    let decoded = try JSONDecoder().decode(AskResponsePayload.self, from: data)
                    DispatchQueue.main.async { completion(.success(decoded)) }
                } catch {
                    DispatchQueue.main.async { completion(.failure(error)) }
                }
            }.resume()
        }
    }

    // MARK: - Private

    private func handleResponse(
        data: Data?,
        response: URLResponse?,
        error: Error?,
        capturePosition: SIMD2<Float>,
        captureForward: SIMD2<Float>,
        hfovRadians: Float,
        capturedAt: TimeInterval,
        receivedAt: TimeInterval,
        reqGen: Int
    ) {
        if let error = error {
            let nsErr = error as NSError
            if nsErr.code == NSURLErrorCancelled { return }
            DispatchQueue.main.async {
                guard self.generation == reqGen else { return }
                self.inFlight = false
                self.activeTask = nil
                self.statusText = "Offline (LiDAR only): \(error.localizedDescription)"
                self.onUpdate?()
            }
            return
        }

        guard let http = response as? HTTPURLResponse else {
            DispatchQueue.main.async {
                guard self.generation == reqGen else { return }
                self.inFlight = false
                self.activeTask = nil
                self.statusText = "Offline (no HTTP response)"
                self.onUpdate?()
            }
            return
        }

        if http.statusCode == 429 {
            let retryHeader = http.value(forHTTPHeaderField: "Retry-After").flatMap(Double.init) ?? 30
            let waitSec = max(5, min(120, retryHeader))
            DispatchQueue.main.async {
                guard self.generation == reqGen else { return }
                self.inFlight = false
                self.activeTask = nil
                self.cooldownUntil = receivedAt + waitSec
                self.statusText = "Rate limited · pausing \(Int(waitSec))s (LiDAR active)"
                self.onUpdate?()
            }
            return
        }

        guard (200..<300).contains(http.statusCode), let data = data else {
            let detail = data.flatMap { String(data: $0, encoding: .utf8) } ?? ""
            let msg = "HTTP \(http.statusCode)" + (detail.isEmpty ? "" : ": \(detail.prefix(120))")
            DispatchQueue.main.async {
                guard self.generation == reqGen else { return }
                self.inFlight = false
                self.activeTask = nil
                self.statusText = "Server error (\(msg))"
                self.onUpdate?()
            }
            return
        }

        do {
            let decoded = try JSONDecoder().decode(ContextResponsePayload.self, from: data)
            let ctx = decoded.toSceneContext(
                capturePosition: capturePosition,
                captureForward: captureForward,
                hfovRadians: hfovRadians,
                capturedAt: capturedAt,
                receivedAt: receivedAt
            )
            DispatchQueue.main.async {
                guard self.generation == reqGen else { return }
                self.inFlight = false
                self.activeTask = nil
                self.latestContext = ctx
                self.statusText = "Active · \(ctx.latencyMs) ms (\(decoded.model))"
                self.onUpdate?()
            }
        } catch {
            DispatchQueue.main.async {
                guard self.generation == reqGen else { return }
                self.inFlight = false
                self.activeTask = nil
                self.statusText = "Bad JSON from server"
                self.onUpdate?()
            }
        }
    }

    private func makeURL(path: String) -> URL? {
        var raw = serverURL.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !raw.isEmpty else { return nil }
        if !raw.contains("://") { raw = "http://" + raw }
        while raw.hasSuffix("/") { raw.removeLast() }
        return URL(string: raw + path)
    }

    // MARK: - Verifying LiDAR candidates ("LiDAR proposes, the AI checks")

    struct VerifyAnswer {
        var verdict: HazardVerifier.Verdict
        var pReal: Float
        var reason: String
    }

    /// Asks the vision model whether the level change LiDAR found at `world` (a floor point) is real.
    /// The spot is drawn on the frame as a red ring, so the model judges that exact place.
    /// Returns false if the spot isn't inside the camera image (nothing is sent then).
    /// `completion` runs on the main thread; nil = no usable answer (offline, timeout, error).
    @discardableResult
    func verify(frame: ARFrame, world: SIMD3<Float>, kind: HazardVerifier.Kind, distance: Float, depth: Float?,
                completion: @escaping (VerifyAnswer?) -> Void) -> Bool {
        guard let endpoint = makeURL(path: "/verify") else { return false }
        let camera = frame.camera
        // World → camera space (x right, y up, looking down -z) → sensor pixel.
        let p = camera.transform.inverse * SIMD4<Float>(world.x, world.y, world.z, 1)
        guard p.z < -0.2 else { return false }
        let k = camera.intrinsics
        let u = k[0][0] * (p.x / -p.z) + k[2][0]
        let v = k[1][1] * (-p.y / -p.z) + k[2][1]
        let w = Float(camera.imageResolution.width), h = Float(camera.imageResolution.height)
        guard u > w * 0.04, u < w * 0.96, v > h * 0.04, v < h * 0.96 else { return false }

        let pixelBuffer = frame.capturedImage
        let (orientation, _) = uprightOrientationAndHFOV(camera: camera)
        encodeQueue.async { [weak self] in
            guard let self = self,
                  let jpeg = self.encodeMarkedJPEG(pixelBuffer: pixelBuffer, orientation: orientation,
                                                   markU: CGFloat(u), markV: CGFloat(v), distance: distance) else {
                DispatchQueue.main.async { completion(nil) }
                return
            }
            let payload = VerifyRequestPayload(imageJpegB64: jpeg.base64EncodedString(), kind: kind.rawValue,
                                               distanceM: distance, depthM: depth)
            guard let body = try? JSONEncoder().encode(payload) else {
                DispatchQueue.main.async { completion(nil) }
                return
            }
            var request = URLRequest(url: endpoint)
            request.httpMethod = "POST"
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
            request.httpBody = body
            request.timeoutInterval = 3.0
            self.session.dataTask(with: request) { data, response, _ in
                var answer: VerifyAnswer? = nil
                if let http = response as? HTTPURLResponse, (200..<300).contains(http.statusCode), let data = data,
                   let r = try? JSONDecoder().decode(VerifyResponsePayload.self, from: data) {
                    let verdict: HazardVerifier.Verdict
                    switch r.verdict {
                    case "real": verdict = .real
                    case "false": verdict = .falseAlarm
                    default: verdict = .unsure
                    }
                    answer = VerifyAnswer(verdict: verdict, pReal: r.pReal, reason: r.reason)
                }
                DispatchQueue.main.async { completion(answer) }
            }.resume()
        }
        return true
    }

    /// Upright JPEG (max 640 px) with a red-and-white ring drawn where the candidate is.
    private func encodeMarkedJPEG(pixelBuffer: CVPixelBuffer, orientation: CGImagePropertyOrientation,
                                  markU: CGFloat, markV: CGFloat, distance: Float) -> Data? {
        let base = CIImage(cvPixelBuffer: pixelBuffer)
        let fullW = base.extent.width, fullH = base.extent.height
        let scale = min(1, 640 / max(fullW, fullH))
        let scaled = base.transformed(by: CGAffineTransform(scaleX: scale, y: scale))
        guard let cg = ciContext.createCGImage(scaled, from: scaled.extent) else { return nil }
        let W = cg.width, H = cg.height
        guard let ctx = CGContext(data: nil, width: W, height: H, bitsPerComponent: 8, bytesPerRow: 0,
                                  space: colorSpace, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { return nil }
        ctx.draw(cg, in: CGRect(x: 0, y: 0, width: W, height: H))
        // CGContext's origin is bottom-left; sensor pixel v counts from the top.
        let x = markU * scale, y = CGFloat(H) - markV * scale
        // Ring size: clamped so the curb lip inside stays clear, never tiny or obscuring.
        let r = max(18, min(38, CGFloat(W) * 0.09 / CGFloat(max(0.6, distance))))
        let ring = CGRect(x: x - r, y: y - r, width: 2 * r, height: 2 * r)
        ctx.setLineWidth(3); ctx.setStrokeColor(CGColor(red: 1, green: 1, blue: 1, alpha: 0.7)); ctx.strokeEllipse(in: ring.insetBy(dx: -1.5, dy: -1.5))
        ctx.setLineWidth(2); ctx.setStrokeColor(CGColor(red: 1, green: 0, blue: 0, alpha: 1)); ctx.strokeEllipse(in: ring)
        guard let marked = ctx.makeImage() else { return nil }
        let upright = CIImage(cgImage: marked).oriented(orientation)
        return ciContext.jpegRepresentation(
            of: upright, colorSpace: colorSpace,
            options: [kCGImageDestinationLossyCompressionQuality as CIImageRepresentationOption: 0.75]
        )
    }

    private func encodeJPEG(
        pixelBuffer: CVPixelBuffer,
        orientation: CGImagePropertyOrientation,
        maxDim: CGFloat? = nil,
        quality: CGFloat? = nil
    ) -> Data? {
        let oriented = CIImage(cvPixelBuffer: pixelBuffer).oriented(orientation)
        let targetMax = maxDim ?? maxImageDimension
        let targetQuality = quality ?? jpegQuality
        let maxSide = max(oriented.extent.width, oriented.extent.height)
        let scale = maxSide > targetMax ? (targetMax / maxSide) : 1.0
        let scaled = scale < 1.0
            ? oriented.transformed(by: CGAffineTransform(scaleX: scale, y: scale))
            : oriented
        return ciContext.jpegRepresentation(
            of: scaled,
            colorSpace: colorSpace,
            options: [kCGImageDestinationLossyCompressionQuality as CIImageRepresentationOption: targetQuality]
        )
    }

    /// Computes the EXIF orientation that makes ARFrame.capturedImage upright relative to gravity,
    /// plus the exact horizontal field of view of that upright image from camera intrinsics.
    private func uprightOrientationAndHFOV(camera: ARCamera) -> (CGImagePropertyOrientation, Float) {
        let t = camera.transform
        let camRightY = t.columns.0.y
        let camUpY = t.columns.1.y

        let w = Float(camera.imageResolution.width)
        let h = Float(camera.imageResolution.height)
        let fx = max(1, camera.intrinsics[0][0])
        let fy = max(1, camera.intrinsics[1][1])

        if abs(camUpY) >= abs(camRightY) {
            // Landscape: upright horizontal axis is sensor width (W).
            let hfov = 2 * atan(w / (2 * fx))
            return (camUpY >= 0 ? .up : .down, hfov)
        } else {
            // Portrait: upright horizontal axis is sensor height (H).
            let hfov = 2 * atan(h / (2 * fy))
            return (camRightY <= 0 ? .right : .left, hfov)
        }
    }

    private func wrapRadians(_ r: Float) -> Float {
        var x = r.truncatingRemainder(dividingBy: 2 * .pi)
        if x > .pi { x -= 2 * .pi }
        if x < -.pi { x += 2 * .pi }
        return x
    }
}

// MARK: - /verify wire payloads (must match backend/server.py)

struct VerifyRequestPayload: Codable {
    let imageJpegB64: String
    let kind: String
    let distanceM: Float
    let depthM: Float?

    enum CodingKeys: String, CodingKey {
        case imageJpegB64 = "image_jpeg_b64"
        case kind
        case distanceM = "distance_m"
        case depthM = "depth_m"
    }
}

struct VerifyResponsePayload: Codable {
    let verdict: String
    let pReal: Float
    let reason: String
    let latencyMs: Int

    enum CodingKeys: String, CodingKey {
        case verdict
        case pReal = "p_real"
        case reason
        case latencyMs = "latency_ms"
    }
}
