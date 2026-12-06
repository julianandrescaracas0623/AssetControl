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

- **Resultado:** `lib/lectorImagen.ts` (grises, recorte de región, `girar90`, estirar contraste, `medirLuz`) con pruebas exactas sobre arreglos pequeños; el banco compara con y sin preprocesado (normal/invertido; los binarizadores se midieron y quedan fuera de la secuencia, hallazgo 1) y se registra cuánto aporta cada paso. Se suben los umbrales de T1 hasta lo medido.
- **Archivos probables:** `web/src/lib/lectorImagen.ts`, `lectorImagen.test.ts`, `banco/umbrales.ts`, `lectorBanco.test.ts`.
- **Verificación:** `npm test -- lectorImagen lectorBanco`.
- **Hecho (2026-12-04, implementer; sin commit, pendiente de revisión).**
  - **Archivos:** `web/src/lib/lectorImagen.ts` (nuevo: `aGrises` con los pesos enteros de ZXing 306/601/117, `recortarRegion` con redondeo y acotado a la imagen, `girar90` horario, `estirarContraste` por percentiles 1 %/99 % por defecto, `invertir`, `medirLuz` con `UMBRAL_SATURADO = 250`; todas puras, sin modificar la entrada), `lectorImagen.test.ts` (26 pruebas exactas, escritas antes: vacío, imagen plana, no cuadrada, región fuera de límites, coordenadas fraccionarias, tamaños incoherentes), `lectorBanco.test.ts` (tras el ajuste de spec: un solo binarizador, el `HybridBinarizer` de `lector.ts`; por cuadro decodifica a lo sumo una vez cada uno de los 4 intentos crudo/contraste × normal/invertido y solo si alguna estrategia llega a él; `SECUENCIA_ZXING` + `leerConSecuencia` como funciones aparte para que T4 las mueva al motor; conserva la prueba rápida de que híbrido y global dan las mismas filas 1D), `banco/umbrales.ts` (`MEDIDO_T3`, `UMBRALES = MEDIDO_T3 − MARGEN`, `UMBRAL_TOTAL`).
  - **Ajuste de spec (coordinator, 2026-12-04):** req. 7 queda en contraste estirado y alternar solo normal e invertido (2 intentos por cuadro), sin binarizadores (hallazgo 1); req. 8 exige doble lectura a toda lectura de ZXing (hallazgo 2). La secuencia de 4 intentos de abajo es lo que se midió en T3; la del motor (T4) es la de 2. A2 no cambia: T3 midió 90 % en moderadas y +6,7 puntos totales (61 % vs 54 %); el banco usa el cuadro completo, así que el efecto de la franja central y el giro no se mide hasta T4, y la decisión sobre `zxing-wasm` se toma al cerrar T4 según el criterio del plan §3. Tras quitar los binarizadores el banco debe bajar a unos 5 min; `npm run banco` no corre en CI.
  - **Secuencia vigente** (req. 7 ajustado, la que mide hoy el banco): contraste estirado y, en orden, normal → invertido, con `HybridBinarizer`; primera lectura gana. Mismos formatos y `TRY_HARDER` que `lector.ts`, `RGBLuminanceSource`. La medida original de T3 fue con 4 intentos (normal/híbrido → normal/global → invertido/híbrido → invertido/global, req. 7 original); al quitar el binarizador global, `npm run banco` (2026-12-04) dio **exactamente** las mismas cifras por condición, por formato, en moderadas, sin código y en erróneas, así que las tablas de abajo valen para la secuencia vigente de 2 intentos.
  - **Antes/después** (24 cuadros por condición; «antes» = línea base de T1, que el banco vuelve a comprobar; «después» = secuencia vigente de 2 intentos, igual a la de 4):

    | Condición | Antes | Después | Code 128 | Code 39 | EAN-13 | Erróneas |
    |---|---|---|---|---|---|---|
    | normal | 100 % | 100 % (24/24) | 100 % | 100 % | 100 % | 0 |
    | borrosa_1 (mod.) | 92 % | **100 %** (24/24) | 100 % | 100 % | 100 % | 0 |
    | borrosa_2 | 58 % | **63 %** (15/24) | 67 % | 67 % | 50 % | 0 |
    | borrosa_3 | 0 % | 0 % | 0 % | 0 % | 0 % | 0 |
    | oscura_0.50 (mod.) | 100 % | 100 % | 100 % | 100 % | 100 % | 0 |
    | oscura_0.30 | 96 % | 96 % (23/24) | 92 % | 100 % | 100 % | 0 |
    | oscura_0.15 | 50 % | **58 %** (14/24) | 25 % | 100 % | 83 % | 0 |
    | sobreexpuesta_2 (mod.) | 83 % | 83 % (20/24) | 67 % | 100 % | 100 % | 0 |
    | sobreexpuesta_3 | 96 % | 96 % (23/24) | 92 % | 100 % | 100 % | 0 |
    | inclinada_5 (mod.) | 100 % | 100 % | 100 % | 100 % | 100 % | 0 |
    | inclinada_10 (mod.) | 63 % | **67 %** (16/24) | 58 % | 50 % | 100 % | 0 (antes 1) |
    | inclinada_25 | 0 % | 0 % | 0 % | 0 % | 0 % | 0 |
    | reflejo_leve | 100 % | 100 % | 100 % | 100 % | 100 % | 0 |
    | reflejo_fuerte | 0 % | 0 % | 0 % | 0 % | 0 % | 0 |
    | ruido_15 | 17 % | **29 %** (7/24) | 8 % | 50 % | 50 % | 0 |
    | ruido_30 | 0 % | 0 % | 0 % | 0 % | 0 % | 0 |
    | modulo_2 | 100 % | 100 % | 100 % | 100 % | 100 % | 0 |
    | modulo_1.2 | 25 % | 25 % (6/24) | 0 % | 100 % | 0 % | **2** (antes 0) |
    | invertida | 0 % | **96 %** (23/24) | 92 % | 100 % | 100 % | 0 |
    | combinada | 0 % | 0 % | 0 % | 0 % | 0 % | 0 |
    | **Total** | **54 % (259/480)** | **61 % (291/480)** | 55 % | 68 % | 64 % | 2 (antes 1) |
    | Moderadas (A2, 120 cuadros) | 88 % (105/120) | 90 % (108/120) | | | | |
    | Sin código (36 cuadros) | 0 lecturas | 0 lecturas | | | | |

    Ninguna condición baja respecto de la línea base (A1).
  - **Aporte de cada paso** (vigente, `npm run banco` 2026-12-04; total sobre 480; las dos ablaciones de la secuencia coinciden con estrategias simples):

    | Estrategia | Total | Moderadas | Erróneas |
    |---|---|---|---|
    | base (crudo, normal = lector de T1) | 54 % | 88 % | 1 |
    | base + invertido (= secuencia sin contraste) | 59 % (+5: solo `invertida`, 0 → 100 %) | 88 % | 1 |
    | solo contraste estirado (= secuencia sin invertido) | 56 % (+2: borrosa_1, borrosa_2, oscura_0.15, inclinada_10, ruido_15) | 90 % | 1 |
    | **secuencia vigente** (contraste: normal → invertido) | **61 %** | **90 %** | **2** |

    Sin código: 0 lecturas en las cuatro estrategias. Erróneas: base y base + invertido, el EAN-8 «51729011» de T1 (`inclinada_10`#23249); solo contraste, el Code 128 «E/4"00-"2!.» (`modulo_1.2`#23418); la secuencia vigente, ese y el EAN-8 «96365878» (`modulo_1.2`#23430). Sin doble lectura aún (T4). La medida original con 4 intentos incluía además «base + global» (54 %, +0) y «secuencia sin global» (61 %, igual a la completa), y cada intento por separado daba exactamente lo mismo con híbrido y con global; eso justifica el ajuste y lo sigue demostrando la prueba rápida de filas 1D.
  - **Hallazgo 1, el binarizador global no aporta nada en 1D:** en ZXing 0.23.0 `HybridBinarizer` extiende `GlobalHistogramBinarizer` y solo cambia `getBlackMatrix` (2D); los lectores 1D usan `getBlackRow`, que es el mismo en los dos («using the older histogram approach for 1D readers», en su fuente). Lo deja probado una prueba rápida (`lectorBanco.test.ts`: mismas filas binarias en los dos, con y sin contraste). Consecuencia: la mitad de la secuencia del req. 7 repite intentos y solo gasta tiempo (un intento cuesta 105–200 ms). **Contradice el supuesto del req. 7**; T3 mide la secuencia tal como la pide la spec. Propuesta para T4 vía `/sdd-change`: quitar la alternancia de binarizadores (2 intentos: normal e invertido con contraste) o sustituirla por una variante que sí cambie las filas (otro estiramiento, otro recorte).
  - **Hallazgo 2, lecturas erróneas:** con el contraste desaparece el falso EAN-8 «51729011» de T1 (`inclinada_10`#23249: la secuencia no lee nada en ese cuadro; deja de ser errónea, pero no pasa a leerse bien, corrección de T4), pero aparecen **dos nuevas en `modulo_1.2`** (960×540): Code 128 «BDC-0001234» leído como **Code 128 «E/4"00-"2!.»** (con checksum válido; lo produce el contraste, intento normal) y EAN-13 «7701234567897» leído como **EAN-8 «96365878»** (lo produce el intento invertido). Sin código: 0 lecturas en los 36 cuadros con todas las estrategias (A3 se mantiene). Para T4: la regla de doble lectura del req. 8 solo cubre Code 39 e ITF; aquí fallan Code 128 y EAN-8, así que conviene que T4 la aplique a toda lectura del motor ZXing (o al menos a EAN-8) y valorar quitar EAN-8 de los formatos; decisión de T4 / `/sdd-change`.
  - **A2 sobre ZXing (respaldo JS): no se alcanza.** Moderadas: 90 % en conjunto (108/120, justo en el límite), pero por condición `sobreexpuesta_2` queda en 83 % y `inclinada_10` en 67 %. Total: +6,7 puntos (54 % → 61 %), lejos de los +15 pedidos. Lo que falta está en condiciones que el preprocesado de un solo cuadro no arregla (inclinación, borrosidad fuerte, reflejo fuerte, módulo pequeño, combinada); la franja central y el giro de T4 no se miden con este banco (cuadro completo). La decisión sobre `zxing-wasm` se toma al cerrar T4 (plan §3).
  - **Tiempo vigente (2026-12-04, corrida sola):** `npm run banco` tarda **~4 min** (234,8 s de decodificación, 239 s en total), por debajo de la meta de ~5 min. Cada intento se decodifica solo si alguna estrategia llega a él: crudo/normal 516 cuadros, ~106 ms; crudo/invertido 256, ~181 ms; contraste/normal 516, ~117 ms; contraste/invertido 247, ~209 ms. Secuencia vigente en el motor (suma hasta la primera lectura, Node en el computador de desarrollo): media 217 ms, p50 60 ms, p95 568 ms, máx 713 ms; 1,48 intentos de media. Informativo (plan §5): sin umbral en CI.
  - **Tiempo de la medida original (4 intentos, ya no vigente):** `npm run banco` pasaba de ~75 s (T1, 1 intento) a **~10,6 min** con 8 intentos por cuadro (corrida sola: 632 s de decodificación, 639 s en total; con la suite en paralelo, 745 s; mismas cifras en las dos corridas). Supera los 3–4 min; como híbrido = global en 1D, el banco podría medir solo 4 intentos y bajar a ~5 min (no se hizo para no ocultar la medida de los binarizadores; se decide con el `/sdd-change` del hallazgo 1). Secuencia en el motor (suma de intentos hasta la primera lectura, por cuadro de 640×360 o 960×540, Node en el computador de desarrollo): media 417 ms, p50 66 ms, p95 1,12 s, máx 1,24 s; 2,39 intentos de media. Por intento: crudo/normal ~105 ms, contraste/normal ~116 ms, contraste/invertido ~200 ms. Informativo (plan §5): sin umbral en CI; en un teléfono será más lento y T4 recorta a la franja central.
  - **Umbrales:** `MEDIDO_T3` (n/24) y `UMBRALES = MEDIDO_T3 − 0,05`; el total, 291/480 − 0,05. `npm test` comprueba que ninguna condición de `MEDIDO_T3` baja de `LINEA_BASE`; el banco comprueba umbral, línea base, A3 y que el lector de T1 sigue dando su línea base.
  - **En `npm test`** (rápidas, ~4 s): las 26 de `lectorImagen` y en `lectorBanco` el generador, umbrales y A1, la forma de la secuencia, los 4 códigos en condición normal al primer intento, un invertido que la secuencia lee y T1 no, la igualdad de binarizadores en 1D y 0 lecturas en 3 cuadros sin código.

## T4 — Motor, bucle y confirmación (req. 4–10, A2, A3, A5)

- **Resultado:** `lib/lectorMotor.ts` (`BarcodeDetector` con caída a ZXing tras 3 fallos; ZXing con contraste estirado y 2 intentos por cuadro, normal e invertido, sin binarizadores; doble lectura: con ZXing toda lectura exige 2 idénticas consecutivas en cuadros distintos dentro de 1,5 s, con `BarcodeDetector` solo Code 39 e ITF; EAN-8 exige tres lecturas, decisión del humano 2026-12-04) y bucle en `lector.ts` (`requestVideoFrameCallback` o 120 ms, un intento a la vez, franja central y cada cuarto intento cuadro completo girado, pausa con `document.hidden`, apagado). Se decide aquí la **decisión diferida de `zxing-wasm`**: anotar en esta tarea si A2 se alcanzó y, si no, abrir `/sdd-change`.
- **Archivos probables:** `web/src/lib/lectorMotor.ts`, `lectorMotor.test.ts`, `lector.ts`, `lector.test.ts`, `banco/umbrales.ts`.
- **Verificación:** `npm test -- lectorMotor lector lectorBanco`. A1 (ninguna condición baja), A2 y A3 deben pasar en el banco.
- **Pruebas y banco:** `lectorMotor.test.ts` incluye una aserción que protege contra los falsos positivos medidos: el EAN-8 «51729011» (T1, `inclinada_10`#23249) y el Code 128 «E/4"00-"2!.» y el EAN-8 «96365878» (T3, `modulo_1.2`, 960×540) no se entregan con una sola lectura ni con dos lecturas distintas o fuera de la ventana de 1,5 s. El banco mide las lecturas erróneas con la doble lectura aplicada; meta: 0 erróneas (desde el 2026-12-05, **0 erróneas salvo la conocida**: ver «Límite conocido» al final de esta sección). Debe bajar a unos 5 min; `npm run banco` no corre en CI.
- **Nota abierta (no decidida):** si aun con la doble lectura el banco muestra erróneas con EAN-8, valorar quitar EAN-8 de los formatos; sería decisión del humano porque P9 sigue abierta. **Decisión del humano (2026-12-04): EAN-8 exige tres lecturas idénticas seguidas, con los dos motores; no se quita ningún formato** (resultado en «Correcciones», abajo: no evita el falso EAN-8 estable).
- **Hecho con resultados abiertos (2026-12-04, implementer; sin commit, pendiente de revisión). Primera pasada; las cifras vigentes están en «Correcciones (2026-12-05)», al final de esta sección.**
  - **Archivos:** `web/src/lib/lectorMotor.ts` (nuevo: `crearMotor`, `crearDecodificadorZxing`, `SECUENCIA_ZXING`, `leerConSecuencia`, `preparador`, `crearConfirmacion`, `exigeDobleLectura`, hoy `lecturasExigidas`), `lectorMotor.test.ts` (nuevo, 24 pruebas; hoy 27), `lectorBucle.ts` (nuevo: el bucle), `regionLectura.ts` y `regionLectura.test.ts` (nuevos: `regionDeLectura`, `zonaDelIntento`, `GIRAR_CADA`), `lector.ts`, `lector.test.ts` (4 pruebas ajustadas + 8 del bucle), `camara.ts` (solo `linterna(pista)`), `banco/generador.ts` (`generarCuadro(n)`), `banco/umbrales.ts` (`MEDIDO_T4`), `lectorBanco.test.ts`.
  - **Decisiones:** (a) El bucle va en `lectorBucle.ts` por import dinámico y no en `lector.ts`: `lector.ts` lo importa `Escaner` y está en el bundle principal (A8 «no crece»). (b) ZXing usa `MultiFormatOneDReader` en vez de `MultiFormatReader`: con solo formatos 1D y `TRY_HARDER`, `MultiFormatReader` arma justo ese lector y solo lo llama, pero escribe `console.warn('…non-ReaderException…')` por cada cuadro sin lectura, que no se puede captar desde fuera. Comprobado: mismos resultados en 231 decodificaciones y el banco reproduce exactas la línea base de T1 y la medida de T3. (c) Doble lectura: «consecutivas» = lecturas no vacías seguidas (un intento sin lectura entre medias no corta la cadena; una distinta sí); misma lectura = mismo texto y formato; un cuadro nunca confirma su propia lectura ni entrega dos veces; tras entregar, la entregada sirve de anterior (si el sticker sigue a la vista se vuelve a entregar y `Escaner` lo filtra con su antirrebote de 1 s, como antes). (d) Fallo del nativo = `detect` que rechaza o lanza; «sin código» no es fallo y reinicia la cuenta. El nativo no gira el cuadro (detecta en cualquier orientación). (e) Identificador de cuadro: `presentedFrames` de `requestVideoFrameCallback`; con temporizador, cada vuelta de 120 ms cuenta como cuadro nuevo (a 30 fps hay al menos 3 cuadros nuevos). (f) `regionDeLectura` quedó aquí (natural: el bucle la necesita) y compensa `object-cover` con el tamaño del `<video>`; T6 dibuja el marco en la caja como franja central del 40 %. Cada cuarto intento, cuadro completo girado (`zonaDelIntento`). (g) La región se copia al lienzo con lado mayor ≤ `LADO_MAXIMO = 1280` px (un cuadro 1080p entero costaría varias veces más a ZXing); valor inicial a calibrar en A9. (h) Linterna por pista (`camara.ts`, `linterna(pista)`: solo si `getCapabilities().torch`); `@zxing/browser` ya no se importa (sigue en `package.json`; quitarla es cambio de dependencias, fuera de esta tarea). (i) El `<video>` recibe el `MediaStream` y `play()`; al detener solo se suelta si sigue mostrando esta cámara (lo de «no dejar sin imagen» ya no necesita devolverle el flujo a otro arranque). Un intento que falla o lanza no corta el bucle ni escribe en la consola.
  - **Banco: cómo se simula la doble lectura.** «Otro cuadro de la misma escena» = misma escena (fondo, sticker, posición, degradación, reflejo) con otro ruido de sensor (`generarCuadro(n)`, semilla propia del ruido; `n = 0` es el cuadro de T1–T3, sin cambios). Optimista: sin movimiento ni cambio de enfoque entre cuadros. MOTOR = un ciclo del bucle de 4 intentos (franja, franja, franja, completo girado), un cuadro por intento, 250 ms entre intentos (dentro de la ventana), con la confirmación de `lectorMotor.ts`; se cuenta la primera entrega. Pesimista en intentos: el bucle real hace más en el tiempo que el sticker está a la vista.
  - **Resultados (`npm run banco`, 24 escenas por condición):**

    | Condición | T1 | T3 (completo, 1 lectura) | Franja, 1 lectura | Franja ×2 | **MOTOR** | Erróneas MOTOR |
    |---|---|---|---|---|---|---|
    | normal | 100 % | 100 % | 100 % | 100 % | **100 %** | 0 |
    | borrosa_1 (mod.) | 92 % | 100 % | 100 % | 96 % | **100 %** | 0 |
    | borrosa_2 | 58 % | 63 % | 54 % | 50 % | **63 %** | 0 |
    | borrosa_3 | 0 % | 0 % | 0 % | 0 % | 0 % | 0 |
    | oscura_0.50 (mod.) | 100 % | 100 % | 100 % | 100 % | **100 %** | 0 |
    | oscura_0.30 | 96 % | 96 % | 96 % | 96 % | **100 %** | 0 |
    | oscura_0.15 | 50 % | 58 % | 50 % | 38 % | **42 %** ✗ | 0 |
    | sobreexpuesta_2 (mod.) | 83 % | 83 % | 83 % | 83 % | 83 % | 0 |
    | sobreexpuesta_3 | 96 % | 96 % | 96 % | 96 % | 96 % | 0 |
    | inclinada_5 (mod.) | 100 % | 100 % | 100 % | 100 % | 100 % | 0 |
    | inclinada_10 (mod.) | 63 % | 67 % | 67 % | 67 % | 67 % | **1** |
    | inclinada_25 | 0 % | 0 % | 0 % | 0 % | 0 % | 0 |
    | reflejo_leve | 100 % | 100 % | 100 % | 100 % | 100 % | 0 |
    | reflejo_fuerte | 0 % | 0 % | 0 % | 0 % | 0 % | 0 |
    | ruido_15 | 17 % | 29 % | 25 % | 21 % | **21 %** ✗ | 0 |
    | ruido_30 | 0 % | 0 % | 0 % | 0 % | 0 % | 0 |
    | modulo_2 | 100 % | 100 % | 100 % | 100 % | 100 % | 0 |
    | modulo_1.2 | 25 % | 25 % | 25 % | 25 % | 25 % | 0 |
    | invertida | 0 % | 96 % | 92 % | 92 % | 96 % | 0 |
    | combinada | 0 % | 0 % | 0 % | 0 % | 0 % | 0 |
    | **Total** | **54 %** | **61 %** | 59 % | 58 % | **60 % (286/480)** | **1** |
    | Moderadas (A2) | 88 % | 90 % | 90 % | 89 % | **90 % (108/120)** | |
    | Sin código (36) | 0 | 0 | 0 | 0 | **0** | |

    Erróneas por estrategia: T1 1, completo 2, franja 2, franja ×2 1, MOTOR 1, girado 0. Sticker en vertical (las 24 escenas «normal» giradas 90°): franja 0 %, ciclo de 8 intentos (2 girados) con doble lectura **100 %**, 0 erróneas.
  - **Aporte de la franja y del giro:** la franja sola cuesta 2 puntos frente al cuadro completo (59 % vs 61 %: `borrosa_2`, `oscura_0.15`, `ruido_15`, `invertida` pierden 1–2 escenas) porque el banco pone el sticker en cualquier parte del cuadro; en la cámara real el usuario lo centra en el marco. El giro no lee ningún sticker horizontal (0 %, sin erróneas ni lecturas sin código) y lee el 100 % de los verticales (antes, con `RGBLuminanceSource`, 0 %). La doble lectura sí filtra los errores debidos al ruido (p. ej. `ruido_15`#23337 dio dos EAN-13 basura distintos y ninguno se entregó) y los dos de T3 (`modulo_1.2`#23418 y #23430 no se repiten en otro cuadro), pero baja las condiciones donde cada cuadro lee con poca probabilidad.
  - **A1 (no regresión): NO se cumple con este modelo.** `oscura_0.15` 42 % (10/24) < T1 50 % y < T3 58 %; `ruido_15` 21 % < T3 29 % (≥ T1 17 %). Causa: con 4 intentos, hay que leer dos veces en esas condiciones. Exploración aparte (no queda en el banco): con 8 intentos (2 ciclos, ~2 s) `oscura_0.15` sube a 13/24 (54 %) y `ruido_15` a 7/24 (29 %); con 12, 13/24 y 8/24; es decir, con el sticker 2 s a la vista vuelve a ≥ T1 y ≈ T3 (oscura_0.15 dentro del margen de un cuadro). El banco deja en rojo esas 4 pruebas (`«oscura_0.15»/«ruido_15»` umbral y A1) y no se bajaron ni LINEA_BASE ni MEDIDO_T3. `npm test` sigue verde (el A1 del motor solo lo mide el banco).
  - **A2: NO se alcanza.** Moderadas 90 % (108/120) en conjunto, pero `sobreexpuesta_2` 83 % e `inclinada_10` 67 %; total 60 %, +6 puntos sobre 54 % (pide +15). Según el plan §3 se activa la decisión diferida de `zxing-wasm` (requiere `/sdd-change`); no se instaló nada.
  - **A3: se cumple.** 0 lecturas en los 36 cuadros sin código con todas las estrategias.
  - **Lectura errónea que la doble lectura NO filtra (meta 0 erróneas: no se cumple).** `inclinada_10`#23250 (960×540, Code 128 «BDC-0001234», 10° de inclinación): la franja lee **EAN-8 «51729011»** en 9 de 9 cuadros con distinto ruido; es un error estable de la escena, no del ruido, y dos cuadros seguidos lo confirman. Es el mismo texto del falso positivo de T1 (#23249, escena vecina), que sobre el cuadro completo también se repite en cuadros seguidos (prueba «límite conocido» en `lectorMotor.test.ts`). **Decisión abierta del humano (P9 abierta):** quitar EAN-8 de los formatos, o exigir más lecturas / otra comprobación para EAN-8; no se quitó ningún formato.
  - **A5: se cumple** (pruebas de `lectorMotor.test.ts`: BarcodeDetector simulado y caída tras 3 fallos, sin BarcodeDetector ZXing, doble lectura aceptada / fuera de ventana / mismo cuadro, Code 39 e ITF piden dos con el nativo, y los tres falsos positivos medidos no se entregan solos, fuera de ventana ni por el motor con la región del bucle en 8 cuadros).
  - **Tiempos por intento** (Node, computador de desarrollo): T1 media 112 ms; secuencia en el cuadro completo media 237 ms (p95 593); en la franja media 146 ms (p50 104, p95 382); en el cuadro completo girado media **441 ms** (p95 574): el intento girado es el más caro y en un teléfono puede pasar de 1 s; vigilar en A9. Con `LADO_MAXIMO` el bucle real analiza a lo sumo 1280 px de lado.
  - **`npm run banco`: 13 min 18 s** (792 s de decodificación), por encima de los ~8 min: 6 estrategias y 4 cuadros por escena más el ciclo vertical. Para bajarlo: medir el giro en un subconjunto o quitar la comparación con el cuadro completo (lo decide quien siga). No corre en CI.
  - **Bundle (`npm run build`):** principal `index` 1 051,45 kB (gzip 303,03) frente a 1 051,73 kB (303,25) antes: no crece. Fragmentos dinámicos: `lectorMotor` 454,68 kB (gzip 120,60; incluye ZXing), `lectorBucle` 1,87 kB, `camara` 1,16 kB; desaparece el fragmento de `@zxing/browser` (26,86 kB).
  - **Corrección a T3:** T3 decía que el contraste hacía que #23249 «se lea bien»; en realidad la secuencia no lee nada en ese cuadro (deja de ser errónea, no pasa a correcta). Corregido también en la sección T3.
- **Correcciones (humano y coordinator, 2026-12-04; hechas 2026-12-05, implementer; sin commit, pendiente de revisión).**
  - **EAN-8, tres lecturas (decisión del humano 2026-12-04):** `lecturasExigidas(tipo, formato)` sustituye a `exigeDobleLectura`: EAN-8 pide `LECTURAS_EAN8 = 3` lecturas idénticas seguidas en cuadros distintos con ZXing y con `BarcodeDetector`; el resto no cambia (ZXing 2 en todo formato; nativo 2 en Code 39 e ITF, 1 en los demás). Ventana `VENTANA_EAN8_MS = 2000` ms de la primera a la tercera: un sticker quieto da tres lecturas en mucho menos (varios intentos por segundo, cada uno con cuadro nuevo); 2 s deja holgura a un teléfono lento sin juntar lecturas de momentos distintos (la doble usa 1,5 s). `crearConfirmacion` guarda la cadena de lecturas idénticas (un intento vacío no la corta; una distinta sí; las de fuera de la ventana dejan de contar). Pruebas nuevas en `lectorMotor.test.ts`: tabla de lecturas exigidas por motor y formato, EAN-8 con dos no entrega y con la tercera sí, fuera de ventana, cadena cortada, nativo con EAN-8.
  - **El falso EAN-8 estable NO se evita.** `inclinada_10`#23250 (960×540, Code 128 «BDC-0001234»): la franja lee EAN-8 «51729011» en **12 de 12 cuadros** (n = 0–11, distinto ruido), así que la tercera lectura llega igual y el motor lo entrega al tercer intento (prueba «límite conocido» de `lectorMotor.test.ts`: `[null, null, '51729011']`). En #23249 el cuadro completo lo da en n = 1, 3, 4, 5 y 10 (tres seguidos: 3–5), también se entregaría; la franja no lo lee. El banco sigue con **1 errónea del MOTOR** y su prueba «0 erróneas» en rojo (parte 3). No se añadieron más reglas; decide el humano (P9 abierta: quitar EAN-8 u otra comprobación). **Decidido el 2026-12-05: ver «Límite conocido», abajo.**
  - **Banco con 8 intentos (dos ciclos, 250 ms entre intentos = 2 s), con doble lectura (EAN-8 triple).** Resultados (`npm run banco`, 24 escenas por condición; «T3» = `MEDIDO_T3`, no se vuelve a medir):

    | Condición | T1 | T3 | Franja, 1 lectura | Franja ×2 | MOTOR 4 intentos (antes) | **MOTOR 8 intentos** | Erróneas |
    |---|---|---|---|---|---|---|---|
    | normal | 100 % | 100 % | 100 % | 100 % | 100 % | **100 %** (24/24) | 0 |
    | borrosa_1 (mod.) | 92 % | 100 % | 100 % | 96 % | 100 % | **100 %** (24/24) | 0 |
    | borrosa_2 | 58 % | 63 % | 54 % | 50 % | 63 % | **83 %** (20/24) | 0 |
    | borrosa_3 | 0 % | 0 % | 0 % | 0 % | 0 % | 0 % | 0 |
    | oscura_0.50 (mod.) | 100 % | 100 % | 100 % | 100 % | 100 % | **100 %** | 0 |
    | oscura_0.30 | 96 % | 96 % | 96 % | 96 % | 100 % | **100 %** | 0 |
    | oscura_0.15 | 50 % | 58 % | 50 % | 38 % | 42 % ✗ | **54 %** (13/24) | 0 |
    | sobreexpuesta_2 (mod.) | 83 % | 83 % | 83 % | 83 % | 83 % | 83 % (20/24) | 0 |
    | sobreexpuesta_3 | 96 % | 96 % | 96 % | 96 % | 96 % | 96 % | 0 |
    | inclinada_5 (mod.) | 100 % | 100 % | 100 % | 100 % | 100 % | 100 % | 0 |
    | inclinada_10 (mod.) | 63 % | 67 % | 67 % | 67 % | 67 % | 67 % (16/24) | **1** |
    | inclinada_25 | 0 % | 0 % | 0 % | 0 % | 0 % | 0 % | 0 |
    | reflejo_leve | 100 % | 100 % | 100 % | 100 % | 100 % | 100 % | 0 |
    | reflejo_fuerte | 0 % | 0 % | 0 % | 0 % | 0 % | 0 % | 0 |
    | ruido_15 | 17 % | 29 % | 25 % | 21 % | 21 % ✗ | **29 %** (7/24) | 0 |
    | ruido_30 | 0 % | 0 % | 0 % | 0 % | 0 % | 0 % | 0 |
    | modulo_2 | 100 % | 100 % | 100 % | 100 % | 100 % | 100 % | 0 |
    | modulo_1.2 | 25 % | 25 % | 25 % | 25 % | 25 % | 25 % | 0 |
    | invertida | 0 % | 96 % | 92 % | 92 % | 96 % | 96 % (23/24) | 0 |
    | combinada | 0 % | 0 % | 0 % | 0 % | 0 % | 0 % | 0 |
    | **Total** | **54 %** | **61 %** | 59 % | 58 % | 60 % | **62 % (296/480)** | **1** |
    | Moderadas (A2) | 88 % | 90 % | 90 % | 89 % | 90 % | **90 % (108/120)** | |
    | Sin código (36) | 0 | 0 | 0 | 0 | 0 | **0** | |

    Erróneas de una sola lectura (franja): `inclinada_10`#23250 (EAN-8 «51729011») y `modulo_1.2`#23418 (Code 128 «E/4"00-"2!.»); la doble lectura filtra la segunda, no la primera. Giro 90° (prueba aparte): stickers en vertical, franja 0 %, bucle de 8 intentos (2 girados) **100 % (24/24)**, 0 erróneas; el girado sobre las mismas escenas en horizontal, 0 lecturas.
  - **A1 (frente a T1): se cumple.** Ninguna condición del MOTOR baja de la línea base (la prueba del banco es estricta, `≥ LINEA_BASE`, sin margen). Frente a T3: `oscura_0.15` 54 % (13/24) < 58 % (14/24), un cuadro por debajo (dentro del margen); `ruido_15` 29 % = T3. `UMBRALES = MEDIDO_T4 − MARGEN` (un cuadro), con `MEDIDO_T4` = la columna MOTOR 8 intentos (`banco/umbrales.ts`).
  - **A2: NO se alcanza en el banco.** Moderadas 90 % (108/120) en conjunto, pero por condición `sobreexpuesta_2` 83 % e `inclinada_10` 67 %; total 62 %, **+7,7 puntos** sobre 54 % (pide +15). **La decisión sobre `zxing-wasm` queda pospuesta a la prueba humana A9 (decisión del humano)**; no se instaló nada ni se abrió `/sdd-change`. Para tenerlo en cuenta entonces: el banco es sintético (640×360 y 960×540), no mide el 1080p de la cámara ni `BarcodeDetector`; para WASM habría que cambiar la CSP del backend (`backend/app/wsgi.py`: `script-src 'self'`, sin `'wasm-unsafe-eval'`) y, según recuerda el coordinator, la librería carga el `.wasm` por defecto desde un CDN (verificar entonces).
  - **A3: se cumple** (0 lecturas en los 36 cuadros sin código con todas las estrategias, incluido el intento girado). **A5: se cumple** con la regla de EAN-8 añadida (27 pruebas de `lectorMotor.test.ts`).
  - **Duración de `npm run banco`: de 13 min 18 s a 5 min 14 s** (corrida final sola, 2026-12-05: 314 s; partes 109–311 s en paralelo, la más larga la 5, que lleva las 36 escenas sin código con el girado; giro 120 s). Qué cambió: (1) el banco largo se reparte en cinco archivos por condiciones (`lectorBanco.motor1…5.test.ts`) más `lectorBanco.giro.test.ts`, que vitest corre en paralelo; el código común pasó a `web/src/lib/banco/medir.ts` (solo pruebas) y `lectorBanco.test.ts` queda con las pruebas rápidas de `npm test`. Cada parte comprueba sus condiciones (umbral, A1 estricto, línea base de T1 reproducida), su subtotal frente a `MEDIDO_T4 − MARGEN`, A3 y 0 erróneas; el total ya no se comprueba en una sola prueba (A1 por condición lo implica, con 24 escenas en cada una; `npm test` comprueba `MEDIDO_T4` ≥ `LINEA_BASE` por condición y en total). (2) **Se quitó** la medida de la secuencia en el cuadro completo (lo de T3, documentado en T3 y arriba; la tabla muestra `MEDIDO_T3`) y la estrategia «girado» sobre las escenas horizontales (T4 midió 0 lecturas y 0 erróneas en las 516). (3) En las escenas con código el intento girado no se ejecuta (cuenta como intento sin lectura: todas son horizontales); sí en las 36 sin código (A3). El giro se mide aparte con las 24 escenas «normal» en vertical, y una prueba comprueba el supuesto (el girado no lee nada en esas escenas en horizontal). (4) Las lecturas se calculan solo hasta que el motor entrega. Sin paralelismo, la misma corrida tardó 849,8 s (14,2 min).
  - **Límite conocido (decisión del humano 2026-12-05: mantener EAN-8 y fijar el límite; hecho 2026-12-05, implementer; sin commit).** `inclinada_10`#23250 (960×540): Code 128 «BDC-0001234» leído como EAN-8 «51729011» en 12 de 12 cuadros; el MOTOR lo entrega. Criterio del banco: **0 erróneas salvo la conocida**. `ERRONEAS_CONOCIDAS` (`web/src/lib/banco/umbrales.ts`: escena, tamaño, formato leído y texto) y la prueba de cada parte (`banco/medir.ts`) exige exactamente las conocidas de sus condiciones: falla si aparece otra errónea o si la conocida deja de aparecer (entonces se retira la excepción). La tabla la sigue imprimiendo («1 (1 conocida)» y «(conocida)» en la línea de la lectura). No se cambiaron reglas del motor ni formatos. `npm run banco` 2026-12-05: **verde** (7 archivos, 75 pruebas), **236,8 s (≈ 3 min 57 s)**; mismas cifras que la tabla de arriba.
  - **Deuda:** `@zxing/browser` 0.2.1 sigue en `package.json` aunque ya no se importa (quitarla es un cambio de dependencias; fuera de esta tarea).
  - **Deuda y pendientes de la revisión (reviewer: APROBADO CON AJUSTES TRIVIALES):**
    - (a) `web/src/lib/lectorBucle.ts` ~81-83: el `catch {}` se traga también excepciones inesperadas de ZXing; si lanzara en cada cuadro, el lector quedaría sin señal. Revisar en T5/T8 (A9).
    - (b) `web/src/lib/lector.ts` ~59-63: si falla el import dinámico del motor o del bucle tras conceder el permiso, el flujo queda sin apagar. Es el patrón previo, no una regresión.
    - (c) El supuesto «el intento girado no lee nada en horizontal» solo queda fijado de forma permanente para las 24 escenas `normal` (`web/src/lib/lectorBanco.giro.test.ts`); las otras 19 condiciones se apoyan en una medición puntual de T4.
    - (d) Faltan dos pruebas triviales: `crearDecodificadorZxing` debe relanzar excepciones inesperadas, y la caída a ZXing a mitad de una cadena de confirmación reinicia la cuenta (`web/src/lib/lectorMotor.ts:290`).

## T5 — Luz y ayuda (req. 11–14, A6)

- **Resultado:** `lib/lectorAyuda.ts` (estado puro, reloj inyectable), `Lector` gana `ayuda` (callback con `poca_luz`, `reflejo` o pista), `enfocar(x, y)` y la linterna por pista (`camara.ts`; fuera de ZXing `switchTorch`); bajada de exposición ante reflejo.
- **Archivos probables:** `web/src/lib/lectorAyuda.ts`, `lectorAyuda.test.ts`, `camara.ts`, `lector.ts`, `lector.test.ts`, `web/src/test/lector.ts` (el falso gana `ayuda` opcional).
- **Verificación:** `npm test -- lectorAyuda lector`.
- **Hecho (2026-12-05, implementer; sin commit, pendiente de reviewer).**
  - **Archivos:** nuevos `web/src/lib/lectorAyuda.ts` y `lectorAyuda.test.ts`; modificados `web/src/lib/camara.ts`, `camara.test.ts`, `lector.ts`, `lector.test.ts`, `lectorBucle.ts`, `lectorMotor.ts`, `lectorMotor.test.ts`, `regionLectura.ts`, `regionLectura.test.ts` y `web/src/test/lector.ts`. Sin tocar `Escaner.tsx` ni su prueba (T6), ni `package.json`, ni backend.
  - **`lectorAyuda.ts`:** máquina pura `crearAyuda()` (`actualizar({luz, saturacion, hayLectura, ahora})` → `null | 'poca_luz' | 'reflejo' | 'pista_acercar' | 'pista_alejar' | 'pista_inclinar' | 'pista_quieto'`; `reiniciar(ahora)`). Constantes exportadas: `UMBRAL_POCA_LUZ` 55, `UMBRAL_REFLEJO` 0,06, `DURACION_CAUSA_MS` 1000, `ESPERA_PISTA_MS` 4000, `ROTACION_PISTA_MS` 4000, `PISTAS`, `TEXTO_AYUDA` (los textos de la spec; la pantalla puede usarlos o poner los suyos en T6). `crearRitmoExposicion()`: un paso al entrar en reflejo y otro por segundo mientras siga.
  - **`Lector` / `CrearLector`:** cuarto parámetro opcional `opciones?: { ayuda?(estado | null) }` (se llama solo cuando el aviso cambia); `Lector.enfocar?(x, y)` con `x`, `y` de 0 a 1 sobre la caja del `<video>` (se traduce al cuadro con el recorte de `object-cover`, `puntoEnCuadro` en `regionLectura.ts`); `EstadoAyuda` se reexporta como tipo desde `lector.ts`. Los tres puntos de uso y el falso siguen sin cambios de llamada; el falso gana `ayudar(estado)`.
  - **`camara.ts`:** `enfocar(pista, x, y)` (`single-shot` con `pointsOfInterest`; si rechaza, `single-shot` solo; a los `ESPERA_ENFOQUE_MS` = 1500 ms vuelve a `continuous` si lo admite; nunca rechaza; sin soporte no hace nada) y `reductorExposicion(pista)` (baja `exposureCompensation` un `step` desde el valor actual, tope `PASOS_EXPOSICION_MAXIMOS` = 4 y nunca por debajo del mínimo; `undefined` si la cámara no lo expone; nunca rechaza). La linterna sigue siendo `linterna(pista)` de T4 y nada la enciende sola (pruebas en `camara.test.ts` y `lector.test.ts`).
  - **Bucle:** mide `medirLuz(aGrises(...))` sobre la región recortada (el `ImageData` no sale del módulo), solo si hay `ayuda` o reductor de exposición, y no en el intento girado de cuadro completo (no es la región). Un cuadro analizado = una actualización: los descartados por intento en curso no se miden ni avisan. Al volver a la pestaña se reinicia la ayuda y se quita el aviso.
  - **Decisiones (no de producto; revisables):** (1) prioridad reflejo > poca luz > pista (con los dos a la vez, la linterna empeoraría el reflejo); (2) histéresis: «Poca luz» se quita con media ≥ 65 (55 + 10) y «Reflejo» con saturados ≤ 4 % (6 % − 2 %), en ambos casos durante 1 s seguido; (3) la exposición bajada no se vuelve a subir cuando el reflejo se va (la spec no lo dice; a revisar en A9); (4) la espera de la pista empieza con el primer cuadro analizado y se reinicia al leer y al volver a la pestaña; las causas solo dependen de la luz.
  - **Deuda (a) de T4:** las excepciones inesperadas de ZXing (el decodificador ya filtra `NotFound`/`Checksum`/`Format` y relanza lo demás) cuentan en el motor como intento fallido: sin lectura, la cadena de confirmación se reinicia y el decodificador se rehace (`lectorMotor.ts`, `leerZxing`). No se relanzan desde el bucle porque la prueba existente de req. 16 exige consola limpia ante un fallo del motor; el `catch` del bucle queda para fallos de copia del cuadro y lo que aún lanzara, y la persona tiene la pista a los 4 s. **(d):** las dos pruebas están en `lectorMotor.test.ts` (relanzar inesperadas; caída a ZXing a mitad de cadena), más una del fallo inesperado de ZXing en el motor; las tres fallan si se quita el reinicio (comprobado). **(b) y (c):** siguen abiertas, sin cambios.
  - **Pruebas (2026-12-05):** `npm test` 113 archivos pasan, 6 omitidos (banco largo) / 1942 pruebas pasan, 62 omitidas; `npm run lint` y `npm run typecheck` limpios; `npm run build` verde. `npm run banco` no se repitió: el motor solo cambia en el camino de una excepción inesperada, que el banco no recorre, y el banco no usa el bucle.
  - **Deuda menor (T5, `camara.ts` `enfocar`):** dos toques seguidos dejan dos temporizadores; el primero devuelve a enfoque continuo a mitad del enfoque del segundo, y tras `detener()` el temporizador sigue vivo (inofensivo). Falta prueba de dos toques seguidos.
  - **Bundle principal: 1.051,45 kB → 1.051,71 kB (+266 bytes).** Ningún código del lector entra (ZXing, ayuda, imagen y cámara siguen en sus fragmentos). El aumento es (1) ~170 bytes del mapa de precarga de Vite: `lectorBucle` ahora comparte `lectorImagen` y `camara` con los otros fragmentos y Vite lista sus nombres en el bundle principal; y (2) ~100 bytes de cableado en `lector.ts` (`opciones`, `ayuda`, `alReflejo`, `enfocar`). Para crecer 0 habría que pasar todo el arranque de `crearLectorZxing` a un módulo dinámico, lo que añade un viaje de red antes de `getUserMedia`: no se hizo, queda a decisión del coordinator/reviewer (A8).

## T6 — Visor y mensajes (req. 11–15, A7; `designer`, luego `reviewer`)

- **Resultado:** `Escaner.tsx` con el marco derivado de `regionDeLectura` (lo que se ve es lo que se lee), avisos «Poca luz», «Reflejo» y pistas, botón de linterna destacado con poca luz (nunca automático), toque para enfocar, `role="status"`, 375 y 1440 px sin desborde ni tapar «Escribir código». El designer parte de docs/08 §7.1, puede rediseñarlo dentro de `web/` y **anota aquí lo que cambia respecto de docs/08 §7.1**.
- **Archivos probables:** `web/src/components/app/Escaner.tsx`, `Escaner.test.tsx`, `web/src/lib/regionLectura.ts` y su prueba (si no quedó ya en T4–T5).
- **Verificación:** `cd web && npm test -- Escaner`, `npm run lint`, `npm run typecheck`, `npm run build`; capturas a 375 y 1440 px.
- **Hecho (2026-12-05, designer; sin commit, pendiente de reviewer).**
  - **Archivos:** modificados `web/src/components/app/Escaner.tsx`, `Escaner.test.tsx`, `web/src/lib/regionLectura.ts` y `regionLectura.test.ts`. Sin tocar el motor, `lector.ts`, `web/src/test/lector.ts`, los tres puntos de uso, `package.json` ni `docs/`.
  - **Marco:** nueva función pura `marcoEnCaja(videoAncho, videoAlto, cajaAncho, cajaAlto)` en `regionLectura.ts`: lleva `regionDeLectura` de píxeles del video a fracciones 0–1 de la caja, con la escala y el recorte de `object-cover`. `Escaner` la recalcula con `loadedmetadata`, `resize` del video y un `ResizeObserver`, con las mismas medidas que usa el bucle (`videoWidth/Height`, `clientWidth/Height`). Con la definición actual de la región el resultado es siempre ancho completo y del 30 % al 70 % del alto; se deriva igualmente para que el marco siga a la región si cambia `ALTO_FRANJA` o la definición.
  - **Avisos:** un `role="status"` (`data-testid="aviso-lector"`) en la franja inferior del visor, alimentado por `opciones.ayuda`; vacío cuando no hay aviso. Los textos se repiten en `Escaner.tsx` (`AVISOS`) para no traer `lectorAyuda.ts` al bundle principal; una prueba los compara con `TEXTO_AYUDA`. Con aviso se oculta «Apunta al sticker / Se lee solo, sin tocar nada».
  - **Linterna:** con «Poca luz», cámara con linterna y linterna apagada, el botón pasa a variante `principal`, ancho completo y texto «Encender linterna» (`data-destacada="true"`). Nada la enciende sola. Al reintentar la cámara se limpian el aviso y el estado de linterna.
  - **Enfoque:** clic o toque en el visor llama a `lector.enfocar?.(x, y)` con 0–1 sobre la caja del `<video>` (recortado a 0–1) y muestra un anillo 800 ms; sin `enfocar`, antes de abrir o con la cámara caída no hace nada.
  - **Cambios respecto de docs/08 §7.1 (para T7):**
    1. El marco ya no es un recuadro fijo centrado (`h-36 w-64`): es la franja que se lee (ancho completo del visor, 40 % central del alto), con cuatro esquinas y la línea guía. Lo de arriba y lo de abajo se atenúa con `bg-ink/70`.
    2. «Poca luz» ya no es un texto fuera del visor junto a «Linterna»: los avisos van **dentro** del visor, bajo el marco, en una píldora (`bg-ink/85`; borde e icono de advertencia `warning-border` para «Poca luz» y «Reflejo», borde neutro e icono de información para las pistas) y sustituyen a «Apunta al sticker» mientras duran.
    3. Bajo «Poca luz» va una segunda línea que no está en la spec ni en docs/08: «Enciende la linterna» si la cámara la tiene y está apagada, «Acércate a una luz» si no la tiene. **Aceptado por el reviewer y por el coordinator (2026-12-05); T7 lo pasa a docs/08** (texto de interfaz nuevo, no regla de negocio).
    4. El botón de linterna, con «Poca luz», pasa de secundario a la derecha a principal cobalto de ancho completo con «Encender linterna»; encendida dice «Apagar linterna» (secundario) y el aviso pierde la segunda línea.
    5. Nuevo: toque para enfocar con anillo breve. Nuevos avisos «Reflejo: inclina el sticker» y las cuatro pistas.
    6. La insignia «Cámara activa» queda sobre la franja atenuada superior. «Verificados hoy» del boceto de §7.1 no existía en `Escaner` ni se añadió.
  - **Pruebas (2026-12-05):** `npm test -- Escaner regionLectura` 2 archivos / 37 pruebas; `npm test` 113 archivos pasan, 6 omitidos / 1964 pruebas pasan, 62 omitidas; `npm run lint` y `npm run typecheck` limpios; `npm run build` verde.
  - **Bundle principal: 1.051,71 kB → 1.055,23 kB (+3,52 kB; gzip 304,52 kB). No cumple «sin crecimiento».** `Escaner.tsx` vive en el bundle principal (lo importan las pantallas de forma estática), así que su interfaz nueva pesa ahí: unos 2,84 kB del visor (marco, avisos, enfoque, linterna) y 0,68 kB de `regionLectura.ts`, que pasó del fragmento `lectorBucle` al principal por compartirse (medido sustituyendo el import por una constante: 1.054,55 kB). Ningún código del motor entró: `lectorMotor` (ZXing), `lectorBucle`, `lectorImagen` y `camara` siguen en sus fragmentos y `lectorAyuda` no se importa (req. 17 se cumple en su letra). Para no crecer habría que cargar el visor con `React.lazy`, lo que cambia los tres puntos de uso y añade un viaje de red antes de la cámara: no se hizo. **Decisión: aceptado (ver nota de A8 en spec.md).**
  - **Navegador real (Chromium sin interfaz de Playwright, cámara simulada `--use-fake-device-for-media-stream`, 375×740 y 1440×900):** página de arnés temporal (borrada, no versionada) que monta el `Escaner` real con `crearLectorZxing` real dentro de `CountShell` (como `contar/Escanear`), de un `Panel` con `aspect-[4/3]` (como `contar/Escritorio`) y del `Dialogo` de `FormularioAlta` (`min-h-[280px]`). El aviso se forzó llamando a `opciones.ayuda` y la linterna con una función falsa (la cámara simulada no la expone); `T6-375-pista-real-4s` es la pista real del lector a los 5,5 s, sin forzar. Medido en los 13 casos: marco = región esperada (diferencia máxima 0,2 px, por el redondeo de `clientHeight`), desborde horizontal 0, «Escribir código» y el cierre del diálogo libres (`elementFromPoint`), consola sin errores ni avisos, sin peticiones fallidas, linterna sin llamadas hasta el clic (`[]` → `[true]`), toque en 25 %/50 % → `enfocar(0,248, 0,5)` y anillo retirado a los 900 ms, `animation-name: none` con `prefers-reduced-motion: reduce`.
  - **No verificado:** las pantallas reales con sesión y backend (se usó el arnés), teléfono real, linterna real, «Poca luz» y «Reflejo» producidos por el lector con una escena oscura o saturada (quedan para T8 y A9), lector de pantalla y contraste medido con herramienta (axe no está instalado).
  - **Capturas** (`specs/023-lector-camara/capturas/`, carpeta ignorada por git: `.gitignore` línea 68, no entran al commit): `T6-375-normal.png`, `T6-375-toque-enfoque.png`, `T6-375-poca-luz-linterna.png`, `T6-375-linterna-encendida.png`, `T6-375-poca-luz-sin-linterna.png`, `T6-375-reflejo.png`, `T6-375-pista.png`, `T6-375-pista-real-4s.png`, `T6-375-alta-dialogo-reflejo.png`, `T6-1440-normal.png`, `T6-1440-poca-luz-linterna.png`, `T6-1440-reflejo.png`, `T6-1440-pista.png`, `T6-1440-alta-dialogo-poca-luz.png`, `T6-1440-conteo-normal.png`.
  - **Deuda menor:** el toque para enfocar solo funciona con puntero (sin equivalente de teclado; es opcional y el enfoque continuo sigue activo); a 1440 px en `contar/Escanear` el visor ocupa 1104 px de ancho y el marco también (correcto respecto de lo que se lee, pero muy apaisado).
    - (a) No hay prueba de que el `ResizeObserver` real mueva el marco al cambiar `className` o el tamaño; solo se ejerció en el navegador del arnés.
    - (b) `Escaner.tsx` (~109-124) crea el `ResizeObserver` sin comprobar que exista (en jsdom hay polyfill de pruebas; los navegadores objetivo lo soportan).
    - (c) El toque para enfocar no tiene equivalente de teclado.
    - (d) A 1440 px el visor de `contar/Escanear` queda apaisado: observación de diseño para T7 o para el humano, no regresión.
  - **T7 debe pasar los 6 puntos de «Cambios respecto de docs/08 §7.1» a docs/08 §7.1.**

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
8. Observar si la exposición bajada por reflejo no se vuelve a subir (se reinicia al reabrir la cámara): comprobar si una escena que deja de reflejar queda subexpuesta y pasa a «Poca luz».
