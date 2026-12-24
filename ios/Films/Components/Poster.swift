import FilmsCore
import SwiftUI

struct Poster: View {
    let url: String?
    let title: String
    var size: PosterSize = .card

    var body: some View {
        RemoteImage(url: posterURL(url, size: size)) {
            PosterFallback()
                .overlay(alignment: .bottomLeading) {
                    Text(title)
                        .font(.serif(size == .thumb ? 11 : 18))
                        .foregroundStyle(.pantalla)
                        .padding(size == .thumb ? 5 : 11)
                }
        }
        .aspectRatio(2 / 3, contentMode: .fit)
        .clipShape(.rect(cornerRadius: size == .thumb ? 9 : Metrics.posterRadius))
        .accessibilityLabel("Portada de \(title)")
    }
}

/// Fondo cálido para pósters y retratos sin imagen.
struct PosterFallback: View {
    var body: some View {
        LinearGradient(colors: [.butaca, .sala], startPoint: .top, endPoint: .bottom)
            .overlay {
                RadialGradient(colors: [Accent.gold.color.opacity(0.35), .clear], center: UnitPoint(x: 0.3, y: 0.15), startRadius: 0, endRadius: 90)
            }
    }
}

struct Portrait: View {
    let name: String
    let url: String?
    var initialsSize: CGFloat = 22

    var body: some View {
        RemoteImage(url: posterURL(url, size: .thumb), alignment: .top) {
            PosterFallback()
                .overlay { Text(initials).font(.serif(initialsSize)).foregroundStyle(.pantalla) }
        }
        .aspectRatio(1, contentMode: .fit)
        .accessibilityHidden(true)
    }

    private var initials: String {
        let parts = name.split(separator: " ")
        return [parts.first, parts.count > 1 ? parts.last : nil].compactMap { $0?.first.map(String.init) }.joined().uppercased()
    }
}

/// Portada de la ficha: tocarla la amplía a pantalla completa.
struct PosterZoom: View {
    let url: String?
    let title: String
    @State private var open = false

    var body: some View {
        Button { open = true } label: {
            Poster(url: url, title: title)
                .overlay(alignment: .bottomTrailing) {
                    if url != nil {
                        Image(systemName: "plus.magnifyingglass")
                            .font(.system(size: 14))
                            .foregroundStyle(.pantalla)
                            .frame(width: 30, height: 30)
                            .background(Color.sala.opacity(0.8), in: .circle)
                            .padding(6)
                    }
                }
                .shadow(color: .black.opacity(0.45), radius: 15, y: 10)
        }
        .buttonStyle(.plain)
        .disabled(url == nil)
        .accessibilityLabel("Ampliar la portada de \(title)")
        .fullScreenCover(isPresented: $open) {
            VStack(spacing: 13) {
                RemoteImage(url: posterURL(url, size: .hero)) { PosterFallback() }
                    .aspectRatio(2 / 3, contentMode: .fit)
                    .clipShape(.rect(cornerRadius: 10))
                Text("Toca para cerrar").font(.sans(13)).foregroundStyle(.acomodador)
            }
            .padding(17)
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .contentShape(.rect)
            .onTapGesture { open = false }
            .accessibilityAction(.escape) { open = false }
            .presentationBackground(.black.opacity(0.92))
        }
    }
}
