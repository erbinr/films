import AuthenticationServices
import FilmsCore
import SwiftUI

struct SignInSheet: View {
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        VStack(spacing: 17) {
            Logo().frame(width: 72)
            Text("Inicia sesión para guardar").font(.display(24)).foregroundStyle(.pantalla).multilineTextAlignment(.center)
            Text("El catálogo se puede mirar sin cuenta. Vistas, Para ver y las listas se guardan solo si entras con Google.")
                .font(.sans(15)).foregroundStyle(.acomodador).multilineTextAlignment(.center).lineSpacing(3)
            SignInButton { dismiss() }
            Button("Seguir sin cuenta") { dismiss() }.buttonStyle(.plain).font(.sans(15)).foregroundStyle(.acomodador).frame(minHeight: 44)
        }
        .padding(21)
        .padding(.top, 13)
        .frame(maxHeight: .infinity, alignment: .top)
        .presentationDetents([.height(400), .large])
        .presentationDragIndicator(.visible)
        .presentationBackground(Color.butaca)
    }
}

/// Google no deja entrar desde un navegador incrustado: se abre la ventana segura del sistema y vuelve a la app.
struct SignInButton: View {
    var done: () -> Void = {}
    @Environment(\.webAuthenticationSession) private var browser
    @Environment(AccountStore.self) private var account

    var body: some View {
        Button {
            Task {
                let entered = await account.signIn { url in
                    try await browser.authenticate(using: url, callback: .customScheme(Auth.callbackScheme), additionalHeaderFields: [:])
                }
                if entered { done() }
            }
        } label: {
            if account.signingIn { ProgressView().tint(.tinta) } else {
                Text("Iniciar sesión con Google").multilineTextAlignment(.center).padding(.horizontal, 13).padding(.vertical, 8)
            }
        }
        .buttonStyle(PrimaryButtonStyle())
        .disabled(account.signingIn)
        .accessibilityIdentifier("entrar")
    }
}
