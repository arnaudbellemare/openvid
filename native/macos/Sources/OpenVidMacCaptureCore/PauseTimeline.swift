import CoreMedia

/// Tracks paused host-clock intervals so every captured media stream can share one timeline.
public struct PauseTimeline {
    public private(set) var isPaused = false
    public private(set) var totalPausedDuration = CMTime.zero
    private var pauseStartedAt: CMTime?

    public init() {}

    public mutating func pause(at time: CMTime) -> Bool {
        guard !isPaused, time.isValid else { return false }
        isPaused = true
        pauseStartedAt = time
        return true
    }

    public mutating func resume(at time: CMTime) -> Bool {
        guard isPaused, let pauseStartedAt, time.isValid else { return false }
        let interval = CMTimeSubtract(time, pauseStartedAt)
        if interval.isValid, interval >= .zero {
            totalPausedDuration = CMTimeAdd(totalPausedDuration, interval)
        }
        isPaused = false
        self.pauseStartedAt = nil
        return true
    }

    public var state: (paused: Bool, offset: CMTime) {
        (isPaused, totalPausedDuration)
    }
}
