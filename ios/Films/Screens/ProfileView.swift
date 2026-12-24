import FilmsCore
import SwiftUI

/// Perfil sin cuenta: gustos, país y color. Lo que se elige queda en este iPhone.
struct ProfileView: View {
    @Environment(Settings.self) private var settings
    @Environment(CatalogStore.self) private var catalog

    var body: some View {
        @Bindable var settings = settings
        ScrollView {
            VStack(alignment: .leading, spacing: 34) {
                VStack(alignment: .leading, spacing: 4) {
                    Text("Perfil").font(.display(32)).foregroundStyle(.pantalla).accessibilityAddTraits(.isHeader)
                    Text("Sin sesión: lo que elijas queda en este iPhone.").font(.sans(15)).foregroundStyle(.acomodador)
                }
                group("Gustos") {
                    Row("Ocultar terror") { Toggle("Ocultar terror", isOn: $settings.prefs.hideHorror).labelsHidden().padding(.trailing, 2) }
                    Row("IMDb mínimo") {
                        Choice("IMDb mínimo", selection: $settings.prefs.minIMDb, options: [nil, 7, 7.5, 8]) { $0.map { "\(Format.score($0))+" } ?? "Sin mínimo" }
                    }
                    Row("Rotten Tomatoes mínimo") {
                        Choice("Rotten Tomatoes mínimo", selection: $settings.prefs.minRT, options: [nil, 75, 80, 90]) { $0.map { "\(Int($0))+" } ?? "Sin mínimo" }
                    }
                }
                group("País", note: "La disponibilidad y el catálogo se filtran por este país. Las sugerencias del día salen de lo que ven Erbin y Vane; si en tu país no están, no aparecen.") {
                    Row("País de visionado") {
                        Choice("País de visionado", selection: $settings.country, options: Regions.sorted) { "\(Regions.name($0)) (\($0))" }
                    }
                    if let region = catalog.region { regionNote(region) }
                }
                group("Color") {
                    LazyVGrid(columns: Array(repeating: GridItem(.flexible()), count: 4), spacing: 13) {
                        ForEach(Accent.allCases) { swatch($0) }
                    }
                    .padding(.top, 9)
                }
                VStack(alignment: .leading, spacing: 0) {
                    Text("Films \(version)").font(.sans(13)).foregroundStyle(.acomodador)
                    TMDBNotice()
                }
            }
            .padding(.horizontal, Metrics.margin)
            .padding(.top, 17)
        }
    }

    private var version: String {
        let info = Bundle.main.infoDictionary ?? [:]
        return "\(info["CFBundleShortVersionString"] as? String ?? "") (\(info["CFBundleVersion"] as? String ?? ""))"
    }

    private func group<Content: View>(_ title: String, note: String? = nil, @ViewBuilder content: () -> Content) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(title).font(.display(21)).foregroundStyle(.pantalla).accessibilityAddTraits(.isHeader)
            if let note { Text(note).font(.sans(13)).foregroundStyle(.acomodador) }
            content()
        }
    }

    @ViewBuilder private func regionNote(_ region: RegionStatus) -> some View {
        if region.status == "pending" {
            Text("Preparando el catálogo en \(settings.countryName)… \(region.movies_done)/\(region.movies_total)")
                .font(.sans(15)).foregroundStyle(.acomodador).padding(.top, 9)
        } else if region.status == "error" {
            HStack {
                Text("No se pudo preparar el país.")
                Button("Reintentar") { Task { await catalog.prepareRegion() } }.underline()
            }
            .font(.sans(15)).foregroundStyle(.pantalla).padding(.top, 9)
        }
    }

    private func swatch(_ accent: Accent) -> some View {
        let on = settings.accent == accent
        return Button { settings.accent = accent } label: {
            VStack(spacing: 6) {
                Circle().fill(accent.color).frame(width: 47, height: 47)
                    .padding(4)
                    .overlay { if on { Circle().strokeBorder(.pantalla, lineWidth: 2) } }
                Text(accent.label).font(.sans(11)).foregroundStyle(.acomodador)
            }
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(on ? .isSelected : [])
    }
}

private struct Row<Control: View>: View {
    let title: String
    let control: Control

    init(_ title: String, @ViewBuilder control: () -> Control) {
        self.title = title
        self.control = control()
    }

    var body: some View {
        VStack(spacing: 0) {
            HStack {
                Text(title).font(.sans(15)).foregroundStyle(.pantalla)
                Spacer()
                control
            }
            .frame(minHeight: 51)
            Rectangle().fill(Color.borde.opacity(0.6)).frame(height: 1)
        }
    }
}

private struct Choice<Value: Hashable>: View {
    let title: String
    @Binding var selection: Value
    let options: [Value]
    let label: (Value) -> String
    @Environment(\.accent) private var accent

    init(_ title: String, selection: Binding<Value>, options: [Value], label: @escaping (Value) -> String) {
        self.title = title
        _selection = selection
        self.options = options
        self.label = label
    }

    var body: some View {
        Menu {
            Picker(title, selection: $selection) {
                ForEach(options, id: \.self) { Text(label($0)).tag($0) }
            }
        } label: {
            HStack(spacing: 6) {
                Text(label(selection))
                Image(systemName: "chevron.up.chevron.down").font(.system(size: 11, weight: .medium))
            }
            .font(.sans(15))
            .foregroundStyle(accent)
            .frame(minHeight: 44)
            .contentShape(.rect)
        }
        .accessibilityLabel(title)
        .accessibilityValue(label(selection))
    }
}
