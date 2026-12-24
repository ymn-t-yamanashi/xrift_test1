import UIKit
import WebKit

@main
final class AppDelegate: UIResponder, UIApplicationDelegate {
    var window: UIWindow?

    func application(_ application: UIApplication, didFinishLaunchingWithOptions options: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        let window = UIWindow(frame: UIScreen.main.bounds)
        window.rootViewController = WorldController()
        window.makeKeyAndVisible()
        self.window = window
        return true
    }
}

final class WorldController: UIViewController {
    private var web: WKWebView!
    private let status = UILabel()
    private var timer: Timer?
    private var peak: Double = 0
    private var started = false

    override var prefersStatusBarHidden: Bool { true }

    override func viewDidLoad() {
        super.viewDidLoad()
        let configuration = WKWebViewConfiguration()
        configuration.userContentController.addUserScript(WKUserScript(source: """
            window.__touchTest = { down: false };
            document.addEventListener('pointerdown', e => {
              if (e.pointerType === 'touch') window.__touchTest.down = true;
            }, true);
            document.addEventListener('pointerup', () => { window.__touchTest.down = false }, true);
            document.addEventListener('pointercancel', () => { window.__touchTest.down = false }, true);
            """, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        web = WKWebView(frame: view.bounds, configuration: configuration)
        web.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        view.addSubview(web)
        status.frame = CGRect(x: 0, y: 0, width: 1, height: 1)
        status.isAccessibilityElement = true
        status.accessibilityIdentifier = "touch-test-status"
        status.textColor = .clear
        view.addSubview(status)
        let args = ProcessInfo.processInfo.arguments
        guard let index = args.firstIndex(of: "--world-url"), index + 1 < args.count,
              let url = URL(string: args[index + 1]) else { return }
        web.load(URLRequest(url: url))
        timer = Timer.scheduledTimer(withTimeInterval: 0.15, repeats: true) { [weak self] _ in self?.poll() }
    }

    private func poll() {
        web.evaluateJavaScript("""
            (() => {
              const speed = document.querySelector('[data-movement-speed]');
              const stick = Array.from(document.querySelectorAll('div')).find(e =>
                e.style.touchAction === 'none' && e.style.width === '100px' && e.style.height === '100px');
              if (!speed || !stick) return null;
              const r = stick.getBoundingClientRect();
              return { speed: parseFloat(speed.textContent), x: r.left + r.width / 2,
                y: r.top + r.height / 2, down: !!window.__touchTest?.down };
            })()
            """) { [weak self] value, _ in
            guard let self = self, let data = value as? [String: Any],
                  let speed = data["speed"] as? Double, let x = data["x"] as? Double,
                  let y = data["y"] as? Double else { return }
            let down = data["down"] as? Bool ?? false
            if down { self.started = true; self.peak = max(self.peak, speed) }
            self.status.text = String(format: "ready|%.1f|%.1f|%.2f|%.2f|%@", x, y, self.peak, speed, self.started && !down ? "released" : "waiting")
            self.status.accessibilityLabel = self.status.text
        }
    }

    deinit { timer?.invalidate() }
}
