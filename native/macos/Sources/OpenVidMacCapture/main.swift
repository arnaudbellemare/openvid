import AVFoundation
import ApplicationServices
import Carbon.HIToolbox
import CoreGraphics
import CoreMedia
import Foundation
import OpenVidMacCaptureCore
import ScreenCaptureKit

struct CaptureRequest: Decodable {
    let sourceType: String
    let displayId: UInt32?
    let windowId: UInt32?
    let outputPath: String
    let manifestPath: String
    let width: Int?
    let height: Int?
    let fps: Int?
    let systemAudio: Bool?
    let microphone: Bool?
    let showsCursor: Bool?
    let showsClicks: Bool?
    let cursorTrack: Bool?
    let keystrokes: Bool?
    let maxFileSizeBytes: Int64?
}

struct NativeInteraction: Codable {
    let id: String
    let type: String
    let time: Double
    let x: Double
    let y: Double
    let source: String
    let targetHint: String
}

struct NativeCursorSample: Codable {
    let time: Double
    let x: Double
    let y: Double
    let visible: Bool
    let pressed: Bool

    enum CodingKeys: String, CodingKey {
        case time = "t"
        case x
        case y
        case visible = "v"
        case pressed = "p"
    }
}

struct NativeKeystroke: Codable {
    let time: Double
    let keys: [String]

    enum CodingKeys: String, CodingKey {
        case time = "t"
        case keys = "k"
    }
}

struct RecordingManifest: Codable {
    let schemaVersion: Int
    let createdAt: Int64
    let videoFile: String
    let width: Int
    let height: Int
    let frameRate: Int
    let interactions: [NativeInteraction]
    let cursorSamples: [NativeCursorSample]?
    let cursorEmbedded: Bool
    let keystrokes: [NativeKeystroke]?
}

enum CaptureError: Error, CustomStringConvertible {
    case usage
    case sourceNotFound(String)
    case permissionDenied(String)
    case recordingFailed(String)

    var description: String {
        switch self {
        case .usage:
            return "Use `openvid-mac-capture list` or `openvid-mac-capture record '<json>'`."
        case .sourceNotFound(let message), .permissionDenied(let message), .recordingFailed(let message):
            return message
        }
    }
}

func emit(_ fields: [String: Any]) {
    guard JSONSerialization.isValidJSONObject(fields),
          let data = try? JSONSerialization.data(withJSONObject: fields),
          let line = String(data: data, encoding: .utf8) else { return }
    print(line)
    fflush(stdout)
}

final class InputTracker {
    private let lock = NSLock()
    private var interactions: [NativeInteraction] = []
    private var eventTap: CFMachPort?
    private var runLoopSource: CFRunLoopSource?
    private var startedAt: Date?
    private var pausedAt: Date?
    private var totalPausedDuration: TimeInterval = 0
    private var sequence = 0
    private let captureFrame: CGRect
    private let tracksCursor: Bool
    private let tracksKeystrokes: Bool
    private var cursorSamples: [NativeCursorSample] = []
    private var cursorPressed = false
    private var lastCursorPoint = CGPoint.zero
    private var lastCursorVisible = false
    private var lastCursorSampleAt = Date.distantPast
    private var cursorSampleInterval: TimeInterval = 1.0 / 30.0
    private let maximumCursorSamples = 250_000
    private var keystrokes: [NativeKeystroke] = []
    private let maximumKeystrokes = 50_000
    private let maximumInteractions = 100_000

    init(captureFrame: CGRect, tracksCursor: Bool, tracksKeystrokes: Bool) {
        self.captureFrame = captureFrame
        self.tracksCursor = tracksCursor
        self.tracksKeystrokes = tracksKeystrokes
    }

    func start() -> Bool {
        startedAt = nil
        pausedAt = nil
        totalPausedDuration = 0
        var eventTypes: [CGEventType] = [.leftMouseDown, .leftMouseUp]
        if tracksCursor { eventTypes.append(contentsOf: [.mouseMoved, .leftMouseDragged]) }
        if tracksKeystrokes { eventTypes.append(.keyDown) }
        let mask = eventTypes.reduce(CGEventMask(0)) { $0 | CGEventMask(1 << $1.rawValue) }
        guard let tap = CGEvent.tapCreate(
            tap: .cgSessionEventTap,
            place: .tailAppendEventTap,
            options: .listenOnly,
            eventsOfInterest: mask,
            callback: { _, type, event, context in
                guard let context else { return Unmanaged.passUnretained(event) }
                let tracker = Unmanaged<InputTracker>.fromOpaque(context).takeUnretainedValue()
                tracker.capture(type: type, event: event)
                return Unmanaged.passUnretained(event)
            },
            userInfo: Unmanaged.passUnretained(self).toOpaque()
        ) else { return false }

        guard let source = CFMachPortCreateRunLoopSource(kCFAllocatorDefault, tap, 0) else {
            return false
        }
        eventTap = tap
        runLoopSource = source
        CFRunLoopAddSource(CFRunLoopGetMain(), source, .commonModes)
        CGEvent.tapEnable(tap: tap, enable: true)
        return true
    }

    func markRecordingStarted() {
        lock.lock()
        defer { lock.unlock() }
        let now = Date()
        startedAt = now
        pausedAt = nil
        totalPausedDuration = 0
        interactions.removeAll(keepingCapacity: true)
        cursorSamples.removeAll(keepingCapacity: true)
        keystrokes.removeAll(keepingCapacity: true)
        sequence = 0
        lastCursorSampleAt = .distantPast
        if tracksCursor, let point = CGEvent(source: nil)?.location {
            appendCursorLocked(point: point, visible: captureFrame.contains(point), force: true, now: now)
        }
    }

    func stop() {
        if let runLoopSource { CFRunLoopRemoveSource(CFRunLoopGetMain(), runLoopSource, .commonModes) }
        if let eventTap { CGEvent.tapEnable(tap: eventTap, enable: false) }
        runLoopSource = nil
        eventTap = nil
    }

    func snapshot() -> [NativeInteraction] {
        lock.lock()
        defer { lock.unlock() }
        return interactions
    }

    func cursorSnapshot() -> [NativeCursorSample] {
        lock.lock()
        defer { lock.unlock() }
        return cursorSamples
    }

    func keystrokeSnapshot() -> [NativeKeystroke] {
        lock.lock()
        defer { lock.unlock() }
        return keystrokes
    }

    func pause() {
        lock.lock()
        defer { lock.unlock() }
        guard startedAt != nil, pausedAt == nil else { return }
        pausedAt = Date()
    }

    func resume() {
        lock.lock()
        defer { lock.unlock() }
        guard startedAt != nil, let pausedAt else { return }
        totalPausedDuration += Date().timeIntervalSince(pausedAt)
        self.pausedAt = nil
        if tracksCursor, let point = CGEvent(source: nil)?.location {
            appendCursorLocked(point: point, visible: captureFrame.contains(point), force: true)
        }
    }

    private func capture(type: CGEventType, event: CGEvent) {
        lock.lock()
        defer { lock.unlock() }
        guard startedAt != nil, pausedAt == nil else { return }
        if type == .keyDown {
            captureKeystrokeLocked(event)
            return
        }

        let point = event.location
        let isVisible = captureFrame.contains(point)
        let normalizedX = (point.x - captureFrame.minX) / max(1, captureFrame.width)
        let normalizedY = (point.y - captureFrame.minY) / max(1, captureFrame.height)

        if type == .leftMouseDown {
            cursorPressed = true
            if isVisible {
                if interactions.count >= maximumInteractions {
                    interactions.removeFirst(maximumInteractions / 4)
                }
                interactions.append(NativeInteraction(
                    id: "native_\(sequence)",
                    type: "click",
                    time: recordingTime(),
                    x: normalizedX,
                    y: normalizedY,
                    source: "native",
                    targetHint: "other"
                ))
                sequence += 1
            }
        } else if type == .leftMouseUp {
            cursorPressed = false
        }

        guard tracksCursor else { return }
        let force = type == .leftMouseDown || type == .leftMouseUp || isVisible != lastCursorVisible
        appendCursorLocked(point: point, visible: isVisible, force: force)
    }

    private func captureKeystrokeLocked(_ event: CGEvent) {
        guard tracksKeystrokes, !IsSecureEventInputEnabled() else { return }
        guard event.getIntegerValueField(.keyboardEventAutorepeat) == 0 else { return }
        let rawCode = event.getIntegerValueField(.keyboardEventKeycode)
        guard rawCode >= 0, rawCode <= Int64(UInt16.max) else { return }
        guard let keys = safeKeystroke(keyCode: CGKeyCode(rawCode), flags: event.flags) else { return }
        if keystrokes.count >= maximumKeystrokes { keystrokes.removeFirst(maximumKeystrokes / 4) }
        keystrokes.append(NativeKeystroke(time: recordingTime(), keys: keys))
    }

    private func appendCursorLocked(point: CGPoint, visible: Bool, force: Bool, now: Date = Date()) {
        let moved = abs(point.x - lastCursorPoint.x) >= 0.25 || abs(point.y - lastCursorPoint.y) >= 0.25
        guard force || (moved && now.timeIntervalSince(lastCursorSampleAt) >= cursorSampleInterval) else { return }

        if cursorSamples.count >= maximumCursorSamples {
            cursorSamples = cursorSamples.enumerated().compactMap { index, sample in index.isMultiple(of: 2) ? sample : nil }
            cursorSampleInterval *= 2
        }

        let safePoint = visible ? point : lastCursorPoint
        cursorSamples.append(NativeCursorSample(
            time: recordingTime(now: now),
            x: min(1, max(0, (safePoint.x - captureFrame.minX) / max(1, captureFrame.width))),
            y: min(1, max(0, (safePoint.y - captureFrame.minY) / max(1, captureFrame.height))),
            visible: visible,
            pressed: cursorPressed
        ))
        lastCursorPoint = point
        lastCursorVisible = visible
        lastCursorSampleAt = now
    }

    private func recordingTime(now: Date = Date()) -> Double {
        guard let startedAt else { return 0 }
        return max(0, now.timeIntervalSince(startedAt) - totalPausedDuration)
    }
}

@available(macOS 15.0, *)
final class NativeRecorder: NSObject, SCStreamDelegate, SCStreamOutput, @unchecked Sendable {
    private let request: CaptureRequest
    private let sampleQueue = DispatchQueue(label: "dev.openvid.capture.samples")
    private let stateQueue = DispatchQueue(label: "dev.openvid.capture.state")
    private var stream: SCStream?
    private var writer: AVAssetWriter?
    private var videoInput: AVAssetWriterInput?
    private var systemAudioInput: AVAssetWriterInput?
    private var microphoneAudioInput: AVAssetWriterInput?
    private var clickTracker: InputTracker?
    private var outputWidth = 1920
    private var outputHeight = 1080
    private var outputFrameRate = 60
    private var capturesCursorTrack = false
    private var capturesKeystrokes = false
    private var cursorEmbedded = true
    private var recordingError: Error?
    private var isStopping = false
    private var stopRequested = false
    private var stopContinuation: CheckedContinuation<Void, Never>?
    private var pauseTimeline = PauseTimeline()
    private var didStartWriting = false
    private var didEmitRecordingStarted = false
    private var hasStartedMedia = false
    private var lastVideoSampleBuffer: CMSampleBuffer?
    private var lastVideoPresentationTime = CMTime.invalid
    private var writerStartPresentationTime = CMTime.invalid
    private var maximumRecordingDurationSeconds: Double = 4 * 60 * 60
    private var automaticStopRequested = false
    private let hostClock = CMClockGetHostTimeClock()
    private let microphoneOutputTypeRawValue = 2

    init(request: CaptureRequest) {
        self.request = request
    }

    func run() async throws {
        let outputURL = URL(fileURLWithPath: request.outputPath).standardizedFileURL
        let manifestURL = URL(fileURLWithPath: request.manifestPath).standardizedFileURL
        guard outputURL != manifestURL else {
            throw CaptureError.recordingFailed("The MP4 and sidecar must use different output paths.")
        }
        guard CGPreflightScreenCaptureAccess() || CGRequestScreenCaptureAccess() else {
            throw CaptureError.permissionDenied("Screen Recording permission is required in System Settings → Privacy & Security.")
        }
        if request.microphone ?? false {
            let microphoneGranted: Bool
            switch AVCaptureDevice.authorizationStatus(for: .audio) {
            case .authorized:
                microphoneGranted = true
            case .notDetermined:
                microphoneGranted = await AVCaptureDevice.requestAccess(for: .audio)
            default:
                microphoneGranted = false
            }
            guard microphoneGranted else {
                throw CaptureError.permissionDenied("Microphone permission is required for native microphone capture.")
            }
        }

        let content = try await SCShareableContent.excludingDesktopWindows(false, onScreenWindowsOnly: true)
        let target = try makeTarget(content)
        let dimensions = CaptureDimensions.fitted(
            nativeWidth: target.width,
            nativeHeight: target.height,
            requestedWidth: request.width,
            requestedHeight: request.height
        )
        outputWidth = dimensions.width
        outputHeight = dimensions.height
        outputFrameRate = normalizedFrameRate(request.fps)
        let inputMonitoringGranted = CGPreflightListenEventAccess() || CGRequestListenEventAccess()
        let wantsCursorTrack = request.cursorTrack ?? (request.showsCursor ?? true)
        capturesCursorTrack = wantsCursorTrack && inputMonitoringGranted
        capturesKeystrokes = (request.keystrokes ?? true) && inputMonitoringGranted
        cursorEmbedded = !capturesCursorTrack && (request.showsCursor ?? true)

        let configuration = SCStreamConfiguration()
        configuration.width = outputWidth
        configuration.height = outputHeight
        configuration.minimumFrameInterval = CMTime(value: 1, timescale: CMTimeScale(outputFrameRate))
        configuration.queueDepth = 8
        configuration.pixelFormat = kCVPixelFormatType_32BGRA
        configuration.showsCursor = cursorEmbedded
        configuration.showMouseClicks = request.showsClicks ?? false
        configuration.capturesAudio = request.systemAudio ?? true
        configuration.excludesCurrentProcessAudio = true
        configuration.sampleRate = 48_000
        configuration.channelCount = 2
        configuration.captureMicrophone = request.microphone ?? false

        let stream = SCStream(filter: target.filter, configuration: configuration, delegate: self)
        try stream.addStreamOutput(self, type: .screen, sampleHandlerQueue: sampleQueue)
        if request.systemAudio ?? true {
            try stream.addStreamOutput(self, type: .audio, sampleHandlerQueue: sampleQueue)
        }
        if request.microphone ?? false {
            guard let microphoneOutputType = SCStreamOutputType(rawValue: microphoneOutputTypeRawValue) else {
                throw CaptureError.recordingFailed("This macOS version does not expose microphone samples through ScreenCaptureKit.")
            }
            try stream.addStreamOutput(self, type: microphoneOutputType, sampleHandlerQueue: sampleQueue)
        }
        try setupWriter()
        self.stream = stream

        let tracker = InputTracker(
            captureFrame: target.frame,
            tracksCursor: capturesCursorTrack,
            tracksKeystrokes: capturesKeystrokes
        )
        clickTracker = tracker
        let clickTrackingReady = inputMonitoringGranted && tracker.start()
        emit([
            "event": "ready",
            "clickTracking": clickTrackingReady,
            "cursorTracking": clickTrackingReady && capturesCursorTrack,
            "keystrokeTracking": clickTrackingReady && capturesKeystrokes,
            "cursorEmbedded": cursorEmbedded,
            "width": outputWidth,
            "height": outputHeight,
        ])

        do {
            try await stream.startCapture()
        } catch {
            clickTracker?.stop()
            writer?.cancelWriting()
            try? FileManager.default.removeItem(atPath: request.outputPath)
            throw error
        }
        await waitForCommands()
        try await stop()
        if let recordingError = stateQueue.sync(execute: { recordingError }) {
            try writeManifest(finalEvent: "recording-recovered")
            throw recordingError
        }
        try writeManifest()
    }

    private func waitForCommands() async {
        await withCheckedContinuation { continuation in
            let resumeImmediately = stateQueue.sync {
                if stopRequested { return true }
                stopContinuation = continuation
                return false
            }
            if resumeImmediately {
                continuation.resume()
                return
            }
            DispatchQueue.global(qos: .userInitiated).async {
                while let line = readLine() {
                    switch line.trimmingCharacters(in: .whitespacesAndNewlines).lowercased() {
                    case "pause":
                        self.pause()
                    case "resume":
                        self.resume()
                    case "stop":
                        self.signalStopRequest()
                        return
                    default:
                        emit(["event": "warning", "code": "unknown-command", "message": "Expected pause, resume, or stop."])
                    }
                }
                self.signalStopRequest()
            }
        }
    }

    private func signalStopRequest() {
        let continuation = stateQueue.sync {
            stopRequested = true
            let continuation = stopContinuation
            stopContinuation = nil
            return continuation
        }
        continuation?.resume()
    }

    private func stop() async throws {
        let shouldStop = stateQueue.sync {
            guard !isStopping else { return false }
            isStopping = true
            return true
        }
        guard shouldStop else { return }
        let terminalPresentationTime = stateQueue.sync {
            let now = CMClockGetTime(hostClock)
            if pauseTimeline.isPaused { _ = pauseTimeline.resume(at: now) }
            return CMTimeSubtract(now, pauseTimeline.totalPausedDuration)
        }
        clickTracker?.stop()
        do {
            try await stream?.stopCapture()
        } catch {
            emit([
                "event": "warning",
                "code": "stop-capture-failed",
                "message": "Capture stopped before finalization: \(error)",
            ])
        }
        sampleQueue.sync {
            appendTerminalVideoFrame(at: terminalPresentationTime)
        }
        try await finishWriter()
    }

    private func pause() {
        let didPause = stateQueue.sync {
            guard !isStopping, hasStartedMedia else { return false }
            return pauseTimeline.pause(at: CMClockGetTime(hostClock))
        }
        guard didPause else { return }
        clickTracker?.pause()
        emit(["event": "recording-paused", "timestampMs": Int64(Date().timeIntervalSince1970 * 1000)])
    }

    private func resume() {
        let didResume = stateQueue.sync {
            guard !isStopping else { return false }
            return pauseTimeline.resume(at: CMClockGetTime(hostClock))
        }
        guard didResume else { return }
        clickTracker?.resume()
        emit(["event": "recording-resumed", "timestampMs": Int64(Date().timeIntervalSince1970 * 1000)])
    }

    func stream(_ stream: SCStream, didOutputSampleBuffer sampleBuffer: CMSampleBuffer, of type: SCStreamOutputType) {
        guard CMSampleBufferDataIsReady(sampleBuffer) else { return }
        let pauseState = stateQueue.sync { pauseTimeline.state }
        guard !pauseState.paused else { return }
        guard let sampleBuffer = retimedSampleBuffer(sampleBuffer, subtracting: pauseState.offset) else { return }

        if type == .audio {
            appendAudio(sampleBuffer, to: systemAudioInput)
            return
        }
        if type.rawValue == microphoneOutputTypeRawValue {
            appendAudio(sampleBuffer, to: microphoneAudioInput)
            return
        }
        guard type == .screen, isUsableFrame(sampleBuffer), let writer, let videoInput else { return }

        let presentationTime = CMSampleBufferGetPresentationTimeStamp(sampleBuffer)
        if !didStartWriting {
            guard writer.startWriting() else {
                setRecordingError(writer.error ?? CaptureError.recordingFailed("The MP4 writer could not start."))
                return
            }
            writer.startSession(atSourceTime: presentationTime)
            writerStartPresentationTime = presentationTime
            didStartWriting = true
        }

        guard videoInput.isReadyForMoreMediaData else { return }
        if videoInput.append(sampleBuffer) {
            lastVideoSampleBuffer = sampleBuffer
            lastVideoPresentationTime = presentationTime
            if !didEmitRecordingStarted {
                didEmitRecordingStarted = true
                stateQueue.sync { hasStartedMedia = true }
                clickTracker?.markRecordingStarted()
                emit([
                    "event": "recording-started",
                    "timestampMs": Int64(Date().timeIntervalSince1970 * 1000),
                    "width": outputWidth,
                    "height": outputHeight,
                ])
            }
            if !automaticStopRequested, writerStartPresentationTime.isValid {
                let elapsed = CMTimeGetSeconds(CMTimeSubtract(presentationTime, writerStartPresentationTime))
                if elapsed.isFinite && elapsed >= maximumRecordingDurationSeconds {
                    automaticStopRequested = true
                    emit([
                        "event": "warning",
                        "code": "capture-limit-reached",
                        "message": "Recorder stopped before the native file exceeded the browser import limit.",
                    ])
                    signalStopRequest()
                }
            }
        } else {
            setRecordingError(writer.error ?? CaptureError.recordingFailed("The MP4 writer rejected a video frame."))
        }
    }

    func stream(_ stream: SCStream, didStopWithError error: Error) {
        setRecordingError(error)
        signalStopRequest()
    }

    private func setRecordingError(_ error: Error) {
        stateQueue.sync {
            if recordingError == nil { recordingError = error }
        }
    }

    private func setupWriter() throws {
        let outputURL = URL(fileURLWithPath: request.outputPath)
        try FileManager.default.createDirectory(at: outputURL.deletingLastPathComponent(), withIntermediateDirectories: true)
        try? FileManager.default.removeItem(at: outputURL)

        let writer = try AVAssetWriter(outputURL: outputURL, fileType: .mp4)
        let frameRate = outputFrameRate
        let pixels = outputWidth * outputHeight
        let bitRate = min(45_000_000, max(12_000_000, pixels * frameRate / 7))
        let audioBitRate = ((request.systemAudio ?? true) ? 192_000 : 0) + ((request.microphone ?? false) ? 128_000 : 0)
        let requestedMaximumBytes = request.maxFileSizeBytes ?? Int64(4 * 1024 * 1024 * 1024)
        let boundedMaximumBytes = min(Int64(4 * 1024 * 1024 * 1024), max(Int64(512 * 1024 * 1024), requestedMaximumBytes))
        maximumRecordingDurationSeconds = maximumCaptureDurationSeconds(
            maxOutputBytes: boundedMaximumBytes,
            videoBitRate: bitRate,
            audioBitRate: audioBitRate
        )
        let videoSettings: [String: Any] = [
            AVVideoCodecKey: AVVideoCodecType.h264,
            AVVideoWidthKey: outputWidth,
            AVVideoHeightKey: outputHeight,
            AVVideoCompressionPropertiesKey: [
                AVVideoAverageBitRateKey: bitRate,
                AVVideoExpectedSourceFrameRateKey: frameRate,
                AVVideoMaxKeyFrameIntervalKey: frameRate * 2,
                AVVideoProfileLevelKey: AVVideoProfileLevelH264HighAutoLevel,
                AVVideoAllowFrameReorderingKey: false,
            ],
        ]
        let videoInput = AVAssetWriterInput(mediaType: .video, outputSettings: videoSettings)
        videoInput.expectsMediaDataInRealTime = true
        guard writer.canAdd(videoInput) else {
            throw CaptureError.recordingFailed("The MP4 writer cannot encode the selected H.264 dimensions.")
        }
        writer.add(videoInput)

        self.writer = writer
        self.videoInput = videoInput
        if request.systemAudio ?? true {
            systemAudioInput = try addAudioInput(to: writer, bitRate: 192_000)
        }
        if request.microphone ?? false {
            microphoneAudioInput = try addAudioInput(to: writer, bitRate: 128_000)
        }
    }

    private func addAudioInput(to writer: AVAssetWriter, bitRate: Int) throws -> AVAssetWriterInput {
        let settings: [String: Any] = [
            AVFormatIDKey: kAudioFormatMPEG4AAC,
            AVSampleRateKey: 48_000,
            AVNumberOfChannelsKey: 2,
            AVEncoderBitRateKey: bitRate,
        ]
        let input = AVAssetWriterInput(mediaType: .audio, outputSettings: settings)
        input.expectsMediaDataInRealTime = true
        guard writer.canAdd(input) else {
            throw CaptureError.recordingFailed("The MP4 writer cannot add a requested audio track.")
        }
        writer.add(input)
        return input
    }

    private func appendAudio(_ sampleBuffer: CMSampleBuffer, to input: AVAssetWriterInput?) {
        guard didStartWriting, let input, input.isReadyForMoreMediaData else { return }
        if !input.append(sampleBuffer), let error = writer?.error {
            setRecordingError(error)
        }
    }

    private func finishWriter() async throws {
        guard let writer else { throw CaptureError.recordingFailed("The MP4 writer was not configured.") }
        guard didStartWriting else {
            writer.cancelWriting()
            throw CaptureError.recordingFailed("No complete video frames were captured.")
        }
        videoInput?.markAsFinished()
        systemAudioInput?.markAsFinished()
        microphoneAudioInput?.markAsFinished()
        await withCheckedContinuation { continuation in
            writer.finishWriting { continuation.resume() }
        }
        guard writer.status == .completed else {
            throw writer.error ?? CaptureError.recordingFailed("The MP4 writer did not finish successfully.")
        }
    }

    private func appendTerminalVideoFrame(at presentationTime: CMTime) {
        guard
            let writer,
            writer.status == .writing,
            let videoInput,
            videoInput.isReadyForMoreMediaData,
            let lastVideoSampleBuffer,
            lastVideoPresentationTime.isValid,
            presentationTime.isValid,
            CMTimeCompare(presentationTime, lastVideoPresentationTime) > 0
        else { return }

        let sampleCount = CMSampleBufferGetNumSamples(lastVideoSampleBuffer)
        guard sampleCount > 0 else { return }
        var timing = Array(repeating: CMSampleTimingInfo(), count: sampleCount)
        let status = CMSampleBufferGetSampleTimingInfoArray(
            lastVideoSampleBuffer,
            entryCount: sampleCount,
            arrayToFill: &timing,
            entriesNeededOut: nil
        )
        guard status == noErr else { return }
        for index in timing.indices {
            timing[index].presentationTimeStamp = presentationTime
            timing[index].decodeTimeStamp = .invalid
            timing[index].duration = CMTime(value: 1, timescale: CMTimeScale(outputFrameRate))
        }
        var terminalBuffer: CMSampleBuffer?
        let copyStatus = CMSampleBufferCreateCopyWithNewTiming(
            allocator: kCFAllocatorDefault,
            sampleBuffer: lastVideoSampleBuffer,
            sampleTimingEntryCount: sampleCount,
            sampleTimingArray: &timing,
            sampleBufferOut: &terminalBuffer
        )
        guard copyStatus == noErr, let terminalBuffer, videoInput.append(terminalBuffer) else {
            emit([
                "event": "warning",
                "code": "terminal-frame-failed",
                "message": "The final still frame could not be extended to the stop time.",
            ])
            return
        }
        lastVideoPresentationTime = presentationTime
    }

    private func retimedSampleBuffer(_ sampleBuffer: CMSampleBuffer, subtracting offset: CMTime) -> CMSampleBuffer? {
        guard offset.isValid, offset != .zero else { return sampleBuffer }
        let sampleCount = CMSampleBufferGetNumSamples(sampleBuffer)
        guard sampleCount > 0 else { return sampleBuffer }
        var timing = Array(repeating: CMSampleTimingInfo(), count: sampleCount)
        let timingStatus = CMSampleBufferGetSampleTimingInfoArray(
            sampleBuffer,
            entryCount: sampleCount,
            arrayToFill: &timing,
            entriesNeededOut: nil
        )
        guard timingStatus == noErr else {
            emit(["event": "warning", "code": "sample-retime-failed", "message": "Unable to read sample timing (\(timingStatus))."])
            return nil
        }
        for index in timing.indices {
            if timing[index].presentationTimeStamp.isValid {
                timing[index].presentationTimeStamp = CMTimeSubtract(timing[index].presentationTimeStamp, offset)
            }
            if timing[index].decodeTimeStamp.isValid {
                timing[index].decodeTimeStamp = CMTimeSubtract(timing[index].decodeTimeStamp, offset)
            }
        }
        var retimedBuffer: CMSampleBuffer?
        let copyStatus = CMSampleBufferCreateCopyWithNewTiming(
            allocator: kCFAllocatorDefault,
            sampleBuffer: sampleBuffer,
            sampleTimingEntryCount: sampleCount,
            sampleTimingArray: &timing,
            sampleBufferOut: &retimedBuffer
        )
        guard copyStatus == noErr else {
            emit(["event": "warning", "code": "sample-retime-failed", "message": "Unable to copy sample timing (\(copyStatus))."])
            return nil
        }
        return retimedBuffer
    }

    private func isUsableFrame(_ sampleBuffer: CMSampleBuffer) -> Bool {
        guard let attachments = CMSampleBufferGetSampleAttachmentsArray(
            sampleBuffer,
            createIfNecessary: false
        ) as? [[SCStreamFrameInfo: Any]],
        let attachment = attachments.first,
        let statusRawValue = attachment[SCStreamFrameInfo.status] as? Int,
        let status = SCFrameStatus(rawValue: statusRawValue) else { return true }
        return status == .complete
    }

    private func writeManifest(finalEvent: String = "recording-stopped") throws {
        let manifest = RecordingManifest(
            schemaVersion: 1,
            createdAt: Int64(Date().timeIntervalSince1970 * 1000),
            videoFile: URL(fileURLWithPath: request.outputPath).lastPathComponent,
            width: outputWidth,
            height: outputHeight,
            frameRate: outputFrameRate,
            interactions: clickTracker?.snapshot() ?? [],
            cursorSamples: capturesCursorTrack ? clickTracker?.cursorSnapshot() : nil,
            cursorEmbedded: cursorEmbedded,
            keystrokes: capturesKeystrokes ? clickTracker?.keystrokeSnapshot() : nil
        )
        let data = try JSONEncoder().encode(manifest)
        let manifestURL = URL(fileURLWithPath: request.manifestPath)
        try FileManager.default.createDirectory(at: manifestURL.deletingLastPathComponent(), withIntermediateDirectories: true)
        try data.write(to: manifestURL, options: .atomic)
        emit([
            "event": finalEvent,
            "videoPath": request.outputPath,
            "manifestPath": request.manifestPath,
            "interactions": manifest.interactions.count,
            "cursorSamples": manifest.cursorSamples?.count ?? 0,
            "keystrokes": manifest.keystrokes?.count ?? 0,
        ])
    }

    private struct Target {
        let filter: SCContentFilter
        let frame: CGRect
        let width: Int
        let height: Int
    }

    private func makeTarget(_ content: SCShareableContent) throws -> Target {
        if request.sourceType == "window", let id = request.windowId,
           let window = content.windows.first(where: { $0.windowID == id }) {
            let display = content.displays.first {
                $0.frame.intersects(window.frame) || $0.frame.contains(CGPoint(x: window.frame.midX, y: window.frame.midY))
            }
            let scale = display.map { displayScale($0.displayID) } ?? 1
            return Target(
                filter: SCContentFilter(desktopIndependentWindow: window),
                frame: window.frame,
                width: Int(window.frame.width) * scale,
                height: Int(window.frame.height) * scale
            )
        }
        if request.sourceType == "display", let id = request.displayId,
           let display = content.displays.first(where: { $0.displayID == id }) {
            return Target(
                filter: SCContentFilter(display: display, excludingWindows: []),
                frame: display.frame,
                width: Int(CGDisplayPixelsWide(id)),
                height: Int(CGDisplayPixelsHigh(id))
            )
        }
        throw CaptureError.sourceNotFound("The requested display or window is invalid or no longer available.")
    }

    private func displayScale(_ displayID: CGDirectDisplayID) -> Int {
        guard let mode = CGDisplayCopyDisplayMode(displayID) else { return 1 }
        return max(1, mode.pixelWidth / max(1, mode.width))
    }
}

@available(macOS 15.0, *)
func listSources() async throws {
    guard CGPreflightScreenCaptureAccess() || CGRequestScreenCaptureAccess() else {
        throw CaptureError.permissionDenied("Screen Recording permission is required.")
    }
    let content = try await SCShareableContent.excludingDesktopWindows(false, onScreenWindowsOnly: true)
    let displays = content.displays.map { display in
        [
            "id": display.displayID,
            "width": Int(CGDisplayPixelsWide(display.displayID)),
            "height": Int(CGDisplayPixelsHigh(display.displayID)),
            "x": Int(display.frame.origin.x),
            "y": Int(display.frame.origin.y),
        ] as [String: Any]
    }
    let windows = content.windows.compactMap { window -> [String: Any]? in
        guard window.isOnScreen, window.frame.width > 100, window.frame.height > 100 else { return nil }
        return [
            "id": window.windowID,
            "title": window.title ?? "Untitled",
            "application": window.owningApplication?.applicationName ?? "Unknown",
            "width": Int(window.frame.width),
            "height": Int(window.frame.height),
        ]
    }
    emit(["event": "sources", "displays": displays, "windows": windows])
}

@main
struct OpenVidMacCapture {
    static func main() async {
        do {
            guard #available(macOS 15.0, *) else {
                throw CaptureError.recordingFailed("Recorder native capture requires macOS 15 or newer.")
            }
            guard CommandLine.arguments.count >= 2 else { throw CaptureError.usage }
            switch CommandLine.arguments[1] {
            case "list":
                try await listSources()
            case "record":
                guard CommandLine.arguments.count == 3,
                      let data = CommandLine.arguments[2].data(using: .utf8) else { throw CaptureError.usage }
                let request = try JSONDecoder().decode(CaptureRequest.self, from: data)
                try await NativeRecorder(request: request).run()
            default:
                throw CaptureError.usage
            }
        } catch {
            emit(["event": "error", "message": String(describing: error)])
            exit(1)
        }
    }
}
