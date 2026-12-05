# Tasks 023 — Lector de stickers por cámara

Ocho tareas, cada una de un día como máximo, con las pruebas primero. **Estado: aprobada por el humano (G1–G3) el 2026-12-04.** Verificación común de web: `cd web && npm test -- <archivos>`, `npm run lint` y `npm run typecheck`; `npm run build` en T6 y T8.

Agrupamiento (`AGENTS.md`): **ninguna tarea se agrupa**, salvo T7, que puede ir por `/feature` (3 archivos de documentación). T2–T5 tocan `lector.ts` en cadena y van en orden, una a la vez; T6 la hace el `designer`. No hay revisión de `security-reviewer` ni `domain-guardian` (sin SQL, auth, roles ni dominio); revisa el `reviewer`.

Capturas de T6 y T8: navegador real a 375 y 1440 px, consola limpia, en `specs/023-lector-camara/capturas/` con prefijo de la tarea.

| Tarea | Resultado | Verificación | Depende de |
|---|---|---|---|
| T1 | Banco sintético y línea base | `npm test -- lectorBanco` | aprobación |
| T2 | Captura mejorada (`camara.ts`) | `npm test -- camara lector` | T1 |
| T3 | Preprocesado puro (`lectorImagen.ts`) y su efecto medido | `npm test -- lectorImagen lectorBanco` | T1 |
| T4 | Motor, bucle y confirmación (`lectorMotor.ts`, `lector.ts`) | `npm test -- lectorMotor lector lectorBanco` | T2, T3 |
| T5 | Luz y ayuda (`lectorAyuda.ts`, linterna, toque) | `npm test -- lectorAyuda lector` | T4 |
| T6 | Visor y mensajes (`designer`) | `npm test -- Escaner`, `lint`, `typecheck`, `build`, capturas | T5 |
| T7 | Documentación (docs/02, docs/05 P9, docs/08 §7.1) | revisión | T6 |
| T8 | Navegador real, cierre y guía de prueba humana | skill `browser-qa`, `npm run build` | T6, T7 |

## T1 — Banco sintético y línea base (req. A1, A3)

- **Resultado:** `web/src/lib/banco/generador.ts` (escena y degradaciones deterministas), `banco/codigos.ts` (encoder propio solo para pruebas, ~150 líneas: Code 128 subconjunto B con checksum módulo 103, Code 39 con sus 43 caracteres y EAN-13 con tablas L/G/R y dígito verificador; `@zxing/library` 0.23.0 no trae escritores), `codigos.test.ts` (decodifica cada código limpio con `Code128Reader`, `Code39Reader` o `EAN13Reader` de ZXing y debe devolver el texto original), `banco/umbrales.ts` y `lectorBanco.test.ts`. La prueba corre el lector **actual** (ZXing con `TRY_HARDER`, normal, sobre luminancia con `RGBLuminanceSource`) y imprime la tasa por condición y por formato. Los umbrales se fijan en esa línea base (no regresión) y las lecturas sobre cuadros sin código deben ser 0.
- **Primero ejecutable:** `npm test -- lectorBanco` produce la tabla.
- **Archivos probables:** `web/src/lib/banco/generador.ts`, `web/src/lib/banco/codigos.ts`, `web/src/lib/banco/codigos.test.ts`, `web/src/lib/banco/umbrales.ts`, `web/src/lib/lectorBanco.test.ts`.
- **Notas:** el lector real decodifica con `HTMLCanvasElementLuminanceSource`, que admite rotación (con `TRY_HARDER` ZXing prueba también el cuadro girado 90°), mientras que el banco usa `RGBLuminanceSource`, que no; por eso T1 no incluye casos con el sticker en vertical (o, si se incluyen, se anota la diferencia). Las inclinaciones de ±5° a ±25° no dependen de ese giro. Dependencias nuevas: ninguna. Anotar en esta sección la tabla de la línea base y el tiempo de la corrida. Si pasa de ~30 s, mover el banco a `npm run banco` (script en `package.json`, sin dependencias nuevas) y anotarlo.
- **Hecho (2026-12-04, implementer; sin commit, pendiente de revisión).**
  - **Corrida:** ~71–72 s de decodificación (~75 s con arranque) para 480 cuadros con código + 36 sin código: pasa de ~30 s, así que el banco completo se corre con **`npm run banco`** (`vitest run --mode banco --reporter=default src/lib/lectorBanco`; el describe largo usa `describe.skipIf(import.meta.env.MODE !== 'banco')`). `--reporter=default` porque vitest, bajo un agente, usa un reporter que oculta los `console.log` de pruebas que pasan. En `npm test` quedan las pruebas rápidas de `lectorBanco.test.ts` (generador determinista, cada condición con línea base y umbral, el lector actual lee los 4 códigos en condición normal y no lee nada en un cuadro de ruido, texto y vacío) y `codigos.test.ts` (27 pruebas). `npm run banco` **no corre en CI**; se repite en T3, T4 y T8.
  - **Banco:** 20 condiciones × 4 códigos (`AC-0900` y `BDC-0001234` en Code 128, `AC-0901` en Code 39, `7701234567897` en EAN-13) × 2 tamaños (640×360, 960×540) × 3 variantes = 480 cuadros; sin código: ruido, texto y vacío × 2 tamaños × 6 = 36. Módulo base 3 px a 640 y 4 px a 960. Ruido de sensor σ = 2 en todos. Sin stickers en vertical (diferencia `RGBLuminanceSource` / `HTMLCanvasElementLuminanceSource` de las notas). Poca luz usa gamma 1,3. «combinada» = borrosidad 1 + poca luz 0,3 + inclinación 10° + ruido 10. Moderadas de A2 (marcadas en `CONDICIONES`): `borrosa_1`, `oscura_0.50`, `sobreexpuesta_2`, `inclinada_5`, `inclinada_10`.
  - **Línea base** (lector actual: ZXing `MultiFormatReader` con los formatos y `TRY_HARDER` de `lector.ts`, `HybridBinarizer`, sin invertir; 24 cuadros por condición). `umbrales.ts` guarda `LINEA_BASE` (n/24) y `UMBRALES` = base − 0,05 (un cuadro de holgura).

    | Condición | Total | Code 128 | Code 39 | EAN-13 | Erróneas |
    |---|---|---|---|---|---|
    | normal | 100 % (24/24) | 100 % | 100 % | 100 % | 0 |
    | borrosa_1 | 92 % (22/24) | 83 % | 100 % | 100 % | 0 |
    | borrosa_2 | 58 % (14/24) | 58 % | 67 % | 50 % | 0 |
    | borrosa_3 | 0 % (0/24) | 0 % | 0 % | 0 % | 0 |
    | oscura_0.50 | 100 % (24/24) | 100 % | 100 % | 100 % | 0 |
    | oscura_0.30 | 96 % (23/24) | 92 % | 100 % | 100 % | 0 |
    | oscura_0.15 | 50 % (12/24) | 42 % | 100 % | 17 % | 0 |
    | sobreexpuesta_2 | 83 % (20/24) | 67 % | 100 % | 100 % | 0 |
    | sobreexpuesta_3 | 96 % (23/24) | 92 % | 100 % | 100 % | 0 |
    | inclinada_5 | 100 % (24/24) | 100 % | 100 % | 100 % | 0 |
    | inclinada_10 | 63 % (15/24) | 50 % | 50 % | 100 % | 1 |
    | inclinada_25 | 0 % (0/24) | 0 % | 0 % | 0 % | 0 |
    | reflejo_leve | 100 % (24/24) | 100 % | 100 % | 100 % | 0 |
    | reflejo_fuerte | 0 % (0/24) | 0 % | 0 % | 0 % | 0 |
    | ruido_15 | 17 % (4/24) | 8 % | 33 % | 17 % | 0 |
    | ruido_30 | 0 % (0/24) | 0 % | 0 % | 0 % | 0 |
    | modulo_2 | 100 % (24/24) | 100 % | 100 % | 100 % | 0 |
    | modulo_1.2 | 25 % (6/24) | 0 % | 100 % | 0 % | 0 |
    | invertida | 0 % (0/24) | 0 % | 0 % | 0 % | 0 |
    | combinada | 0 % (0/24) | 0 % | 0 % | 0 % | 0 |
    | **Total** | **54 % (259/480)** | 50 % | 63 % | 54 % | 1 |
    | Sin código (ruido, texto, vacío; 12 c/u) | 0 lecturas | | | | |

  - **Hallazgos:** (1) A3 ya se cumple en la línea base (0 lecturas en 36 cuadros sin código). (2) **Lectura errónea en un cuadro con código:** `inclinada_10`, semilla 23249, 960×540, Code 128 «BDC-0001234» leído como **EAN-8 «51729011»**: un falso positivo real del lector actual sobre barras inclinadas (EAN-8 está en los formatos de `lector.ts`); relevante para la confirmación de T4 (req. 8) y para decidir si EAN-8/UPC-A/ITF siguen en la lista. (3) Casi 0 %: `borrosa_3`, `inclinada_25`, `reflejo_fuerte`, `ruido_30`, `invertida` (el lector actual no prueba invertido) y `combinada`; muy bajas `ruido_15` (17 %) y `modulo_1.2` (25 %, solo Code 39 lee). (4) Casi 100 %: `normal`, `oscura_0.50`, `oscura_0.30`, `sobreexpuesta_3`, `inclinada_5`, `reflejo_leve`, `modulo_2`; `borrosa_1` 92 %. Las moderadas de A2 ya están en 63–100 %; la más baja es `inclinada_10` (63 %). (5) Code 39 (ancho 3:1) aguanta mejor que Code 128 en casi todo; Code 128 es el más frágil en sobreexposición e inclinación. (6) ZXing 0.23.0 escribe `console.warn('MultiFormatReader: non-ReaderException…')` en cada cuadro sin lectura (un `NotFoundException` de los lectores 1D no pasa el `instanceof ReaderException`); el banco lo calla durante la corrida. Puede ensuciar la consola del lector real: revisarlo en T4/T8 (consola limpia).

## T2 — Captura mejorada (req. 1–3, A4)

- **Resultado:** `lib/camara.ts` con `abrirCamara` (ideal 1920×1080, 30 fps, trasera), `aplicarMejoras` (enfoque, exposición y balance continuos; `ZOOM_INICIAL` solo si `zoom` está en las capacidades), todo silencioso si falla o falta. `crearLectorZxing` usa `abrirCamara` y conserva la clasificación de fallos y el apagado seguro de hoy.
- **Archivos probables:** `web/src/lib/camara.ts`, `camara.test.ts`, `lector.ts`, `lector.test.ts`.
- **Verificación:** `cd web && npm test -- camara lector`; las pruebas de `Escaner` y del flujo no cambian.
- **Hecho (2026-12-04, sin commit; pendiente de revisión):** `camara.ts` (nuevo), `camara.test.ts` (14 pruebas), `lector.ts`, `lector.test.ts` (+2). `npm test`: 109 archivos, 1833 pasan, 22 omitidas (el banco completo, que va por `npm run banco`); lint y typecheck limpios.
  - **Decisiones:** (a) `ZOOM_INICIAL = 1.5`: aumento moderado para leer sin acercar el teléfono por debajo de su distancia mínima de enfoque, conservando campo para encuadrar; valor inicial, se calibra en la prueba humana (A9). (b) El zoom solo se aplica si la capacidad trae `min` y `max` numéricos (con `max ≥ min`); se acota a `[min, max]`. (c) Cada opción va en su propio `applyConstraints({ advanced: [opción] })`, en serie, con `try/catch` (también si lanza de forma síncrona o si `getCapabilities` lanza). (d) `crearLectorZxing` no espera a `aplicarMejoras` (que nunca rechaza): la lectura arranca sin depender de que la cámara responda; si la pista se apaga antes, los rechazos se ignoran. (e) `camara.ts` se carga por import dinámico en paralelo con ZXing (plan §1: nada del lector en el bundle principal); comprobado en `vite build`: fragmento propio `camara-*.js` de 0,94 kB. `abrirCamara` recibe los dispositivos inyectables (por defecto `navigator.mediaDevices`) y deja pasar el error de `getUserMedia` tal cual para que `clasificarFallo` siga igual. (f) Tipos propios mínimos para las capacidades avanzadas (`unknown` y comprobación en tiempo de ejecución), sin `any`.

## T3 — Preprocesado puro y su efecto medido (req. 7, A2)

- **Resultado:** `lib/lectorImagen.ts` (grises, recorte de región, `girar90`, estirar contraste, `medirLuz`) con pruebas exactas sobre arreglos pequeños; el banco compara con y sin preprocesado (normal/invertido, `HybridBinarizer` y `GlobalHistogramBinarizer`) y se registra cuánto aporta cada paso. Se suben los umbrales de T1 hasta lo medido.
- **Archivos probables:** `web/src/lib/lectorImagen.ts`, `lectorImagen.test.ts`, `banco/umbrales.ts`, `lectorBanco.test.ts`.
- **Verificación:** `npm test -- lectorImagen lectorBanco`.

## T4 — Motor, bucle y confirmación (req. 4–10, A2, A3, A5)

- **Resultado:** `lib/lectorMotor.ts` (`BarcodeDetector` con caída a ZXing tras 3 fallos; estrategia por intento; Code 39 e ITF con 2 lecturas idénticas) y bucle en `lector.ts` (`requestVideoFrameCallback` o 120 ms, un intento a la vez, franja central y cada cuarto intento cuadro completo girado, pausa con `document.hidden`, apagado). Se decide aquí la **decisión diferida de `zxing-wasm`**: anotar en esta tarea si A2 se alcanzó y, si no, abrir `/sdd-change`.
- **Archivos probables:** `web/src/lib/lectorMotor.ts`, `lectorMotor.test.ts`, `lector.ts`, `lector.test.ts`, `banco/umbrales.ts`.
- **Verificación:** `npm test -- lectorMotor lector lectorBanco`. A1 (ninguna condición baja), A2 y A3 deben pasar en el banco.

## T5 — Luz y ayuda (req. 11–14, A6)

- **Resultado:** `lib/lectorAyuda.ts` (estado puro, reloj inyectable), `Lector` gana `ayuda` (callback con `poca_luz`, `reflejo` o pista), `enfocar(x, y)` y la linterna por pista (`camara.ts`; fuera de ZXing `switchTorch`); bajada de exposición ante reflejo.
- **Archivos probables:** `web/src/lib/lectorAyuda.ts`, `lectorAyuda.test.ts`, `camara.ts`, `lector.ts`, `lector.test.ts`, `web/src/test/lector.ts` (el falso gana `ayuda` opcional).
- **Verificación:** `npm test -- lectorAyuda lector`.

## T6 — Visor y mensajes (req. 11–15, A7; `designer`, luego `reviewer`)

- **Resultado:** `Escaner.tsx` con el marco derivado de `regionDeLectura` (lo que se ve es lo que se lee), avisos «Poca luz», «Reflejo» y pistas, botón de linterna destacado con poca luz (nunca automático), toque para enfocar, `role="status"`, 375 y 1440 px sin desborde ni tapar «Escribir código». El designer parte de docs/08 §7.1, puede rediseñarlo dentro de `web/` y **anota aquí lo que cambia respecto de docs/08 §7.1**.
- **Archivos probables:** `web/src/components/app/Escaner.tsx`, `Escaner.test.tsx`, `web/src/lib/regionLectura.ts` y su prueba (si no quedó ya en T4–T5).
- **Verificación:** `cd web && npm test -- Escaner`, `npm run lint`, `npm run typecheck`, `npm run build`; capturas a 375 y 1440 px.

## T7 — Documentación (puede ir por `/feature`)

- **Resultado:** `docs/02-arquitectura.md` (fila de riesgo 1D: motor nativo + ZXing, ayudas de luz, banco de pruebas); `docs/05-preguntas-abiertas.md` (nota de P9 con una **recomendación no vinculante**: Code 128, ancho mínimo por módulo, zona de silencio, acabado mate sin brillo; P9 sigue abierta, y nota de P4 sobre la guía de esta spec); `docs/08-diseno-visual.md` §7.1 con lo que el designer anotó en T6 (marco = región de lectura, avisos, linterna destacada).
- **Archivos probables:** `docs/02-arquitectura.md`, `docs/05-preguntas-abiertas.md`, `docs/08-diseno-visual.md`.
- **Verificación:** el `reviewer` comprueba que §7.1 coincide con `Escaner.tsx`.

## T8 — Navegador real, cierre y guía de prueba humana (A7–A9)

- **Resultado:** Chromium con cámara simulada con un sticker Code 128 en condiciones normales, oscuras y con reflejo; `npm run build` sin crecimiento del bundle principal (el lector sigue en su fragmento); consola limpia; suite web completa. Resultado en esta sección.
- **Archivos probables:** `specs/023-lector-camara/capturas/`, `tasks.md`.
- **Verificación:** skill `browser-qa`; `cd web && npm test`, `npm run lint`, `npm run typecheck`, `npm run build`.

## Pendiente del humano — Guía de prueba con teléfonos reales (A9)

Hasta aquí es verificable por agentes; esto es el único cierre «de campo».

1. `VITE_HTTPS=1 npm run dev` (PowerShell: `$env:VITE_HTTPS=1; npm run dev`), en la misma wifi, `https://<ip-del-computador>:5173`, iniciar sesión como contador y permitir la cámara (guía de la 004 A6, `web/README.md`).
2. Teléfonos: al menos un Android con Chrome y un iPhone con Safari. Anotar modelo y navegador.
3. En **Contar → Escanear**, con **10 stickers reales distintos** (incluir uno gastado y uno curvo, o brillante), a 10–30 cm: con **luz normal**, **luz baja** (cuarto casi a oscuras, sin linterna y con linterna) y **luz alta** (sol directo o foco cercano). Por condición anotar cuántos lee al primer intento, cuántos tardan más de 3 s y cuáles no lee (foto del sticker).
4. Anotar si aparecieron «Poca luz», «Reflejo» o las pistas y si ayudaron; si el teléfono se calienta o el video se traba; si el marco coincide con lo que lee.
5. Comparar con la línea de la 004 A6 (o con una corrida con la versión anterior si hay tiempo): misma tabla.
6. Si el iPhone lee menos de 8 de 10 con luz normal, o el video se traba, pasar a `/sdd-change` (decisión diferida de `zxing-wasm` o Worker del plan).
7. Pasar los resultados a esta sección (tabla: teléfono, navegador, condición, leídos, fallidos, observaciones) o contárselos a la siguiente sesión. Si algún sticker no lee por su formato, anotar el tipo (Code 128, Code 39, EAN…): alimenta P9.
