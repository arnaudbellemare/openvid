import Testing
@testable import OpenVidMacCaptureCore

@Test func fitsCaptureWithoutStretchingOrUpscaling() {
    #expect(CaptureDimensions.fitted(
        nativeWidth: 5_120,
        nativeHeight: 2_880,
        requestedWidth: 3_840,
        requestedHeight: 2_160
    ) == CaptureDimensions(width: 3_840, height: 2_160))

    #expect(CaptureDimensions.fitted(
        nativeWidth: 1_440,
        nativeHeight: 900,
        requestedWidth: 3_840,
        requestedHeight: 2_160
    ) == CaptureDimensions(width: 1_440, height: 900))

    #expect(CaptureDimensions.fitted(
        nativeWidth: 1_920,
        nativeHeight: 1_200,
        requestedWidth: 1_920,
        requestedHeight: 1_080
    ) == CaptureDimensions(width: 1_728, height: 1_080))
}

@Test func clampsUnsafeFrameRates() {
    #expect(normalizedFrameRate(nil) == 60)
    #expect(normalizedFrameRate(-1) == 1)
    #expect(normalizedFrameRate(240) == 120)
}

@Test func boundsCaptureDurationToImportableFileSize() {
    let duration = maximumCaptureDurationSeconds(
        maxOutputBytes: Int64(3_500_000_000),
        videoBitRate: 45_000_000,
        audioBitRate: 320_000
    )
    #expect(duration > 500)
    #expect(duration < 700)
    #expect(maximumCaptureDurationSeconds(
        maxOutputBytes: Int64(4_000_000_000),
        videoBitRate: 12_000_000,
        audioBitRate: 0
    ) < 4 * 60 * 60)
}
