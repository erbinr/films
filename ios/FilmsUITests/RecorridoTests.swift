import XCTest

/// Recorre la app con el catálogo real y deja una captura de cada pantalla.
@MainActor
final class RecorridoTests: XCTestCase {
    private var app: XCUIApplication!

    override func setUp() async throws {
        continueAfterFailure = false
        app = XCUIApplication()
        app.launchArguments = ["-AppleLanguages", "(es)", "-AppleLocale", "es_PT"]
        app.launch()
        // La pantalla de arranque tapa las pestañas mientras dura.
        XCTAssertTrue(wait(10) { !self.app.otherElements["Abriendo Films"].exists && self.app.tabBars.firstMatch.isHittable }, "El arranque no terminó")
    }

    func testCatalogoFiltrosYFicha() {
        app.tabBars.buttons["Catálogo"].firstMatch.tap()
        let card = app.descendants(matching: .any)["pelicula"].firstMatch
        XCTAssertTrue(card.waitForExistence(timeout: 30), "El catálogo no cargó")
        capture("02-catalogo")

        app.buttons["filtros"].tap()
        app.buttons["IMDb"].firstMatch.tap()
        capture("03-filtros")
        app.buttons["ver-resultados"].tap()
        XCTAssertTrue(card.waitForExistence(timeout: 5))

        card.tap()
        XCTAssertTrue(app.staticTexts["Dónde verla"].waitForExistence(timeout: 10), "La ficha no abrió")
        capture("04-ficha")
        app.swipeUp()
        capture("05-ficha-abajo")
    }

    func testBusquedaYPersona() {
        app.tabBars.buttons["Catálogo"].firstMatch.tap()
        let search = app.textFields["buscar"]
        XCTAssertTrue(search.waitForExistence(timeout: 30))
        search.tap()
        search.typeText("zzzz")
        XCTAssertTrue(app.staticTexts["Ninguna película pasa ese filtro en Portugal."].waitForExistence(timeout: 5))
        app.buttons["Borrar la búsqueda"].tap()
        search.typeText("tom")
        let person = app.descendants(matching: .any)["persona"].firstMatch
        XCTAssertTrue(person.waitForExistence(timeout: 5), "La búsqueda no encontró personas")
        capture("06-busqueda")
        person.tap()
        XCTAssertTrue(app.staticTexts.containing(NSPredicate(format: "label ENDSWITH 'en Films'")).firstMatch.waitForExistence(timeout: 5))
        capture("07-persona")
    }

    func testHoyTrailerYPerfil() {
        let today = app.descendants(matching: .any)["portada-hoy"].firstMatch
        let empty = app.buttons["Ir al catálogo"]
        XCTAssertTrue(wait(30) { today.exists || empty.exists }, "Hoy no cargó")
        capture("01-hoy")
        let trailer = app.buttons["Ver tráiler"].firstMatch
        if trailer.exists {
            trailer.tap()
            XCTAssertTrue(app.buttons["Cerrar"].waitForExistence(timeout: 5))
            capture("08-trailer", after: 6)
            app.buttons["Cerrar"].tap()
        }
        app.tabBars.buttons["Perfil"].firstMatch.tap()
        XCTAssertTrue(app.staticTexts["Gustos"].waitForExistence(timeout: 5))
        capture("09-perfil")
    }

    private func wait(_ seconds: TimeInterval, for condition: () -> Bool) -> Bool {
        let limit = Date().addingTimeInterval(seconds)
        while Date() < limit {
            if condition() { return true }
            RunLoop.current.run(until: Date().addingTimeInterval(0.5))
        }
        return condition()
    }

    /// Espera un poco a que lleguen los pósters antes de la captura.
    private func capture(_ name: String, after seconds: TimeInterval = 3) {
        RunLoop.current.run(until: Date().addingTimeInterval(seconds))
        let shot = XCTAttachment(screenshot: app.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }
}
