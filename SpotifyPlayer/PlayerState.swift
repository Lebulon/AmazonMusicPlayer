import Foundation
import Combine

final class PlayerState: ObservableObject {
    @Published var title: String?
    @Published var artist: String?
    @Published var artworkURL: URL?
    @Published var isPlaying: Bool = false
    @Published var position: Double?   // seconds elapsed in current track
    @Published var duration: Double?   // total seconds of current track

    /// 0...1 fraction of the track currently elapsed, or nil if unknown.
    var progress: Double? {
        guard let position, let duration, duration > 0 else { return nil }
        return min(max(position / duration, 0), 1)
    }
}
