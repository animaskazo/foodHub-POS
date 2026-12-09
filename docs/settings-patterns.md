# Patrones de Configuración

## Rutas y navegación
- Cada pantalla vive en `/settings/<sección>` y se declara una sola vez en `src/components/settings/settingsNav.js` (grupo, etiqueta, descripción, icono, visibilidad). De ahí salen el menú lateral, los breadcrumbs y las redirecciones de URLs antiguas.
- `/settings` es la vista inicial: todas las secciones por grupo, con descripción y estado. Es el destino del breadcrumb «Configuración».
- Grupos: Negocio · Ventas y pagos · Operación · Clientes.
- Para agregar una sección: ítem en `settingsNav.js` + página en `src/pages/settings/` + entrada en `SETTINGS_PAGES` de `App.jsx`.

## Estructura de página
- `SettingsPage` → breadcrumb + h1 + descripción. Mismo ancho (`max-w-4xl`) en todas las vistas: mapas y planos van apilados debajo de sus listados, no al costado.
- `SettingsCard` → h2: una sección = una card. Sin cards anidadas.
- `SettingsBlock` → h3: bloque dentro de una card, separado por línea.
- Campos: `SettingsField` + `SettingsInput` / `SettingsTextarea` / `SettingsSelect`. Sub-vistas: `SettingsSegmented`. Estados: `SettingsStatus` (success, error, warning, info).

## Guardado
- **Switches**: se guardan al instante y muestran «Cambio guardado» (`saveInstantly` / `useInstantFields`). Si falla, vuelven a su valor.
- **Todo lo demás** (textos, selects, horarios, imágenes, plano): borrador con `useSettingsDraft` y una sola `SettingsSaveBar` por página, al final. La barra es sticky, aparece con cambios y avisa al salir (navegación interna, Atrás y cierre de pestaña). Capa `z-[45]`: encima de todo el contenido y del header (`z-40`), debajo de modales y menú móvil (`z-50`). Contenedores de mapas Leaflet deben llevar `isolate` (o un `z-*` propio) para que sus capas no la tapen.
- **Credenciales y acciones** (validar API key, crear cupón/zona/miembro, correo de prueba): botón propio, acción inmediata.

## Cargadores (siempre centrados)
- `PageLoader` (o `SettingsLoading`): la página entera carga. Centrado en el área de contenido.
- `SectionLoader`: carga una card, tabla, pestaña o modal. Centrado en su contenedor; `label` opcional.
- No renderizar `<Loader2>` suelto como estado de carga.
