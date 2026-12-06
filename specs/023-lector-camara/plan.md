# Plan 023 — Lector de stickers por cámara

## 1. Arquitectura

Solo `web/`. `Escaner.tsx` conserva su API (`onLectura`, `crearLector`, `className`) y el tipo `CrearLector` crece de forma compatible: un cuarto parámetro opcional `opciones` (callback de ayuda). Los tres puntos de uso (`FormularioAlta.tsx`, `contar/Escanear.tsx`, `contar/Escritorio.tsx`) y `web/src/test/lector.ts` (`lectorFalso`) no cambian.

Módulos nuevos en `web/src/lib/`, todos cargados por el import dinámico que ya existe (nada entra al bundle principal):

| Módulo | Qué hace | Pura |
|---|---|---|
| `camara.ts` | `abrirCamara()`: restricciones ideales, capacidades, `aplicarMejoras(pista)`, `linterna(pista)`, `enfocar(pista, x, y)`; todo con `try/catch` silencioso | no (API del navegador, inyectable) |
| `lectorImagen.ts` | `aGrises`, `recortarRegion`, `girar90`, `estirarContraste`, `medirLuz` (luminancia media y fracción saturada) sobre `Uint8ClampedArray`; sin DOM ni canvas | sí |
| `lectorMotor.ts` | `crearMotor()`: `BarcodeDetector` si existe y soporta Code 128, si no ZXing (`MultiFormatReader` + `RGBLuminanceSource` + `HybridBinarizer` + inversión); estrategia por intento (contraste estirado; normal e invertido); doble lectura: con ZXing toda lectura, con `BarcodeDetector` solo Code 39/ITF | sí (motor inyectable) |
| `lectorAyuda.ts` | Máquina de estados pura: entrada = `{luz, saturación, hayLectura, ahora}`, salida = `null \| 'poca_luz' \| 'reflejo' \| 'pista_n'` | sí |
| `lector.ts` | `crearLectorZxing` pasa a orquestar lo anterior (el nombre se mantiene para no tocar importadores): bucle, pausa con pestaña oculta, apagado | no |

Flujo por cuadro: `requestVideoFrameCallback` (o temporizador de 120 ms) → si hay un intento en curso se descarta el cuadro → dibuja la región en un canvas fuera de pantalla (`OffscreenCanvas` si existe, si no `HTMLCanvasElement`) → `ImageData` → `medirLuz` (alimenta `lectorAyuda`) → motor → `alLeer`. El `ImageData` nunca sale del módulo.

**Secuencia de ZXing y binarizadores.** Por cuadro: contraste estirado y dos intentos, normal e invertido. No se alternan binarizadores: se midió (sección T3 de `tasks.md`) que en 1D no aportan, porque en ZXing 0.23.0 `HybridBinarizer` extiende `GlobalHistogramBinarizer` y solo cambia `getBlackMatrix` (2D), mientras los lectores 1D usan `getBlackRow`, igual en ambos; el banco da exactamente los mismos resultados. Quitarlos reduce el banco a la mitad.

**Doble lectura.** T3 midió lecturas erróneas con la secuencia nueva (Code 128 como texto basura con checksum válido y EAN-13 como EAN-8 «96365878»), además del EAN-8 «51729011» de T1. Por eso, con ZXing, toda lectura exige dos idénticas consecutivas (EAN-8, tres) en cuadros distintos dentro de 1,5 s; con `BarcodeDetector` nativo se entrega a la primera salvo Code 39 e ITF (sin verificador).

**Región de lectura.** Franja central de ancho completo y ~40 % del alto del cuadro. Cada cuarto intento: cuadro completo y girado 90° (vertical). La rotación es propia (`girar90`): no se depende de `isRotateSupported` de `RGBLuminanceSource`. `Escaner.tsx` dibuja el marco con la misma función pura `regionDeLectura(videoAncho, videoAlto, cajaAncho, cajaAlto)` (compensa `object-cover`) para que lo que se ve sea lo que se lee.

**Sin Workers.** La decodificación queda en el hilo principal mientras el banco y la prueba humana no muestren lo contrario (criterio abajo).

**Luz.** Umbrales iniciales (constantes exportadas, ajustables con el banco): poca luz si la luminancia media de la región < 55/255 durante 1 s; reflejo si > 6 % de los píxeles ≥ 250 durante 1 s. Reflejo: aviso siempre; `exposureCompensation` hacia abajo si la cámara lo expone, un paso por cada segundo de reflejo, con tope, **salvo que haya una lectura exitosa en los últimos ~2 s** (constante exportada, p. ej. `VENTANA_LECTURA_RECIENTE_MS` = 2000, ajustable en A9; el nombre lo fija el implementer). La bajada es reversible (cambio del 2026-12-05, T9): `reductorExposicion(pista)` devuelve el reductor y `restaurar()`, que devuelve la compensación al valor original; el bucle la llama cuando el aviso de reflejo se va (histéresis existente) y al detener el lector; llamarla sin bajada previa o dos veces no hace nada y nunca rechaza. Tocar el visor: `focusMode: 'single-shot'` con `pointsOfInterest` si lo soporta y luego vuelve a continuo; best effort.

Nota T9 (2026-12-05): la decisión 3 de T5 («la exposición bajada no se vuelve a subir») queda revocada por lo descrito arriba. T9 también: `Promise.allSettled` en `lector.ts` (apagar el flujo si falla un import y relanzar el error ya clasificado), vibración condicionada a `navigator.userActivation?.hasBeenActive` en `Escaner.tsx` (si la API no existe, se mantiene el comportamiento actual) y estabilización de `lector.test.ts`. Alternativa descartada: subir `UMBRAL_REFLEJO` o `UMBRAL_SATURADO` a ciegas; se calibran con teléfonos reales en A9, y la guarda por lectura reciente más la reversibilidad corrigen el daño sin tocarlos.

Decisiones técnicas del implementer (T5, 2026-12-05; umbrales ajustables en A9): (1) prioridad reflejo > poca luz > pista (la linterna empeoraría un reflejo); (2) histéresis: «Poca luz» se quita con luminancia media ≥ 65 y «Reflejo» con ≤ 4 % de saturados, en ambos casos durante 1 s seguido; (3) la espera de la pista empieza con el primer cuadro analizado y se reinicia al leer y al volver a la pestaña.

## 2. Tablas, endpoints, permisos, migraciones

- Tablas: ninguna. Endpoints: ninguno. `backend/openapi.yaml`: sin cambios. Migraciones: ninguna.
- Permisos y roles: sin cambios (la lectura llega a pantallas que ya declaran su rol; el servidor sigue siendo la autoridad). No hay aislamiento por tenant que probar: el lector no toca datos de negocio.
- Privacidad: ningún cuadro sale del módulo (req. 16); el log no incluye texto leído ni imagen.

## 3. Dependencias

- **Nuevas: ninguna.** `@zxing/browser` 0.2.1 y `@zxing/library` 0.23.0 ya están y se mantienen. `@zxing/library` 0.23.0 solo trae lectores (no existen `Code128Writer`, `Code39Writer` ni `EAN13Writer`; `MultiFormatWriter` lanza «No encoder available»). El banco usa un **encoder propio solo para pruebas** en `web/src/lib/banco/codigos.ts` (~150 líneas): Code 128 subconjunto B con checksum módulo 103, Code 39 con sus 43 caracteres y EAN-13 con tablas L/G/R y dígito verificador. Sin dependencias, fuera del bundle (solo lo importan las pruebas).
- **Decisión diferida: `zxing-wasm`.** Es la alternativa si el respaldo JS no alcanza. Se **activa solo si** al terminar T4 se cumple alguna de estas condiciones: (a) A2 no se alcanza en el banco con ZXing JS; o (b) en la prueba humana (A9) el iPhone lee menos de 8 de 10 stickers al primer intento con luz normal. Activarla requiere un `/sdd-change` aprobado que fije la versión exacta (se comprueba con `npm view zxing-wasm version` en ese momento; este plan no inventa una versión), mida el peso del `.wasm` (se serviría como fragmento dinámico, nunca en el bundle principal), revise CSP/despliegue de Coolify y repita el banco con el nuevo motor. Hasta entonces no se instala nada.
- **Worker:** se evalúa en otra spec solo si en la prueba humana el hilo principal se traba (el cuadro de video se congela o los botones tardan > 200 ms en responder) con el motor final.

## 4. Pruebas

- **Banco** (`web/src/lib/banco/`): generador determinista (PRNG con semilla). Códigos de prueba: `AC-0900`, `BDC-0001234` (Code 128), uno en Code 39 y uno EAN-13. Escena = fondo gris con textura + sticker blanco con el código; degradaciones propias sobre arreglos de luminancia: borrosidad (box blur 1–3 px), poca luz (ganancia 0,15–0,5 con gamma), sobreexposición (ganancia 2–3 con recorte), inclinación (±5°, ±10°, ±25°), reflejo (mancha gaussiana que satura parte de las barras), ruido, módulo pequeño (1,2–3 px) y algunos invertidos (blanco sobre negro). Más cuadros sin código (ruido, texto, vacíos). Tamaños 640×360 y 960×540 para que la corrida quede bajo ~30 s; si no, el banco sale de `npm test` y pasa a `npm run banco` (script, no dependencia) y se corre en T8.
- **Encoder del banco** (`banco/codigos.ts`): se valida solo. `codigos.test.ts` decodifica cada código limpio con `Code128Reader`, `Code39Reader` o `EAN13Reader` de ZXing (validan patrones y checksum) y debe devolver el texto original.
- **Secuencia y duración del banco:** el banco mide la secuencia de req. 7 (contraste estirado; normal e invertido; sin binarizadores, que no aportan en 1D según T3) con la doble lectura del req. 8 aplicada y cuenta las lecturas erróneas (meta: 0 salvo la conocida). Con 2 intentos por cuadro debe bajar a unos 5 min; `npm run banco` no corre en CI.
- La prueba imprime la tabla de tasas por condición y falla si una condición baja de su umbral (`UMBRALES`, en `banco/umbrales.ts`). T1 fija los umbrales en la línea base; T3 y T4 los suben.
- Unitarias: `camara.test.ts` (pistas simuladas), `lectorImagen.test.ts`, `lectorMotor.test.ts` (BarcodeDetector simulado y su caída), `lectorAyuda.test.ts` (reloj falso), `lector.test.ts` ampliado (bucle sin acumulación, pausa con pestaña oculta, apagado). `Escaner.test.tsx` ampliado (avisos, linterna, pista, toque).
- Navegador real (T8, skill `browser-qa`): Chromium con cámara simulada (`--use-fake-device-for-media-stream --use-file-for-fake-video-capture`) con un video del sticker, como en la 004 T11; capturas a 375 y 1440 px.
- No aplica `security-reviewer` ni `domain-guardian` (sin SQL, auth, roles, archivos ni dominio); revisa el `reviewer`. La privacidad de la cámara (req. 16) la comprueba el `reviewer` con la prueba de «no sale ningún cuadro» (ninguna llamada de red ni de `console` con imagen).

## 5. Riesgos técnicos

- `OffscreenCanvas` o `requestVideoFrameCallback` ausentes: caen a `HTMLCanvasElement` y temporizador; probado con simulaciones.
- `BarcodeDetector.detect` acepta `ImageBitmap`, `HTMLVideoElement` o `ImageData`; se le pasa el cuadro ya recortado. Una excepción cuenta como fallo hacia el contador de 3.
- Las cifras del banco dependen de las imágenes sintéticas; los umbrales se leen como regresión, no como promesa de campo.
- El preprocesado gasta CPU: se mide el tiempo por intento (informativo, sin umbral en CI para no generar pruebas inestables).

## 6. Alternativa descartada

**Reescribir el lector sobre `zxing-wasm` desde el principio.** Descartada: añade una dependencia y un `.wasm` sin haber medido si el respaldo JS mejorado basta; la constitución pide simplicidad y que toda pieza nueva se justifique con una necesidad concreta. Queda como decisión diferida con criterio explícito. También descartada: un Worker de decodificación (capa extra sin evidencia de bloqueo del hilo) y apoyarse solo en `BarcodeDetector` (no existe en iPhone).
