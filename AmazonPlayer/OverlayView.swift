import SwiftUI

struct OverlayView: View {
    @ObservedObject var state: PlayerState
    let onTogglePlayer: () -> Void
    let onReloadPlayer: () -> Void
    let onPrev: () -> Void
    let onPlayPause: () -> Void
    let onNext: () -> Void

    @State private var isHovering = false
    @State private var launchAtLogin = LaunchAtLogin.isEnabled

    var body: some View {
        HStack(spacing: 0) {
            artwork
            VStack(spacing: 0) {
                mainRow
                progressBar
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .contentShape(Rectangle())
        .onHover { hovering in
            withAnimation(.easeInOut(duration: 0.12)) {
                isHovering = hovering
            }
        }
        .contextMenu {
            Button("Show / Hide Player", action: onTogglePlayer)
            Button("Reload Player", action: onReloadPlayer)
            Divider()
            Toggle("Launch at Login", isOn: Binding(
                get: { launchAtLogin },
                set: { newValue in
                    LaunchAtLogin.setEnabled(newValue)
                    launchAtLogin = LaunchAtLogin.isEnabled
                }
            ))
            Divider()
            Button("Quit") { NSApp.terminate(nil) }
        }
    }

    @ViewBuilder
    private var artwork: some View {
        if let url = state.artworkURL {
            AsyncImage(url: url) { phase in
                switch phase {
                case .success(let image):
                    image.resizable().aspectRatio(contentMode: .fill)
                default:
                    Color.white.opacity(0.08)
                }
            }
            .frame(width: 60, height: 60)
            .clipped()
        } else {
            Color.white.opacity(0.08)
                .frame(width: 60, height: 60)
        }
    }

    private var mainRow: some View {
        HStack(spacing: 8) {
            VStack(alignment: .leading, spacing: 1) {
                Text(state.title ?? "Sign in to Amazon Music")
                    .font(.system(size: 13, weight: .medium))
                    .foregroundColor(.white)
                    .lineLimit(1)
                    .truncationMode(.tail)
                if let artist = state.artist {
                    Text(artist)
                        .font(.system(size: 11))
                        .foregroundColor(.white.opacity(0.7))
                        .lineLimit(1)
                        .truncationMode(.tail)
                }
            }
            Spacer(minLength: 4)

            // Hover-revealed buttons appear to the LEFT of the media controls so
            // the prev/play/next anchors don't shift under the cursor on hover.
            if isHovering {
                controlButton("rectangle.on.rectangle", size: 11, action: onTogglePlayer)
                controlButton("xmark", size: 11) { NSApp.terminate(nil) }
            }

            controlButton("backward.fill", action: onPrev)
            controlButton(state.isPlaying ? "pause.fill" : "play.fill", action: onPlayPause)
            controlButton("forward.fill", action: onNext)
        }
        .padding(.horizontal, 12)
        .frame(maxHeight: .infinity)
    }

    private var progressBar: some View {
        GeometryReader { geo in
            ZStack(alignment: .leading) {
                Color.white.opacity(0.12)
                Color.white.opacity(0.55)
                    .frame(width: geo.size.width * (state.progress ?? 0))
            }
        }
        .frame(height: 2)
    }

    private func controlButton(_ symbol: String,
                               size: CGFloat = 13,
                               action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Image(systemName: symbol)
                .font(.system(size: size, weight: .medium))
                .foregroundColor(.white)
                .frame(width: 18, height: 18)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }
}
