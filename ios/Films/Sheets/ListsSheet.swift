import FilmsCore
import SwiftUI

/// Agregar una película a tus listas, o crear una nueva con ella dentro.
struct ListsSheet: View {
    let movieId: String
    @Environment(AccountStore.self) private var account
    @Environment(\.dismiss) private var dismiss
    @Environment(\.accent) private var accent
    @State private var name = ""

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 17) {
                VStack(alignment: .leading, spacing: 3) {
                    Text("Agregar a una lista").font(.display(24)).foregroundStyle(.pantalla).accessibilityAddTraits(.isHeader)
                    Text("Las listas son tuyas. Nadie más las ve.").font(.sans(15)).foregroundStyle(.acomodador)
                }
                if account.library.lists.isEmpty {
                    Text("Todavía no tienes listas. Crea la primera aquí abajo.").font(.sans(15)).foregroundStyle(.acomodador)
                } else {
                    VStack(spacing: 7) {
                        ForEach(account.library.lists) { row($0) }
                    }
                }
                HStack(spacing: 9) {
                    TextField("Nueva lista", text: $name, prompt: Text("Domingo en el sofá").foregroundStyle(.acomodador))
                        .font(.sans(17)).foregroundStyle(.pantalla)
                        .submitLabel(.done)
                        .onSubmit(create)
                        .padding(.horizontal, 15)
                        .frame(minHeight: 51)
                        .background(.sala, in: .rect(cornerRadius: 14))
                    Button("Crear", action: create)
                        .buttonStyle(PrimaryButtonStyle())
                        .frame(width: 92)
                        .disabled(name.trimmed.isEmpty)
                        .opacity(name.trimmed.isEmpty ? 0.5 : 1)
                }
            }
            .padding(21)
            .padding(.top, 13)
        }
        .presentationDetents([.medium, .large])
        .presentationDragIndicator(.visible)
        .presentationBackground(Color.butaca)
    }

    private func row(_ list: FilmList) -> some View {
        let on = account.isIn(list.id, movieId)
        return Button { Task { await account.toggle(movieId, in: list.id) } } label: {
            HStack(spacing: 13) {
                VStack(alignment: .leading, spacing: 2) {
                    Text(list.name).font(.serif(17)).foregroundStyle(.pantalla)
                    if let description = list.description { Text(description).font(.sans(13)).foregroundStyle(.acomodador) }
                }
                .multilineTextAlignment(.leading)
                Spacer(minLength: 0)
                Image(systemName: on ? "checkmark.circle.fill" : "circle").font(.system(size: 22)).foregroundStyle(on ? accent : .acomodador)
                    .contentTransition(.symbolEffect(.replace))
            }
            .padding(.horizontal, 15)
            .padding(.vertical, 11)
            .frame(minHeight: 54)
            .background(.palco, in: .rect(cornerRadius: 14))
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(on ? .isSelected : [])
        .sensoryFeedback(.selection, trigger: on)
    }

    private func create() {
        let title = name.trimmed
        guard !title.isEmpty else { return }
        Task {
            guard let list = await account.createList(title) else { return }
            name = ""
            await account.toggle(movieId, in: list.id)
        }
    }
}

/// Crear o cambiar el nombre y la descripción de una lista.
struct ListEditor: View {
    var list: FilmList?
    @Environment(AccountStore.self) private var account
    @Environment(\.dismiss) private var dismiss
    @State private var name = ""
    @State private var description = ""
    @State private var saving = false
    @FocusState private var typing: Bool

    var body: some View {
        VStack(alignment: .leading, spacing: 13) {
            Text(list == nil ? "Nueva lista" : "Renombrar").font(.display(24)).foregroundStyle(.pantalla).padding(.bottom, 4)
            field("Nombre", text: $name, prompt: "Domingo en el sofá").focused($typing).accessibilityIdentifier("nombre-lista")
            field("Descripción", text: $description, prompt: "Opcional")
            Button(list == nil ? "Crear" : "Guardar") {
                saving = true
                Task {
                    let about = description.trimmed.nonEmpty
                    var done = false
                    if let list {
                        done = await account.updateList(FilmList(id: list.id, name: name.trimmed, description: about))
                    } else {
                        done = await account.createList(name.trimmed, description: about) != nil
                    }
                    saving = false
                    if done { dismiss() }
                }
            }
            .buttonStyle(PrimaryButtonStyle())
            .disabled(name.trimmed.isEmpty || saving)
            .opacity(name.trimmed.isEmpty ? 0.5 : 1)
        }
        .padding(21)
        .padding(.top, 13)
        .frame(maxHeight: .infinity, alignment: .top)
        .onAppear {
            name = list?.name ?? ""
            description = list?.description ?? ""
            typing = true
        }
        .presentationDetents([.height(300), .large])
        .presentationDragIndicator(.visible)
        .presentationBackground(Color.butaca)
    }

    private func field(_ title: String, text: Binding<String>, prompt: String) -> some View {
        TextField(title, text: text, prompt: Text(prompt).foregroundStyle(.acomodador))
            .font(.sans(17)).foregroundStyle(.pantalla)
            .padding(.horizontal, 15)
            .frame(minHeight: 51)
            .background(.sala, in: .rect(cornerRadius: 14))
    }
}
