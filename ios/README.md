# Films para iOS

App nativa en SwiftUI. Lee el mismo catálogo que la web (Supabase, clave publicable con RLS). iOS 18 o posterior.

- `Films/`: la app. Colores y tipografías en `Theme/`, pantallas en `Screens/`.
- `FilmsCore/`: paquete Swift con los modelos, los filtros y la lectura de datos. Sin interfaz, con tests que corren en Linux.
- `FilmsUITests/`: recorre la app con el catálogo real y saca capturas.

## Probar

Con un Mac y Xcode 26, abre `Films.xcodeproj` y pulsa ⌘R. Sin Mac, los tests del paquete:

```bash
docker run --rm -v "$PWD/FilmsCore":/src -w /src swift:6.2 swift test
```

Cada PR que toca `ios/` compila la app y deja las capturas en el artefacto `capturas` de GitHub Actions. El repositorio es privado y los
minutos de macOS son limitados: el trabajo no corre en `main` ni en cambios que solo toquen la web.

## Al cambiar la web

Las reglas de `src/lib` (filtros, títulos, notas, enlaces, sugerencias) están repetidas en `FilmsCore`. Si cambian en un lado, hay que
cambiarlas en el otro.

## Tipografías

Fraunces y Outfit (licencia OFL, en `Films/Fonts`) son cortes fijos de las fuentes variables de Google Fonts: iOS no aplica los ejes
óptico y de suavidad de Fraunces desde SwiftUI.
