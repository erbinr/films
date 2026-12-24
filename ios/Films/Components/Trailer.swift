import FilmsCore
import SwiftUI
import WebKit

struct TrailerButton: View {
    let movie: Movie
    @State private var open = false

    var body: some View {
        if let id = youtubeId(movie.trailerURL) {
            Button { open = true } label: { Label("Ver tráiler", systemImage: "play.fill") }
                .buttonStyle(PrimaryButtonStyle())
                .sheet(isPresented: $open) { TrailerSheet(videoId: id, title: movie.primaryTitle) }
        }
    }
}

private struct TrailerSheet: View {
    let videoId: String
    let title: String
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        VStack(alignment: .leading, spacing: 13) {
            HStack(alignment: .top) {
                VStack(alignment: .leading, spacing: 4) {
                    Text("Tráiler · \(title)").font(.display(23)).foregroundStyle(.pantalla)
                    Text("Tráiler en inglés, desde YouTube.").font(.sans(14)).foregroundStyle(.acomodador)
                }
                Spacer()
                Button { dismiss() } label: { Image(systemName: "xmark").frame(width: 44, height: 44) }
                    .foregroundStyle(.pantalla)
                    .accessibilityLabel("Cerrar")
            }
            YouTubePlayer(videoId: videoId)
                .aspectRatio(16 / 9, contentMode: .fit)
                .clipShape(.rect(cornerRadius: 10))
        }
        .padding(17)
        .frame(maxHeight: .infinity, alignment: .top)
        .presentationDetents([.medium, .large])
        .presentationDragIndicator(.visible)
        .presentationBackground(Color.butaca)
    }
}

/// YouTube solo permite incrustar su reproductor en una página web con origen conocido (sin él da el error 153).
private struct YouTubePlayer: UIViewRepresentable {
    let videoId: String

    func makeUIView(context: Context) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.allowsInlineMediaPlayback = true
        config.mediaTypesRequiringUserActionForPlayback = []
        let view = WKWebView(frame: .zero, configuration: config)
        view.isOpaque = false
        view.backgroundColor = .black
        view.scrollView.isScrollEnabled = false
        let id = videoId.addingPercentEncoding(withAllowedCharacters: .alphanumerics.union(CharacterSet(charactersIn: "-_"))) ?? ""
        view.loadHTMLString("""
        <!doctype html><meta name="viewport" content="width=device-width"><meta name="referrer" content="strict-origin-when-cross-origin">
        <style>html,body{margin:0;height:100%;background:#000}iframe{width:100%;height:100%;border:0}</style>
        <iframe src="https://www.youtube-nocookie.com/embed/\(id)?rel=0&playsinline=1" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe>
        """, baseURL: Links.web)
        return view
    }

    func updateUIView(_ view: WKWebView, context: Context) {}
}
