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
  - **Hallazgo 2, lecturas erróneas:** el contraste corrige el falso EAN-8 «51729011» de T1 (`inclinada_10`#23249, ahora se lee bien), pero aparecen **dos nuevas en `modulo_1.2`** (960×540): Code 128 «BDC-0001234» leído como **Code 128 «E/4"00-"2!.»** (con checksum válido; lo produce el contraste, intento normal) y EAN-13 «7701234567897» leído como **EAN-8 «96365878»** (lo produce el intento invertido). Sin código: 0 lecturas en los 36 cuadros con todas las estrategias (A3 se mantiene). Para T4: la regla de doble lectura del req. 8 solo cubre Code 39 e ITF; aquí fallan Code 128 y EAN-8, así que conviene que T4 la aplique a toda lectura del motor ZXing (o al menos a EAN-8) y valorar quitar EAN-8 de los formatos; decisión de T4 / `/sdd-change`.
  - **A2 sobre ZXing (respaldo JS): no se alcanza.** Moderadas: 90 % en conjunto (108/120, justo en el límite), pero por condición `sobreexpuesta_2` queda en 83 % y `inclinada_10` en 67 %. Total: +6,7 puntos (54 % → 61 %), lejos de los +15 pedidos. Lo que falta está en condiciones que el preprocesado de un solo cuadro no arregla (inclinación, borrosidad fuerte, reflejo fuerte, módulo pequeño, combinada); la franja central y el giro de T4 no se miden con este banco (cuadro completo). La decisión sobre `zxing-wasm` se toma al cerrar T4 (plan §3).
  - **Tiempo vigente (2026-12-04, corrida sola):** `npm run banco` tarda **~4 min** (234,8 s de decodificación, 239 s en total), por debajo de la meta de ~5 min. Cada intento se decodifica solo si alguna estrategia llega a él: crudo/normal 516 cuadros, ~106 ms; crudo/invertido 256, ~181 ms; contraste/normal 516, ~117 ms; contraste/invertido 247, ~209 ms. Secuencia vigente en el motor (suma hasta la primera lectura, Node en el computador de desarrollo): media 217 ms, p50 60 ms, p95 568 ms, máx 713 ms; 1,48 intentos de media. Informativo (plan §5): sin umbral en CI.
  - **Tiempo de la medida original (4 intentos, ya no vigente):** `npm run banco` pasaba de ~75 s (T1, 1 intento) a **~10,6 min** con 8 intentos por cuadro (corrida sola: 632 s de decodificación, 639 s en total; con la suite en paralelo, 745 s; mismas cifras en las dos corridas). Supera los 3–4 min; como híbrido = global en 1D, el banco podría medir solo 4 intentos y bajar a ~5 min (no se hizo para no ocultar la medida de los binarizadores; se decide con el `/sdd-change` del hallazgo 1). Secuencia en el motor (suma de intentos hasta la primera lectura, por cuadro de 640×360 o 960×540, Node en el computador de desarrollo): media 417 ms, p50 66 ms, p95 1,12 s, máx 1,24 s; 2,39 intentos de media. Por intento: crudo/normal ~105 ms, contraste/normal ~116 ms, contraste/invertido ~200 ms. Informativo (plan §5): sin umbral en CI; en un teléfono será más lento y T4 recorta a la franja central.
  - **Umbrales:** `MEDIDO_T3` (n/24) y `UMBRALES = MEDIDO_T3 − 0,05`; el total, 291/480 − 0,05. `npm test` comprueba que ninguna condición de `MEDIDO_T3` baja de `LINEA_BASE`; el banco comprueba umbral, línea base, A3 y que el lector de T1 sigue dando su línea base.
  - **En `npm test`** (rápidas, ~4 s): las 26 de `lectorImagen` y en `lectorBanco` el generador, umbrales y A1, la forma de la secuencia, los 4 códigos en condición normal al primer intento, un invertido que la secuencia lee y T1 no, la igualdad de binarizadores en 1D y 0 lecturas en 3 cuadros sin código.

## T4 — Motor, bucle y confirmación (req. 4–10, A2, A3, A5)

- **Resultado:** `lib/lectorMotor.ts` (`BarcodeDetector` con caída a ZXing tras 3 fallos; ZXing con contraste estirado y 2 intentos por cuadro, normal e invertido, sin binarizadores; doble lectura: con ZXing toda lectura exige 2 idénticas consecutivas en cuadros distintos dentro de 1,5 s, con `BarcodeDetector` solo Code 39 e ITF) y bucle en `lector.ts` (`requestVideoFrameCallback` o 120 ms, un intento a la vez, franja central y cada cuarto intento cuadro completo girado, pausa con `document.hidden`, apagado). Se decide aquí la **decisión diferida de `zxing-wasm`**: anotar en esta tarea si A2 se alcanzó y, si no, abrir `/sdd-change`.
- **Archivos probables:** `web/src/lib/lectorMotor.ts`, `lectorMotor.test.ts`, `lector.ts`, `lector.test.ts`, `banco/umbrales.ts`.
- **Verificación:** `npm test -- lectorMotor lector lectorBanco`. A1 (ninguna condición baja), A2 y A3 deben pasar en el banco.
- **Pruebas y banco:** `lectorMotor.test.ts` incluye una aserción que protege contra los falsos positivos medidos: el EAN-8 «51729011» (T1, `inclinada_10`#23249) y el Code 128 «E/4"00-"2!.» y el EAN-8 «96365878» (T3, `modulo_1.2`, 960×540) no se entregan con una sola lectura ni con dos lecturas distintas o fuera de la ventana de 1,5 s. El banco mide las lecturas erróneas con la doble lectura aplicada; meta: 0 erróneas. Debe bajar a unos 5 min; `npm run banco` no corre en CI.
- **Nota abierta (no decidida):** si aun con la doble lectura el banco muestra erróneas con EAN-8, valorar quitar EAN-8 de los formatos; sería decisión del humano porque P9 sigue abierta.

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
