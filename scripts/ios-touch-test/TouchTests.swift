import XCTest

final class TouchTests: XCTestCase {
    func testJoystickMovesAndStops() {
        let app = XCUIApplication()
        app.launchArguments = ["--world-url", LocalConfig.url]
        app.launch()
        let status = app.staticTexts["touch-test-status"]
        let ready = NSPredicate(format: "label BEGINSWITH %@", "ready|")
        expectation(for: ready, evaluatedWith: status)
        waitForExpectations(timeout: 120)
        let fields = status.label.components(separatedBy: "|")
        guard fields.count == 6, let x = Double(fields[1]), let y = Double(fields[2]) else {
            XCTFail("ジョイスティック座標を取得できません")
            return
        }
        // 実際のタッチで倒し、保持してから解放する。
        let origin = app.webViews.firstMatch.coordinate(withNormalizedOffset: .zero)
        let center = origin.withOffset(CGVector(dx: x, dy: y))
        let forward = origin.withOffset(CGVector(dx: x, dy: y - 38))
        center.press(forDuration: 0.1, thenDragTo: forward, withVelocity: .slow, thenHoldForDuration: 2)
        let stopped = NSPredicate { _, _ in
            let values = status.label.components(separatedBy: "|")
            guard values.count == 6, let peak = Double(values[3]), let speed = Double(values[4]) else { return false }
            return peak > 0.5 && speed < 0.5 && values[5] == "released"
        }
        expectation(for: stopped, evaluatedWith: status)
        waitForExpectations(timeout: 20)
    }
}
