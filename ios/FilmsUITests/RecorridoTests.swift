import XCTest

/// Recorre la app con el catálogo real y deja una captura de cada pantalla. Con sesión usa la cuenta de ejemplo (`-demo`), que vive en memoria.
@MainActor
final class RecorridoTests: XCTestCase {
    private var app: XCUIApplication!

    override func setUp() async throws {
        continueAfterFailure = false
    }

    // MARK: Sin cuenta

    func testCatalogoFiltrosYFicha() {
        launch()
        tab("Catálogo")
        let card = element("pelicula")
        XCTAssertTrue(card.waitForExistence(timeout: 30), "El catálogo no cargó")
        capture("02-catalogo")

        app.buttons["filtros"].tap()
        app.buttons["IMDb"].firstMatch.tap()
        capture("03-filtros")
        app.buttons["ver-resultados"].tap()
        XCTAssertTrue(card.waitForExistence(timeout: 5))

        let cover = element("portada")
        cover.tap()
        capture("04-portada-acciones", after: 1)
        app.buttons["Guardar para ver"].firstMatch.tap()
        XCTAssertTrue(app.buttons["entrar"].waitForExistence(timeout: 5), "Sin cuenta, guardar no ofreció entrar")
        capture("05-entrar", after: 1)
        app.buttons["Seguir sin cuenta"].tap()

        cover.tap()
        app.buttons["ver-ficha"].tap()
        XCTAssertTrue(app.staticTexts["Dónde verla"].waitForExistence(timeout: 10), "La ficha no abrió")
        capture("06-ficha")
        app.swipeUp()
        capture("07-ficha-abajo")
    }

    func testBienvenida() {
        launch(welcomed: "NO")
        let skip = app.buttons["continuar-sin-sesion"]
        XCTAssertTrue(skip.waitForExistence(timeout: 10), "La primera vez no salió la bienvenida")
        XCTAssertTrue(app.buttons["entrar"].exists)
        capture("00-bienvenida", after: 1)
        skip.tap()
        XCTAssertTrue(skip.waitForNonExistence(timeout: 5), "La bienvenida no se cerró")
        waitForToday()
        tab("Perfil")
        XCTAssertTrue(app.buttons["entrar"].waitForExistence(timeout: 5), "Perfil no deja entrar después")

        // Sin el argumento que la fuerza, manda lo que quedó guardado al cerrarla.
        launch(welcomed: nil)
        XCTAssertFalse(skip.waitForExistence(timeout: 4), "La bienvenida salió dos veces")
    }

    func testBusquedaYPersona() {
        launch()
        tab("Catálogo")
        let search = app.textFields["buscar"]
        XCTAssertTrue(search.waitForExistence(timeout: 30))
        search.tap()
        search.typeText("zzzz")
        XCTAssertTrue(app.staticTexts["Ninguna película pasa ese filtro en Portugal."].waitForExistence(timeout: 5))
        app.buttons["Borrar la búsqueda"].tap()
        search.typeText("tom")
        let person = element("persona")
        XCTAssertTrue(person.waitForExistence(timeout: 5), "La búsqueda no encontró personas")
        capture("08-busqueda")
        person.tap()
        XCTAssertTrue(app.staticTexts.containing(NSPredicate(format: "label ENDSWITH 'en Films'")).firstMatch.waitForExistence(timeout: 5))
        capture("09-persona")
    }

    func testFichaDesdeElTitulo() {
        launch()
        tab("Catálogo")
        XCTAssertTrue(element("pelicula").waitForExistence(timeout: 30), "El catálogo no cargó")
        element("pelicula").tap()
        XCTAssertTrue(app.staticTexts["Dónde verla"].waitForExistence(timeout: 10), "La ficha no abrió")
        capture("14-ficha")
    }

    func testHoyTrailerYCine() {
        launch()
        waitForToday()
        capture("01-hoy")
        let trailer = app.buttons["Ver tráiler"].firstMatch
        if trailer.exists {
            trailer.tap()
            XCTAssertTrue(app.buttons["Cerrar"].waitForExistence(timeout: 5))
            capture("10-trailer", after: 6)
            app.buttons["Cerrar"].tap()
        }
        app.buttons["Cine"].firstMatch.tap()
        capture("11-cine", after: 8)
        app.swipeUp()
        capture("12-cine-funciones", after: 1)
    }

    // MARK: Con cuenta

    func testListasYNota() {
        launch("-demo")
        tab("Listas")
        XCTAssertTrue(element("pelicula").waitForExistence(timeout: 30), "Para ver no cargó")
        capture("20-para-ver")

        app.buttons["Vistas"].firstMatch.tap()
        XCTAssertTrue(element("vista").waitForExistence(timeout: 5), "El diario está vacío")
        capture("21-vistas")

        app.buttons["Mis listas"].firstMatch.tap()
        let list = element("lista")
        XCTAssertTrue(list.waitForExistence(timeout: 5))
        capture("22-mis-listas")
        list.tap()
        XCTAssertTrue(element("portada").waitForExistence(timeout: 5), "La lista no abrió")
        capture("23-lista")

        tab("Hoy")
        waitForToday()
        element("portada").tap()
        app.buttons["ver-ficha"].tap()
        XCTAssertTrue(app.buttons["marcar-vista"].waitForExistence(timeout: 10), "La ficha no abrió")
        app.buttons["marcar-vista"].tap()
        let slider = app.sliders["nota"]
        XCTAssertTrue(slider.waitForExistence(timeout: 5))
        slider.adjust(toNormalizedSliderPosition: 0.9)
        capture("24-nota", after: 1)
        app.buttons["Guardar nota"].tap()
        XCTAssertTrue(slider.waitForNonExistence(timeout: 5), "La nota no se cerró")
        capture("25-ficha-vista", after: 1)
    }

    func testFichaDesdeVistas() {
        launch("-demo")
        tab("Listas")
        XCTAssertTrue(element("pelicula").waitForExistence(timeout: 30), "Para ver no cargó")
        app.buttons["Vistas"].firstMatch.tap()
        let title = app.buttons.matching(identifier: "vista").firstMatch
        XCTAssertTrue(title.waitForExistence(timeout: 5))
        title.tap()
        XCTAssertTrue(app.staticTexts["Dónde verla"].waitForExistence(timeout: 10), "La ficha no abrió desde el diario")
    }

    func testRecuento() {
        launch("-demo")
        tab("Listas")
        XCTAssertTrue(element("pelicula").waitForExistence(timeout: 30))
        app.buttons["Recuento"].firstMatch.tap()
        let cards = element("tarjetas")
        XCTAssertTrue(cards.waitForExistence(timeout: 10), "El recuento no cargó")
        capture("30-recuento")
        cards.swipeLeft()
        capture("31-recuento-2", after: 2)
        cards.swipeLeft()
        capture("32-recuento-3", after: 2)
        app.buttons["Compartir video"].tap()
        XCTAssertTrue(app.otherElements["ActivityListView"].waitForExistence(timeout: 120), "El video no se creó")
        capture("33-compartir", after: 1)
    }

    func testSorteo() {
        launch("-demo")
        tab("Catálogo")
        XCTAssertTrue(element("pelicula").waitForExistence(timeout: 30))
        app.buttons["sorteo"].tap()
        XCTAssertTrue(app.buttons["sortear"].waitForExistence(timeout: 5))
        // El sorteo recuerda cómo se usó la última vez.
        app.buttons["Con IA"].firstMatch.tap()
        capture("40-sorteo", after: 1)
        app.buttons["sortear"].tap()
        XCTAssertTrue(element("propuesta").waitForExistence(timeout: 10), "La IA de ejemplo no contestó")
        capture("41-sorteo-ia")
        app.buttons["Cambiar opciones"].firstMatch.tap()
        app.buttons["Al azar"].firstMatch.tap()
        app.buttons["sortear"].tap()
        capture("42-sorteando", after: 1)
        XCTAssertTrue(app.buttons["Otra"].waitForExistence(timeout: 15), "El sorteo no terminó")
        capture("43-elegida", after: 1)
        app.buttons["Ver ficha"].tap()
        XCTAssertTrue(app.staticTexts["Dónde verla"].waitForExistence(timeout: 10), "La ficha no abrió desde el sorteo")
    }

    func testPerfilYRepaso() {
        launch("-demo")
        waitForToday()
        tab("Perfil")
        XCTAssertTrue(app.staticTexts["Hogar"].waitForExistence(timeout: 5))
        capture("50-perfil", after: 1)
        element("repasar").tap()
        capture("51-repaso")
        app.navigationBars.buttons.firstMatch.tap()
        app.swipeUp()
        app.swipeUp()
        capture("52-perfil-abajo", after: 1)
    }

    func testTrineo() {
        launch(season: "trineo")
        capture("60-trineo", after: 4)
    }

    func testFuegosYAnimaciones() {
        launch(season: "fuegos")
        capture("61-fuegos", after: 3.5)
        tab("Perfil")
        let toggle = app.switches["fuegos"].firstMatch
        for _ in 0..<6 where !(toggle.exists && toggle.isHittable) { app.swipeUp() }
        XCTAssertTrue(toggle.isHittable, "Perfil no tiene el interruptor de los fuegos")
        XCTAssertEqual(toggle.value as? String, "1", "Los fuegos deberían empezar encendidos")
        // El toque va al extremo derecho, donde está el interruptor.
        toggle.coordinate(withNormalizedOffset: CGVector(dx: 0.9, dy: 0.5)).tap()
        XCTAssertTrue(wait(3) { toggle.value as? String == "0" }, "Los fuegos no se apagaron")
        capture("62-animaciones", after: 1)
        toggle.coordinate(withNormalizedOffset: CGVector(dx: 0.9, dy: 0.5)).tap()
        XCTAssertTrue(wait(3) { toggle.value as? String == "1" }, "Los fuegos no se encendieron")
    }

    func testIcono() {
        launch()
        tab("Perfil")
        let coral = app.buttons["icono-coral"].firstMatch
        for _ in 0..<6 where !(coral.exists && coral.isHittable) { app.swipeUp() }
        XCTAssertTrue(coral.isHittable, "Perfil no tiene los íconos")
        capture("63-iconos", after: 1)
        coral.tap()
        acceptIconNotice()
        XCTAssertTrue(wait(5) { coral.isSelected }, "El ícono coral no quedó elegido")
        XCUIDevice.shared.press(.home)
        RunLoop.current.run(until: Date().addingTimeInterval(2))
        let home = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        home.name = "64-pantalla-de-inicio"
        home.lifetime = .keepAlways
        add(home)
        app.activate()
        // Al volver al frente, un toque inmediato se pierde.
        XCTAssertTrue(app.wait(for: .runningForeground, timeout: 5), "La app no volvió al frente")
        RunLoop.current.run(until: Date().addingTimeInterval(1.5))
        app.buttons["icono-cream"].firstMatch.tap()
        acceptIconNotice()
    }

    // MARK: Ayudas

    /// iOS avisa de cada cambio de ícono; el aviso es del sistema y puede salir dentro o fuera de la app.
    private func acceptIconNotice() {
        let system = XCUIApplication(bundleIdentifier: "com.apple.springboard")
        XCTAssertTrue(wait(6) { self.app.alerts.firstMatch.exists || system.alerts.firstMatch.exists }, "iOS no avisó del cambio de ícono")
        let alert = app.alerts.firstMatch.exists ? app.alerts.firstMatch : system.alerts.firstMatch
        alert.buttons.firstMatch.tap()
    }

    private func launch(_ extra: String..., season: String = "NO", welcomed: String? = "YES") {
        app = XCUIApplication()
        app.launchArguments = ["-AppleLanguages", "(es)", "-AppleLocale", "es_PT", "-temporada", season] + extra
        // Los demás recorridos empiezan como quien ya pasó la bienvenida.
        if let welcomed { app.launchArguments += ["-welcomed", welcomed] }
        app.launch()
        // La pantalla de arranque tapa las pestañas mientras dura, y después la bienvenida si toca enseñarla.
        let covered = welcomed == "NO"
        XCTAssertTrue(wait(10) { !self.app.otherElements["Abriendo Films"].exists && (covered || self.app.tabBars.firstMatch.isHittable) }, "El arranque no terminó")
    }

    private func tab(_ name: String) { app.tabBars.buttons[name].firstMatch.tap() }

    private func element(_ id: String) -> XCUIElement { app.descendants(matching: .any)[id].firstMatch }

    private func waitForToday() {
        // Casa o Cine se recuerda de un recorrido a otro.
        if app.buttons["Casa"].waitForExistence(timeout: 30) { app.buttons["Casa"].firstMatch.tap() }
        XCTAssertTrue(wait(30) { self.element("portada").exists || self.app.buttons["Ir al catálogo"].exists }, "Hoy no cargó")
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
