// swift-tools-version: 6.0

import PackageDescription

let package = Package(
    name: "OpenVidMacCapture",
    platforms: [.macOS(.v15)],
    products: [
        .executable(name: "openvid-mac-capture", targets: ["OpenVidMacCapture"]),
    ],
    targets: [
        .target(name: "OpenVidMacCaptureCore"),
        .executableTarget(
            name: "OpenVidMacCapture",
            dependencies: ["OpenVidMacCaptureCore"]
        ),
        .testTarget(
            name: "OpenVidMacCaptureTests",
            dependencies: ["OpenVidMacCaptureCore"]
        ),
    ]
)
