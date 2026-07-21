import CoreGraphics
import Testing
@testable import OpenVidMacCaptureCore

@Test func recordsShortcutsWithoutDecodingTypedText() {
    #expect(safeKeystroke(keyCode: 8, flags: [.maskCommand]) == ["⌘", "C"])
    #expect(safeKeystroke(keyCode: 35, flags: [.maskControl, .maskShift]) == ["⌃", "⇧", "P"])
    #expect(safeKeystroke(keyCode: 8, flags: []) == nil)
    #expect(safeKeystroke(keyCode: 0, flags: [.maskAlternate]) == nil)
    #expect(safeKeystroke(keyCode: 49, flags: [.maskCommand]) == ["⌘", "Space"])
}

@Test func permitsOnlyNamedNonTextKeysWithoutShortcutModifiers() {
    #expect(safeKeystroke(keyCode: 53, flags: []) == ["Escape"])
    #expect(safeKeystroke(keyCode: 123, flags: [.maskShift]) == ["⇧", "←"])
    #expect(safeKeystroke(keyCode: 49, flags: []) == nil)
}
