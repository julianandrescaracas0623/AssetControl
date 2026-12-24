# Spec 028 — Depreciación de referencia, configurable

**Estado:** implementada en `feat/depreciacion` (2026-12-22), por pedido del humano. Cambia el alcance: la depreciación estaba fuera del MVP (docs/01).

## Decisiones

- **D1. Configurable por categoría.** Cada categoría tiene una vida útil en años (1 a 50) o ninguna. Sin ninguna configurada, la depreciación no aparece en ninguna parte.
- **D2. Excepción por activo.** Un activo puede tener su propia vida útil; gana a la de su categoría.
- **D3. Línea recta, por meses completos**, desde la fecha de compra, sin valor de rescate y nunca bajo cero. `valor_hoy = precio × meses que faltan / meses de vida`.
- **D4. Es una referencia para la clínica, no la contabilidad oficial.** No trae valores por defecto: los define la clínica con su contador. No calcula impuestos ni la regla de menor cuantía.
- **D5. No toca los informes de conteo.** Siguen a precio de compra y congelados al cierre (ADR-003).

## Requisitos

1. Solo el admin configura y ve los valores (P13: del valor de hoy se deduce el precio).
2. La ficha muestra «Valor hoy» y la vida útil, con su origen. Si falta la fecha o el precio, lo dice en lugar de calcular.
3. El Excel de activos agrega «Vida útil (años)» y «Valor hoy», con su total, solo si algún activo exportado tiene vida útil. Los dados de baja no suman.
4. Cambiar la vida útil de un activo queda en su historial.

## Migración `0036_vida_util`

Agrega `vida_util_anios` a `categoria` y `activo`. **Se aplica antes de desplegar** (docs/09): sin la columna, la aplicación nueva no puede leer activos. Agregarla con la versión anterior en marcha no la afecta. En `develop` existe `0035_limite_tasa_invitar`, que también sigue a 0034: al unir las ramas hay que encadenar una a la otra.

## No incluye

Valor de rescate, otros métodos, asientos contables ni cambio masivo de fechas de compra.
