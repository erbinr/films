// swift-tools-version: 6.0
import PackageDescription

// Lógica de Films sin interfaz: modelos, filtros, textos y lectura de Supabase.
// No depende de UIKit ni SwiftUI, así que sus tests corren también en Linux.
let package = Package(
    name: "FilmsCore",
    platforms: [.iOS(.v18), .macOS(.v14)],
    products: [.library(name: "FilmsCore", targets: ["FilmsCore"])],
    targets: [
        .target(name: "FilmsCore"),
        .testTarget(name: "FilmsCoreTests", dependencies: ["FilmsCore"]),
    ]
)
