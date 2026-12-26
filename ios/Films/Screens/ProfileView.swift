import FilmsCore
import SwiftUI

struct ProfileView: View {
    @Environment(Settings.self) private var settings
    @Environment(CatalogStore.self) private var catalog
    @Environment(AccountStore.self) private var account
    @Environment(\.accent) private var accent
    @State private var leaving = false

    var body: some View {
        @Bindable var settings = settings
        ScrollView {
            VStack(alignment: .leading, spacing: 34) {
                header
                if account.user == nil { SignInButton() } else {
                    HouseholdPanel()
                    Panel(title: "Tu año", note: "El recuento solo cuenta lo que está en el diario.") {
                        NavigationLink(value: Route.review) { LinkRow("Repasar vistas de \(Format.today().prefix(4))") }.buttonStyle(.plain).accessibilityIdentifier("repasar")
                    }
                    if account.canUseAI { AIPanel() }
                    AlertsPanel()
                }
                Panel(title: "Gustos") {
                    Row("Ocultar terror") { Toggle("Ocultar terror", isOn: $settings.prefs.hideHorror).labelsHidden().tint(accent) }
                    Row("IMDb mínimo") {
                        Choice("IMDb mínimo", selection: $settings.prefs.minIMDb, options: [nil, 7, 7.5, 8]) { $0.map { "\(Format.score($0))+" } ?? "Sin mínimo" }
                    }
                    Row("Rotten Tomatoes mínimo") {
                        Choice("Rotten Tomatoes mínimo", selection: $settings.prefs.minRT, options: [nil, 75, 80, 90]) { $0.map { "\(Int($0))+" } ?? "Sin mínimo" }
                    }
                }
                Panel(title: "País", note: "La disponibilidad y el catálogo se filtran por este país. Las sugerencias del día salen de lo que ven Erbin y Vane; si en tu país no están, no aparecen. El cine NOS es solo de Portugal.") {
                    Row("País de visionado") {
                        Choice("País de visionado", selection: $settings.country, options: Regions.sorted) { "\(Regions.name($0)) (\($0))" }
                    }
                    Button { Task { await useNetworkCountry() } } label: { LinkRow("Usar el país donde estoy", icon: "location") }.buttonStyle(.plain)
                    if let region = catalog.region { regionNote(region) }
                }
                Panel(title: "Color") {
                    LazyVGrid(columns: Array(repeating: GridItem(.flexible()), count: 4), spacing: 13) {
                        ForEach(Accent.allCases) { swatch($0) }
                    }
                    .padding(.vertical, 15)
                }
                icon
                animations
                VStack(alignment: .leading, spacing: 0) {
                    if account.user != nil {
                        Button("Cerrar sesión") { leaving = true }
                            .buttonStyle(QuietButtonStyle())
                            .padding(.bottom, 17)
                            .confirmationDialog("¿Cerrar sesión?", isPresented: $leaving, titleVisibility: .visible) {
                                Button("Cerrar sesión", role: .destructive) { Task { await account.signOut() } }
                            } message: { Text("Tus listas siguen guardadas en tu cuenta.") }
                    }
                    Text("Films \(version)").font(.sans(13)).foregroundStyle(.acomodador)
                    TMDBNotice()
                }
            }
            .padding(.horizontal, Metrics.margin)
            .padding(.top, 17)
        }
        .rootScreen()
        .refreshable { await account.refresh() }
    }

    private var icon: some View {
        Panel(title: "Ícono", note: "El color de la cámara en la pantalla de inicio. Lleva gorro de Santa del 1 al 25 de diciembre y fuegos artificiales del 26 al 31: cambia al abrir Films, y iOS avisa cada vez.") {
            LazyVGrid(columns: Array(repeating: GridItem(.flexible()), count: 4), spacing: 13) {
                ForEach(Accent.allCases) { iconChoice($0) }
            }
            .padding(.vertical, 15)
        }
    }

    private func iconChoice(_ item: Accent) -> some View {
        let on = settings.icon == item
        return Button { Task { await choose(icon: item) } } label: {
            VStack(spacing: 6) {
                IconTile(color: item).padding(4)
                    .overlay { if on { RoundedRectangle(cornerRadius: 17).strokeBorder(.pantalla, lineWidth: 2) } }
                Text(item.label).font(.sans(12)).foregroundStyle(on ? .pantalla : .acomodador)
            }
            .contentShape(.rect)
        }
        .buttonStyle(.plain)
        .accessibilityLabel("Ícono \(item.label)")
        .accessibilityIdentifier("icono-\(item.rawValue)")
        .accessibilityAddTraits(on ? .isSelected : [])
        .sensoryFeedback(.selection, trigger: on) { _, now in now }
    }

    private func choose(icon item: Accent) async {
        let before = settings.icon
        settings.icon = item
        do { try await AppIcon.apply(item) } catch {
            settings.icon = before
            account.toast = Toast(text: "No se pudo cambiar el ícono.", failed: true)
        }
    }

    private var animations: some View {
        @Bindable var settings = settings
        return Panel(title: "Animaciones", note: "Santa pasa del 24 de noviembre al 5 de enero, y los fuegos artificiales del 26 al 31 de diciembre en su lugar. Se guarda en este iPhone.") {
            Row("Santa en trineo") {
                Toggle("Santa en trineo", isOn: $settings.santa).labelsHidden().tint(accent).accessibilityIdentifier("santa")
            }
            Row("Fuegos artificiales") {
                Toggle("Fuegos artificiales", isOn: $settings.fireworks).labelsHidden().tint(accent).accessibilityIdentifier("fuegos")
            }
        }
    }

    private var header: some View {
        HStack(spacing: 15) {
            if let user = account.user {
                Portrait(name: user.name, url: user.avatarURL).frame(width: 60).clipShape(.circle)
            }
            VStack(alignment: .leading, spacing: 3) {
                Text(account.user?.name ?? "Perfil").font(.display(32)).foregroundStyle(.pantalla).accessibilityAddTraits(.isHeader)
                if account.user == nil {
                    Text("Sin sesión: lo que elijas queda en este iPhone.").font(.sans(15)).foregroundStyle(.acomodador)
                } else if account.pending > 0 {
                    Text(account.pending == 1 ? "1 cambio por enviar" : "\(account.pending) cambios por enviar").font(.sans(15)).foregroundStyle(.acomodador)
                }
            }
            Spacer(minLength: 0)
            if account.user != nil { ChangesButton() }
        }
    }

    private var version: String {
        let info = Bundle.main.infoDictionary ?? [:]
        return "\(info["CFBundleShortVersionString"] as? String ?? "") (\(info["CFBundleVersion"] as? String ?? ""))"
    }

    /// País de la red, como en la web: no hace falta pedir permiso de ubicación.
    private func useNetworkCountry() async {
        struct Reply: Decodable { let country: String? }
        let found = try? await URLSession.shared.data(from: Links.web.appending(path: "api/geo"))
        guard let data = found?.0, let code = try? JSONDecoder().decode(Reply.self, from: data).country, Regions.codes.contains(code) else {
            account.toast = Toast(text: "No se pudo saber el país.", failed: true)
            return
        }
        settings.country = code
        account.toast = Toast(text: "País: \(Regions.name(code))")
    }

    @ViewBuilder private func regionNote(_ region: RegionStatus) -> some View {
        if region.status == "pending" {
            Text("Preparando el catálogo en \(settings.countryName)… \(region.movies_done)/\(region.movies_total)")
                .font(.sans(15)).monospacedDigit().foregroundStyle(.acomodador).frame(maxWidth: .infinity, minHeight: 51, alignment: .leading)
        } else if region.status == "error" {
            Row("No se pudo preparar \(settings.countryName).") {
                Button("Reintentar") { Task { await catalog.prepareRegion() } }.buttonStyle(.plain).font(.sans(15)).foregroundStyle(accent).frame(minHeight: 44)
            }
        }
    }

    private func swatch(_ item: Accent) -> some View {
        let on = settings.accent == item
        return Button { withAnimation(.easeInOut(duration: 0.25)) { settings.accent = item } } label: {
            VStack(spacing: 6) {
                Circle().fill(item.color).frame(width: 42, height: 42).padding(4)
                    .overlay { if on { Circle().strokeBorder(.pantalla, lineWidth: 2) } }
                Text(item.label).font(.sans(12)).foregroundStyle(on ? .pantalla : .acomodador)
            }
            .contentShape(.rect)
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(on ? .isSelected : [])
        .sensoryFeedback(.selection, trigger: on) { _, now in now }
    }
}

// MARK: Hogar

private struct HouseholdPanel: View {
    @Environment(AccountStore.self) private var account
    @Environment(\.accent) private var accent
    @State private var code = ""
    @State private var leaving = false

    var body: some View {
        Panel(title: "Hogar", note: "Comparte el código para ver las listas del otro, juntar lo que quieren ver y marcar a la vez lo que ven juntos.") {
            if let household = account.household {
                HStack {
                    VStack(alignment: .leading, spacing: 2) {
                        let names = household.members.map { $0.name ?? "Sin nombre todavía" }
                        Text(names.count > 1 ? names.joined(separator: " y ") : "Solo tú por ahora").font(.sans(17)).foregroundStyle(.pantalla)
                        if let code = household.joinCode { Text("Código \(code)").font(.sans(13)).foregroundStyle(.acomodador).textSelection(.enabled) }
                    }
                    Spacer()
                    if let code = household.joinCode {
                        ShareLink(item: "Únete a mi hogar en Films con el código \(code): \(Links.web.absoluteString)") {
                            Image(systemName: "square.and.arrow.up").foregroundStyle(accent).frame(width: 44, height: 44)
                        }
                        .accessibilityLabel("Compartir el código")
                    }
                }
                .frame(minHeight: 60)
                Row("Marcar juntos lo que vemos juntos") {
                    Toggle("Marcar juntos lo que vemos juntos", isOn: Binding(get: { account.canMark }, set: { account.setCanMark($0) })).labelsHidden().tint(accent)
                }
                Button { leaving = true } label: { LinkRow("Salir del hogar") }
                    .buttonStyle(.plain)
                    .confirmationDialog("¿Salir del hogar?", isPresented: $leaving, titleVisibility: .visible) {
                        Button("Salir", role: .destructive) { Task { await account.leaveHousehold() } }
                    } message: { Text("Dejan de ver las listas del otro. Tus notas y tus listas se quedan contigo.") }
            } else {
                Button { Task { await account.createHousehold() } } label: { LinkRow("Crear hogar", icon: "house") }.buttonStyle(.plain)
                HStack(spacing: 9) {
                    TextField("Código del hogar", text: $code, prompt: Text("Código de otra persona").foregroundStyle(.acomodador))
                        .font(.sans(17)).foregroundStyle(.pantalla)
                        .textInputAutocapitalization(.characters).autocorrectionDisabled()
                        .onChange(of: code) { _, now in code = String(now.uppercased().prefix(6)) }
                    Button("Unirme") { Task { if await account.joinHousehold(code) { code = "" } } }
                        .buttonStyle(.plain).font(.sans(17, .medium)).foregroundStyle(accent)
                        .disabled(code.count < 4).opacity(code.count < 4 ? 0.5 : 1)
                }
                .frame(minHeight: 51)
            }
        }
    }
}

// MARK: Sorteo con IA

private struct AIPanel: View {
    @Environment(AccountStore.self) private var account
    @State private var status: AI.Status?
    @State private var failed = false

    var body: some View {
        Panel(title: "Sorteo con IA", note: "En «¿Qué vemos?», la IA elige entre todas las candidatas y explica por qué. El gasto es de los dos juntos, en dólares.") {
            if let status {
                Segmented("Proveedor de IA", selection: Binding(get: { status.active ?? status.preferred ?? .gemini }, set: { choose($0) }), options: AI.Provider.allCases) {
                    status.available.has($0) ? $0.label : "\($0.label) (sin clave)"
                }
                .padding(.vertical, 11)
                spend("Este mes", status.spend.month)
                spend("Total", status.spend.total)
            } else {
                Text(failed ? "No se pudo leer el estado de la IA." : "Cargando…").font(.sans(15)).foregroundStyle(.acomodador)
                    .frame(maxWidth: .infinity, minHeight: 51, alignment: .leading)
            }
        }
        .task {
            do { status = try await account.service?.aiStatus() } catch { failed = true }
        }
    }

    private func spend(_ title: String, _ bucket: AI.Bucket) -> some View {
        HStack {
            VStack(alignment: .leading, spacing: 1) {
                Text(title).font(.sans(17)).foregroundStyle(.pantalla)
                Text("Gemini \(AI.usd(bucket.gemini)), Claude \(AI.usd(bucket.claude))").font(.sans(13)).foregroundStyle(.acomodador)
            }
            Spacer()
            Text(AI.usd(bucket.total)).font(.sans(17, .semibold)).foregroundStyle(.pantalla)
        }
        .monospacedDigit()
        .frame(minHeight: 57)
    }

    private func choose(_ provider: AI.Provider) {
        guard var next = status, next.available.has(provider), provider != next.active else { return }
        let before = next
        next.preferred = provider
        next.active = provider
        status = next
        Task {
            do { try await account.service?.saveProfile(["ai_provider": .string(provider.rawValue)]) } catch {
                status = before
                account.show(error, or: "No se pudo guardar el proveedor.")
            }
        }
    }
}

// MARK: Avisos

private struct AlertsPanel: View {
    @Environment(AccountStore.self) private var account
    @Environment(Settings.self) private var settings
    @Environment(\.accent) private var accent

    var body: some View {
        let push = Push.shared
        Panel(title: "Avisos", note: "«Desaparece de una plataforma» llega cuando la oferta ya no está; no hay fecha de salida anticipada.") {
            Row("Recibir avisos en este iPhone") {
                Toggle("Recibir avisos en este iPhone", isOn: Binding(get: { push.isOn }, set: { toggle($0) })).labelsHidden().tint(accent).disabled(push.busy)
            }
            if push.isOn {
                kind("Llega una de Para ver", \.arrivals)
                kind("Desaparece de una plataforma", \.departures)
                kind("Cartelera de Forum Madeira, los domingos", \.cinemaWeek)
                if settings.country != "PT" { kind("Cine de Madeira aunque no esté en Portugal", \.cinemaOptIn) }
                kind("Recomendadas, viernes y sábado", \.dailyPicks)
                Button { Task { await test() } } label: { LinkRow("Enviar uno de prueba", icon: "bell") }.buttonStyle(.plain)
            }
        }
    }

    private func kind(_ title: String, _ key: WritableKeyPath<NotifyPrefs, Bool>) -> some View {
        Row(title) {
            Toggle(title, isOn: Binding(get: { account.notify[keyPath: key] }, set: { on in
                var next = account.notify
                next[keyPath: key] = on
                account.setNotify(next)
            })).labelsHidden().tint(accent)
        }
    }

    private func toggle(_ on: Bool) {
        guard let service = account.service else { return }
        Task {
            if on {
                do { try await Push.shared.turnOn(using: service) } catch { account.show(error, or: "No se pudieron activar los avisos.") }
            } else { await Push.shared.turnOff(using: service) }
        }
    }

    private func test() async {
        do {
            try await account.service?.testNotification()
            account.toast = Toast(text: "Enviado. Llega en unos segundos.")
        } catch { account.show(error, or: "No se pudo enviar el aviso de prueba.") }
    }
}

/// Campana: lo que llegó o se fue de las plataformas del país, con lo de Para ver señalado.
private struct ChangesButton: View {
    @Environment(CatalogStore.self) private var catalog
    @Environment(AccountStore.self) private var account
    @Environment(Settings.self) private var settings
    @Environment(Router.self) private var router
    @Environment(\.accent) private var accent
    @State private var changes: [AvailabilityChange] = []
    @State private var open = false

    private var items: [(change: AvailabilityChange, movie: Movie, listed: Bool)] {
        changes.compactMap { change in
            guard let movie = catalog.movie(change.movieId) else { return nil }
            let listed = account.status(movie.id)?.status == .watchlist
            return listed || change.arrived ? (change, movie, listed) : nil
        }.prefix(12).map { $0 }
    }

    var body: some View {
        let items = items
        Group {
            if !items.isEmpty {
                Button { open = true } label: {
                    Image(systemName: "bell").font(.system(size: 20)).foregroundStyle(.pantalla).frame(width: 44, height: 44)
                        .overlay(alignment: .topTrailing) { if items.contains(where: \.listed) { Circle().fill(accent).frame(width: 9, height: 9).padding(9) } }
                        .contentShape(.rect)
                }
                .buttonStyle(.plain)
                .accessibilityLabel("Cambios en las plataformas")
            }
        }
        .task(id: settings.country) { changes = await catalog.changes() }
        .sheet(isPresented: $open) {
            ScrollView {
                VStack(alignment: .leading, spacing: 4) {
                    Text("Cambios en \(settings.countryName)").font(.display(24)).foregroundStyle(.pantalla).padding(.bottom, 9).accessibilityAddTraits(.isHeader)
                    ForEach(items, id: \.change.id) { item in
                        Button {
                            open = false
                            router.open(.movie(item.movie.id))
                        } label: {
                            HStack(spacing: 13) {
                                Poster(url: item.movie.posterURL, title: item.movie.primaryTitle, size: .thumb).frame(width: 44)
                                VStack(alignment: .leading, spacing: 3) {
                                    Text(item.movie.primaryTitle).font(.serif(16)).foregroundStyle(.pantalla).multilineTextAlignment(.leading)
                                    Text("\(item.change.arrived ? "Acaba de llegar a" : "Ya no está en") \(providerLabel(item.change.provider, names: catalog.providerNames))")
                                        .font(.sans(13)).foregroundStyle(.acomodador)
                                }
                                Spacer(minLength: 0)
                                if item.listed { Image(systemName: "bookmark.fill").foregroundStyle(accent).accessibilityLabel("En Para ver") }
                            }
                            .padding(.vertical, 6)
                            .contentShape(.rect)
                        }
                        .buttonStyle(.plain)
                    }
                }
                .padding(21)
                .padding(.top, 9)
            }
            .presentationDetents([.medium, .large])
            .presentationDragIndicator(.visible)
            .presentationBackground(Color.butaca)
        }
    }
}

// MARK: Filas

private struct Row<Control: View>: View {
    let title: String
    let control: Control

    init(_ title: String, @ViewBuilder control: () -> Control) {
        self.title = title
        self.control = control()
    }

    var body: some View {
        HStack {
            Text(title).font(.sans(17)).foregroundStyle(.pantalla).padding(.vertical, 9)
            Spacer(minLength: 13)
            control
        }
        .frame(minHeight: 51)
    }
}

private struct LinkRow: View {
    let title: String
    var icon = "chevron.right"

    init(_ title: String, icon: String = "chevron.right") {
        self.title = title
        self.icon = icon
    }

    var body: some View {
        HStack {
            Text(title).font(.sans(17)).foregroundStyle(.pantalla)
            Spacer()
            Image(systemName: icon).font(.system(size: 14, weight: .semibold)).foregroundStyle(.acomodador)
        }
        .frame(minHeight: 51)
        .contentShape(.rect)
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
                Text(label(selection)).lineLimit(1)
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
