# Films para iOS

App nativa en SwiftUI. Lee el mismo catálogo que la web (Supabase, clave publicable con RLS). iOS 18 o posterior.

- `Films/`: la app. Colores y tipografías en `Theme/`, pantallas en `Screens/`, recuento y su video en `Recap/`, nieve, trineo y fuegos en `Season/`.
- `FilmsCore/`: paquete Swift con los modelos, los filtros y la lectura de datos. Sin interfaz, con tests que corren en Linux.
- `tools/iconos.cjs`: dibuja los íconos alternativos (color de la cámara y temporada) a partir del principal.
- `FilmsUITests/`: recorre la app con el catálogo real y saca capturas.

## Probar

Con un Mac y Xcode 26, abre `Films.xcodeproj` y pulsa ⌘R. En Product → Scheme → Edit Scheme → Arguments se pueden añadir, solo en Debug:

- `-demo`: cuenta de ejemplo en memoria, con hogar, listas y diario. No toca datos de nadie.
- `-temporada NO` quita la nieve, `-temporada trineo` hace pasar el trineo enseguida y `-temporada fuegos` lanza los fuegos artificiales.

Sin Mac, los tests del paquete:

```bash
docker run --rm -v "$PWD/FilmsCore":/src -w /src swift:6.2 swift test
```

Antes de cada PR, el recorrido completo se pasa en el Mac (⌘U en Xcode, o en la terminal):

```bash
xcodebuild test -project Films.xcodeproj -scheme Films -destination 'platform=iOS Simulator,name=iPhone 17 Pro' -resultBundlePath /tmp/recorrido.xcresult
```

Las capturas quedan dentro de ese resultado. En GitHub, los PR solo pasan los tests de `FilmsCore` en Linux: los minutos de macOS son limitados,
así que la compilación de la app solo corre si se lanza a mano (Actions → iOS → Run workflow).

## Instalarla en un iPhone sin pagar

1. Xcode → Settings → Accounts: añade tu Apple ID.
2. Abre `Films.xcodeproj`; en el target Films, Signing & Capabilities, elige tu equipo («Personal Team»).
3. Conecta el iPhone por cable y acepta «Confiar». En el iPhone, activa Ajustes → Privacidad y seguridad → Modo de desarrollador.
4. Elige el iPhone arriba en Xcode y pulsa ⌘R. La primera vez, en el iPhone: Ajustes → General → VPN y gestión de dispositivos → confía en tu Apple ID.

Caduca a los 7 días (se repite el ⌘R) y no recibe avisos. Usa el identificador `com.erbinr.films.dev` para dejar libre el definitivo.

## TestFlight

La app `com.erbinr.films` ya existe en App Store Connect. En cada subida, aumenta `CURRENT_PROJECT_VERSION` y en Xcode usa
Product → Archive → Distribute App → TestFlight. Release ya lleva el permiso de avisos y el manifiesto de privacidad.

## Entrar con Google

Se abre la ventana segura del sistema y Supabase devuelve a `com.erbinr.films://login` (PKCE). Esa dirección tiene que estar en
Supabase → Authentication → URL Configuration → Redirect URLs.

## Avisos

El Worker los manda directamente a Apple (`worker/apns.ts`), con la misma lógica que los de la web. Necesita la migración `0021` y tres secretos
de una clave APNs: `APNS_KEY_ID`, `APNS_TEAM_ID` y `APNS_PRIVATE_KEY`. Sin ellos, la web sigue igual. Solo llegan a la versión de TestFlight o de la App Store.

## Al cambiar la web

Las reglas de `src/lib` (filtros, títulos, notas, enlaces, sugerencias) están repetidas en `FilmsCore`. Si cambian en un lado, hay que
cambiarlas en el otro.

## Tipografías

Fraunces y Outfit (licencia OFL, en `Films/Fonts`) son cortes fijos de las fuentes variables de Google Fonts: iOS no aplica los ejes
óptico y de suavidad de Fraunces desde SwiftUI.
