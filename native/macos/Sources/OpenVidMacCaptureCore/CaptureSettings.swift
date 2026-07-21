import Foundation

public struct CaptureDimensions: Equatable, Sendable {
    public let width: Int
    public let height: Int

    public init(width: Int, height: Int) {
        self.width = width
        self.height = height
    }

    /// Fits the native source into the requested bounds without stretching or upscaling.
    public static func fitted(
        nativeWidth: Int,
        nativeHeight: Int,
        requestedWidth: Int?,
        requestedHeight: Int?,
        maximumDimension: Int = 4_096
    ) -> CaptureDimensions {
        let sourceWidth = max(2, nativeWidth)
        let sourceHeight = max(2, nativeHeight)
        let widthBound = min(maximumDimension, max(2, requestedWidth ?? sourceWidth))
        let heightBound = min(maximumDimension, max(2, requestedHeight ?? sourceHeight))
        let scale = min(
            1,
            Double(widthBound) / Double(sourceWidth),
            Double(heightBound) / Double(sourceHeight)
        )
        return CaptureDimensions(
            width: even(Int(Double(sourceWidth) * scale)),
            height: even(Int(Double(sourceHeight) * scale))
        )
    }

    private static func even(_ value: Int) -> Int {
        max(2, value - value % 2)
    }
}

public func normalizedFrameRate(_ requested: Int?) -> Int {
    min(120, max(1, requested ?? 60))
}

public func maximumCaptureDurationSeconds(
    maxOutputBytes: Int64,
    videoBitRate: Int,
    audioBitRate: Int,
    maximumDurationSeconds: Double = 4 * 60 * 60,
    safetyFactor: Double = 0.94
) -> Double {
    let bytes = max(1, maxOutputBytes)
    let bitsPerSecond = max(1, videoBitRate + audioBitRate)
    let estimated = (Double(bytes) * 8 * min(1, max(0.5, safetyFactor))) / Double(bitsPerSecond)
    return min(maximumDurationSeconds, max(1, floor(estimated)))
}
