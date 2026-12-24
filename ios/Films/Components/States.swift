import FilmsCore
import SwiftUI

/// Contenido de una pantalla que depende del catálogo: cargando, error con reintento, o los datos.
struct CatalogGate<Content: View>: View {
    @Environment(CatalogStore.self) private var catalog
    @ViewBuilder var content: Content

    var body: some View {
        if !catalog.isEmpty {
            content
        } else if catalog.failed && !catalog.loading {
            VStack(spacing: 17) {
                Text("No se pudo cargar el catálogo").font(.display(23)).foregroundStyle(.pantalla)
                Text("Revisa la conexión y prueba de nuevo.").font(.sans(15)).foregroundStyle(.acomodador)
                Button("Reintentar") { Task { await catalog.refresh() } }
                    .buttonStyle(PrimaryButtonStyle())
                    .frame(maxWidth: 220)
            }
            .multilineTextAlignment(.center)
            .padding(Metrics.margin)
            .frame(maxWidth: .infinity, maxHeight: .infinity)
        } else {
            ProgressView("Abriendo el catálogo…")
                .font(.sans(15))
                .foregroundStyle(.acomodador)
                .frame(maxWidth: .infinity, maxHeight: .infinity)
        }
    }
}

/// Aviso discreto cuando se enseña lo guardado en el iPhone porque no se pudo actualizar.
struct StaleNotice: View {
    @Environment(CatalogStore.self) private var catalog

    var body: some View {
        if catalog.failed, let savedAt = catalog.savedAt {
            Text("No se ha podido actualizar. Lo que ves es de \(Format.age(since: savedAt)).")
                .font(.sans(14))
                .foregroundStyle(.acomodador)
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(.vertical, 8)
        }
    }
}
