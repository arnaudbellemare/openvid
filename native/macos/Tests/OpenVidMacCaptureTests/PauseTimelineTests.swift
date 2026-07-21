import CoreMedia
import Testing
@testable import OpenVidMacCaptureCore

@Test func accumulatesMultiplePausedIntervals() {
    var timeline = PauseTimeline()

    let firstPause = timeline.pause(at: CMTime(seconds: 2, preferredTimescale: 1_000))
    let duplicatePause = timeline.pause(at: CMTime(seconds: 3, preferredTimescale: 1_000))
    #expect(firstPause)
    #expect(!duplicatePause)
    #expect(timeline.state.paused)
    let firstResume = timeline.resume(at: CMTime(seconds: 5, preferredTimescale: 1_000))
    let duplicateResume = timeline.resume(at: CMTime(seconds: 6, preferredTimescale: 1_000))
    #expect(firstResume)
    #expect(!duplicateResume)

    let secondPause = timeline.pause(at: CMTime(seconds: 8, preferredTimescale: 1_000))
    let secondResume = timeline.resume(at: CMTime(seconds: 9.5, preferredTimescale: 1_000))
    #expect(secondPause)
    #expect(secondResume)
    #expect(!timeline.state.paused)
    #expect(abs(CMTimeGetSeconds(timeline.state.offset) - 4.5) < 0.000_001)
}

@Test func rejectsInvalidAndBackwardClockValuesWithoutNegativeOffset() {
    var timeline = PauseTimeline()

    let invalidPause = timeline.pause(at: .invalid)
    let validPause = timeline.pause(at: CMTime(seconds: 10, preferredTimescale: 1_000))
    let backwardResume = timeline.resume(at: CMTime(seconds: 9, preferredTimescale: 1_000))
    #expect(!invalidPause)
    #expect(validPause)
    #expect(backwardResume)
    #expect(timeline.state.offset == .zero)
}
