import CoreGraphics

private let printableKeyLabels: [CGKeyCode: String] = [
    0: "A", 1: "S", 2: "D", 3: "F", 4: "H", 5: "G", 6: "Z", 7: "X", 8: "C", 9: "V",
    11: "B", 12: "Q", 13: "W", 14: "E", 15: "R", 16: "Y", 17: "T",
    18: "1", 19: "2", 20: "3", 21: "4", 22: "6", 23: "5", 24: "=", 25: "9", 26: "7",
    27: "−", 28: "8", 29: "0", 30: "]", 31: "O", 32: "U", 33: "[", 34: "I", 35: "P",
    37: "L", 38: "J", 39: "'", 40: "K", 41: ";", 42: "\\", 43: ",", 44: "/",
    45: "N", 46: "M", 47: ".", 49: "Space", 50: "`",
]

private let safeNamedKeyLabels: [CGKeyCode: String] = [
    36: "Return", 48: "Tab", 51: "Delete", 53: "Escape",
    96: "F5", 97: "F6", 98: "F7", 99: "F3", 100: "F8", 101: "F9",
    103: "F11", 109: "F10", 111: "F12", 117: "Forward Delete", 118: "F4", 120: "F2", 122: "F1",
    115: "Home", 116: "Page Up", 119: "End", 121: "Page Down",
    123: "←", 124: "→", 125: "↓", 126: "↑",
]

/// Returns a display-only shortcut representation without ever decoding typed text.
/// Printable keys are accepted only with Command or Control held.
public func safeKeystroke(keyCode: CGKeyCode, flags: CGEventFlags) -> [String]? {
    let hasCommand = flags.contains(.maskCommand)
    let hasControl = flags.contains(.maskControl)
    let hasPrimaryShortcutModifier = hasCommand || hasControl

    let keyLabel: String
    if let named = safeNamedKeyLabels[keyCode] {
        keyLabel = named
    } else if hasPrimaryShortcutModifier, let printable = printableKeyLabels[keyCode] {
        keyLabel = printable
    } else {
        return nil
    }

    var keys: [String] = []
    if hasControl { keys.append("⌃") }
    if flags.contains(.maskAlternate) { keys.append("⌥") }
    if flags.contains(.maskShift) { keys.append("⇧") }
    if hasCommand { keys.append("⌘") }
    keys.append(keyLabel)
    return keys
}
