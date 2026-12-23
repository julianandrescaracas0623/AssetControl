# Spec 023 — Lector de stickers por cámara: más lecturas, con poca y mucha luz

**Estado:** aprobada por el humano (G1–G3) el 2026-12-04. Mejora de la 004 T8 (R9). Solo `web/`: sin migraciones, sin SQL, sin auth, sin roles, sin cambios en el contrato de la API y sin dependencias nuevas (ver «Decisión diferida: `zxing-wasm`» en `plan.md`).

**Origen.** El humano (2026-12-04) pidió «mejorar al máximo el rendimiento del lector de stickers por cámara»: hoy muchas veces no reconoce el sticker al pasar la cámara y falla con mucha o poca luz. Ya hecho aparte, fuera de esta spec: el alta rechaza lecturas que no cumplen Q1 (c177e74).

## Problema

Diagnóstico verificado en `web/src/lib/lector.ts` y `web/src/components/app/Escaner.tsx` (usados en `FormularioAlta.tsx`, `contar/Escanear.tsx` y `contar/Escritorio.tsx`):

1. **Poca resolución.** `getUserMedia` solo pide `facingMode: environment`; muchos teléfonos entregan ~640×480 y la barra de un sticker pequeño queda con pocos píxeles por módulo.
2. **Cámara sin ayudas.** No se piden enfoque, exposición ni balance de blancos continuos, ni zoom. Para la luz solo hay linterna manual, y solo si ZXing la expone (`switchTorch`).
3. **Decodificación costosa y sin foco.** `@zxing/browser` 0.2.1 / `@zxing/library` 0.23.0 decodifica en JavaScript, en el hilo principal, el cuadro completo cada 120 ms con `TRY_HARDER`. El marco de 256×144 px de `Escaner.tsx` es solo decorativo: no recorta lo que se lee.
4. **Sin preprocesado.** No hay grises propios, estiramiento de contraste, inversión ni segundo umbral.
5. **Sin ayuda al usuario.** Si no lee, la pantalla no dice nada (poca luz, reflejo, distancia).

## Usuarios

- **Contador y admin**, en el teléfono, apuntando a stickers de código de barras (conteo `/contar/escanear` y alta). Android con Chrome y iPhone con Safari (P4, abierta).
- **Admin**, en el computador con cámara web: el mismo visor en el diálogo del alta (`FormularioAlta.tsx`) y en el conteo de escritorio (`contar/Escritorio.tsx`).

## Alcance

### Incluye

- **Captura:** resolución ideal 1920×1080 a 30 fps; enfoque, exposición y balance de blancos continuos y zoom moderado, solo si la cámara los soporta.
- **Motor:** `BarcodeDetector` nativo cuando el navegador lo ofrezca (Chrome en Android), con ZXing como respaldo (iPhone Safari no lo tiene); el respaldo se mejora con preprocesado.
- **Bucle de lectura propio:** región de lectura (franja central ancha), sin acumular intentos, pausado con la pestaña oculta.
- **Preprocesado (respaldo ZXing):** grises, estiramiento de contraste y normal e invertido (sin alternar binarizadores).
- **Luz y ayuda:** medir luminancia y saturación por cuadro; ofrecer la linterna con poca luz; avisar del reflejo; pista rotativa tras 4 s sin lectura; tocar el visor intenta enfocar.
- **Visor y mensajes** en `Escaner.tsx` (rol `designer`): el marco refleja la región que de verdad se lee.
- **Banco de imágenes sintéticas** (borrosas, oscuras, sobreexpuestas, inclinadas, con reflejo, sin código) para medir la tasa de lectura antes y después, y una **guía de prueba humana** en teléfonos reales.
- **Docs:** riesgo de docs/02, §7.1 de docs/08 y una recomendación de sticker en la nota de P9 (no vinculante).

### No incluye

- Cambiar Q1, el formato del `codigo` o la normalización (`normalizarCodigo`); validar el formato de lo leído (lo hace el alta, c177e74).
- Decidir P9 (formato, tamaño y numeración de los stickers) ni suponer el de los stickers reales. La recomendación de la nota de P9 «no es vinculante».
- Leer QR u otros códigos 2D: P9 decidió código de barras (2026-11-11). No se añaden formatos a los seis actuales (Code 128, Code 39, EAN-13, EAN-8, UPC-A, ITF).
- Web Workers, WASM u otras capas. `zxing-wasm` solo queda como decisión diferida con criterio de activación; activarlo exige `/sdd-change` aprobado (no es permiso de esta spec).
- Backend, contrato `openapi.yaml`, base de datos, roles, tenant.
- Guardar, subir o registrar imágenes o cuadros de la cámara.
- Modo offline, pistola lectora USB (spec 015, no cambia), cambios a «Escribir código».
- Cambiar la API pública de `Escaner` (`onLectura`, `crearLector`, `className`) o los cuatro fallos de cámara (`denegada`, `sin_camara`, `inseguro`, `error`).

## Requisitos (EARS)

### Captura

1. Cuando se abre el escáner, el sistema debe pedir la cámara trasera con resolución ideal 1920×1080 y 30 fps como valores `ideal` (nunca `exact`), y aceptar lo que el navegador entregue sin fallar por no obtener esa resolución.
2. Cuando la pista de video expone `getCapabilities()`, el sistema debe aplicar solo lo que la cámara soporte: enfoque continuo, exposición continua, balance de blancos continuo y un zoom moderado (constante `ZOOM_INICIAL`, calibrada en la prueba humana y nunca por encima del máximo de la cámara).
3. Si `applyConstraints` rechaza una opción, o la cámara no expone `getCapabilities`, el sistema debe seguir con la configuración que ya tenía, sin error ni aviso al usuario.

### Motor y bucle

4. Cuando el navegador tenga `BarcodeDetector` y `getSupportedFormats()` incluya Code 128, el sistema debe usarlo como motor principal limitado a los formatos soportados de la lista de seis; si no existe, o falla 3 veces seguidas, debe usar ZXing. La elección es por característica, nunca por el nombre del navegador.
5. Mientras la cámara está activa, el sistema debe analizar un cuadro a la vez: si un intento tarda más que el intervalo, el siguiente se toma del cuadro más reciente, sin acumular cuadros pendientes. Debe usar `requestVideoFrameCallback` si existe y, si no, un temporizador de 120 ms.
6. El sistema debe leer primero la región de lectura (franja central ancha del cuadro) y, cada cuarto intento, el cuadro completo y girado 90° (stickers en vertical).
7. Con ZXing como motor, el sistema debe convertir el cuadro a grises, estirar el contraste y alternar entre normal e invertido (2 intentos por cuadro), sin alternar binarizadores (en 1D `HybridBinarizer` y `GlobalHistogramBinarizer` dan las mismas filas; medido en T3) y sin repetir el mismo intento sobre el mismo cuadro.
8. Con ZXing como motor, el sistema debe exigir dos lecturas idénticas consecutivas (en cuadros distintos, dentro de una ventana corta, 1,5 s) antes de entregar cualquier lectura, de cualquier formato. Con `BarcodeDetector` nativo, debe entregar a la primera salvo que el formato sea Code 39 o ITF (sin dígito verificador), que también exigen dos lecturas idénticas. EAN-8 exige tres lecturas idénticas seguidas en cuadros distintos dentro de 2 s, con cualquiera de los dos motores (decisión del humano 2026-12-04).
9. Cuando hay una lectura válida, el sistema debe entregar a `onLectura` el texto tal como se leyó (sin normalizar ni validar Q1), conservando el antirrebote de 1 s de `Escaner` y la vibración corta.
10. Mientras `document.hidden` sea verdadero, el sistema debe pausar el análisis y reanudarlo al volver; y al salir de la pantalla debe apagar la cámara y cancelar el bucle (como hoy).

### Luz y ayuda

11. Cuando la luminancia media de la región de lectura quede por debajo del umbral de poca luz durante 1 s, el sistema debe avisar «Poca luz» y, si la cámara expone la linterna, ofrecer el botón de linterna de forma destacada. La linterna nunca se enciende sola.
12. Cuando una fracción de píxeles saturados de la región supere el umbral de reflejo durante 1 s, el sistema debe avisar «Reflejo: inclina el sticker» y, si la cámara lo permite y el lector no ha leído con éxito en los últimos ~2 s (constante exportada, ajustable en A9), bajar la compensación de exposición. La bajada es reversible: cuando el aviso de reflejo se va (con la histéresis existente) y al detener el lector, el sistema debe restaurar la compensación de exposición original. (Matizado el 2026-12-05, ver «Cambios de alcance».)
13. Cuando pasen 4 s con la cámara activa sin ninguna lectura, el sistema debe mostrar una pista que rota cada 4 s entre «Acerca el sticker», «Aleja un poco el sticker», «Inclínalo para evitar el reflejo» y «Mantén el teléfono quieto»; la pista desaparece al leer y la causa más específica (poca luz, reflejo) tiene prioridad.
14. Cuando el usuario toca el visor, el sistema debe intentar enfocar en ese punto de forma opcional y sin error si la cámara no lo soporta.
15. El sistema debe anunciar los avisos con `role="status"` y no debe tapar ni deshabilitar «Escribir código» ni «Reintentar la cámara».

### Privacidad y recursos

16. El sistema no debe enviar, guardar ni registrar en logs ningún cuadro ni imagen de la cámara; solo el texto leído sale del lector.
17. El código del lector (incluido ZXing) debe seguir cargándose por import dinámico al abrir el escáner; el bundle principal no debe incorporarlo.

## Criterios de aceptación

Las cifras de los criterios con banco se fijan en T1 (línea base) y se confirman en T3–T4; los umbrales técnicos (luz, reflejo, `ZOOM_INICIAL`) son valores iniciales que se ajustan con el banco y la prueba humana.

1. **A1 Banco, no regresión.** El banco (T1) mide la tasa de lectura por condición con el lector actual. Después de T4, ninguna condición baja respecto de esa línea base.
2. **A2 Banco, mejora.** Con el motor ZXing de respaldo (la ruta del iPhone, la más débil): tasa ≥ 90 % en condiciones moderadas (borrosidad leve, poca luz moderada, sobreexposición moderada, inclinación ≤ 10°) y, en el conjunto de todas las condiciones, mejora de al menos 15 puntos porcentuales sobre la línea base. Si no se alcanza, no se cierra la spec: se aplica el criterio de `zxing-wasm` del plan.
3. **A3 Falsos positivos.** En cuadros sin código (ruido, texto, vacíos) el banco da 0 lecturas en todo el conjunto.
4. **A4 Captura.** Con pistas simuladas: se piden las restricciones del req. 1; solo se aplican las capacidades expuestas; si `applyConstraints` rechaza, la lectura sigue (pruebas unitarias).
5. **A5 Motor.** Con `BarcodeDetector` simulado se usa y se cae a ZXing tras 3 fallos; sin `BarcodeDetector` se usa ZXing; con ZXing toda lectura (cualquier formato) pide 2 lecturas iguales consecutivas en cuadros distintos dentro de 1,5 s, y con `BarcodeDetector` solo Code 39 e ITF las piden; una lectura única o fuera de la ventana no se entrega; ninguna lectura se entrega dos veces por el mismo cuadro. EAN-8 exige tres lecturas, con los dos motores (decisión del humano 2026-12-04). Límite conocido aceptado por el humano el 2026-12-05 (se mantiene EAN-8): en el banco, `inclinada_10`#23250 (960×540, Code 128 leído como EAN-8 «51729011» en todos los cuadros) se entrega igual; el criterio del banco pasa a «0 erróneas salvo la conocida».
6. **A6 Luz y ayuda.** Con cuadros sintéticos oscuros y saturados aparecen «Poca luz» y «Reflejo»; tras 4 s sin lectura aparece la pista y desaparece al leer; la linterna nunca se activa sin pulsar. Con reflejo y lectura simultáneos no se baja la exposición; al irse el reflejo la exposición vuelve a su valor original; al detener el lector se restaura (pruebas unitarias, T9).
7. **A7 Visor.** El designer verifica a 375 y 1440 px, en navegador real, que el marco coincide con la región leída, que los avisos no tapan «Escribir código» y que la consola queda limpia.
8. **A8 Compatibilidad.** Las pruebas existentes de `Escaner`, `lector`, el flujo de conteo y el diálogo del alta siguen verdes sin cambios en la API de `Escaner`; `npm test`, `lint`, `typecheck` y `build` en verde; el bundle principal no crece.

  Nota (T5, 2026-12-05): el bundle principal creció +266 B (1.051,45 → 1.051,71 kB) por el mapa de precarga de Vite y el cableado de `lector.ts`. Ningún módulo del lector está en él (req. 17 se cumple). Aceptado por el reviewer el 2026-12-05.

  Nota (T6, 2026-12-05): tras la T6 el bundle principal creció además +3,52 kB (1.051,71 → 1.055,23 kB) por la interfaz nueva de `Escaner.tsx` (importado de forma estática, requisito de req. 11–15 y A7) y por `regionLectura.ts`, compartido por el visor y el bucle. Ningún código del motor, ZXing, `lectorBucle`, `lectorImagen`, `camara` ni `lectorAyuda` está en él (req. 17 se cumple). Aceptado por el reviewer el 2026-12-05; cargar el visor con `React.lazy` cambiaría tres pantallas y añadiría un viaje de red antes de la cámara.
9. **A9 Prueba humana (pendiente del humano).** Guía en `tasks.md`: Android con Chrome e iPhone con Safari, luz baja y alta; mejora comparable con la línea de la 004 A6. Cierra la spec pero no bloquea la fusión de T1–T8.

«Al 100 %» no es verificable: la spec promete la tasa del banco, la ausencia de falsos positivos y la guía de prueba humana, no una lectura perfecta con cualquier sticker.

## Reglas de dominio

- Esta spec no toca dominio. Q1 y el `codigo` no cambian; el lector entrega texto crudo y el alta/resolución lo normaliza y valida (004 R2, c177e74).
- El `serial` no es un código de sticker: el lector solo sirve para el `codigo` del activo.
- Cero digitación innecesaria (constitución, 7): cada mejora busca evitar que el usuario teclee el código; «Escribir código» queda como respaldo.
- Formato de los stickers: P9 sigue abierta (stickers reales: mezcla/desconocidos). El lector soporta los seis formatos actuales y no supone ninguno.

## Riesgos

- **iPhone sin `BarcodeDetector`.** Safari no lo ofrece hasta donde se ha verificado: el respaldo ZXing decide la calidad en iPhone. Por eso A2 se mide sobre ZXing.
- **Permisos y HTTPS.** Sin HTTPS no hay `getUserMedia`; la denegación persistente se explica como hoy (los fallos no cambian).
- **Batería y CPU.** 1080p a 30 fps más decodificación JS calienta el teléfono; se mitiga con un cuadro a la vez, región de lectura, pausa con la pestaña oculta y apagado al salir. Si en la prueba humana el hilo principal se traba, se evalúa un Worker en otra spec.
- **Capacidades por teléfono.** Enfoque, exposición, zoom y linterna varían; todo es opcional y silencioso si falta.
- **`torch` experimental.** No es estándar en todos los navegadores; solo se ofrece cuando `getCapabilities().torch` lo dice, y su fallo no interrumpe la lectura.
- **Falsos positivos al preprocesar.** Más intentos (invertido, contraste estirado) pueden leer basura incluso con verificador válido: T3 midió un Code 128 leído como texto basura y un EAN-13 leído como EAN-8 «96365878» (que pasaría Q1), además del EAN-8 «51729011» de T1. Mitigado con la doble lectura de toda lectura de ZXing (EAN-8 exige tres; req. 8), A3 y la meta de 0 erróneas en el banco salvo la conocida (`inclinada_10`#23250, EAN-8 «51729011»; A5).
- **Banco sintético ≠ cámara real.** El banco detecta regresiones y compara estrategias, pero no sustituye la prueba con teléfonos (A9).
- **Marco decorativo vs. región real.** Si el marco no coincide con lo que se lee, el usuario apunta mal; lo resuelve T6 con una función compartida.

## Cambios de alcance

- **2026-12-05 — Req. 12 matizado y T9 (correcciones tras la T8).** Motivo: en la T8 un sticker mate blanco bien iluminado dio 9,2 % de píxeles ≥ 250 y disparó «Reflejo» aunque se leía a la primera; en una cámara con `exposureCompensation`, la bajada de exposición nunca se restauraba y provocaba «Poca luz» después (decisión 3 de T5, ahora revocada). Decisión del coordinator a partir de la recomendación del reviewer: (a) no bajar la exposición mientras haya una lectura exitosa reciente (~2 s); (b) bajada reversible con `restaurar()`. El texto del aviso y los umbrales (`UMBRAL_SATURADO` 250, `UMBRAL_REFLEJO` 6 %) no cambian; se calibran en A9. T9 también agrupa tres correcciones sin cambio de requisitos: vibración solo con activación del usuario (`Escaner.tsx`, de la spec 004), apagado del flujo si falla un import dinámico (deuda (b) de T4) y estabilizar el fallo intermitente de `npm test`. Sin cambios de dominio, esquema, auth, roles, precios ni dependencias. La spec sigue sin cerrarse: A2 no alcanzado y A9 pendiente del humano.

- **2026-12-06 — A2 se cierra como «no cumplido, documentado».** Decisión del humano. El banco sintético es solo referencia (total 54 % → 62 %; moderadas 90 %, con `sobreexpuesta_2` 83 % e `inclinada_10` 67 %), así que el criterio «si no se alcanza, se aplica `zxing-wasm`» de A2 se sustituye por esto: decide la prueba humana A9 con teléfonos reales. Si el iPhone lee menos de 8 de 10 con luz normal, se abre un `/sdd-change` para `zxing-wasm`. No hay más tareas de optimización antes de A9. Sin cambios de dominio, esquema, auth, roles, precios ni dependencias. La spec sigue abierta hasta A9.

## Preguntas abiertas

Ninguna de producto, dominio ni precios impide aprobar G1–G3.

- P4 y P9 (docs/05) siguen abiertas; esta spec no las decide. La nota de P9 solo gana una **recomendación no vinculante** de sticker (Code 128, ancho mínimo, zona de silencio, acabado mate).
- Decisiones de diseño tomadas por el planner, revisables por el designer sin pedir permiso (se anotan en T6): la linterna se ofrece, no se enciende sola; el zoom inicial es moderado y fijo; las pistas rotan cada 4 s.
- Nota (no bloqueante): lectura de QR u otro 2D queda fuera. Si el humano la quisiera, sería una spec aparte y un cambio de P9.
