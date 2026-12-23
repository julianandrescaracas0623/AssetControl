# Spec 030 — Copias de seguridad automáticas

**Estado:** implementada en `feat/copias-seguridad` (2026-12-23), por pedido del humano: automáticas y con su pantalla en Ajustes.

## Problema

El único respaldo era manual (docs/09 §8.1): `pg_dump` desde la PC del operador. El plan Free de Supabase no garantiza copias. Si nadie se acuerda, no hay respaldo.

## Decisiones

- **D1. La hace la propia aplicación, por empresa.** El contenedor no tiene `pg_dump` ni `cron`, y el rol de la aplicación solo ve una empresa a la vez (RLS). El respaldo completo de §8.1 se mantiene para el operador.
- **D2. Cuándo.** Diaria por defecto, sin configurar nada. Cada proceso revisa cada 10 minutos las empresas que ha visto usar la aplicación y hace la copia al cambiar el día en Colombia. Si se reinició de noche, sale con el primer uso. Un candado en la base evita que dos procesos la repitan.
- **D3. Qué lleva.** Un ZIP con todas las tablas de la empresa en JSON, un Excel con la lista de activos y la huella `sha256` de cada archivo. Todas las tablas salen de la misma foto de la base. **No lleva** contraseñas, sesiones, enlaces ni los archivos de las fotos.
- **D4. Dónde queda.** Por defecto, en el almacenamiento de las fotos: protege de un borrado o un error, **no** de perder la cuenta de Supabase. Con las cinco `COPIAS_S3_*` va a otro proveedor. La pantalla lo dice y recomienda descargar una mientras no esté aparte.
- **D5. Cuántas.** Se conservan las últimas 30 automáticas (de 7 a 90) y las 20 últimas hechas a mano. La vencida se borra después de confirmar la nueva. Nadie puede borrar copias desde la pantalla.
- **D6. Restaurar es del operador:** `flask restaurar-copia archivo.zip` en una base nueva y vacía. Es todo o nada. Cada persona entra después con «Olvidé mi contraseña». No hay botón de restaurar: reemplazaría los datos vivos con un clic.
- **D7. Solo admin:** la copia lleva precios y correos.

## Requisitos

1. `GET /copias`, `POST /copias`, `PUT /copias/configuracion` y `GET /copias/{id}/archivo`.
2. Al descargar, el archivo se compara con su huella; si falta o está dañado responde `503 copia_danada`.
3. La pantalla avisa si la última copia es más vieja de lo que pide la frecuencia más un día.
4. Toda tabla de empresa está en la copia o en la lista de excluidas; una prueba lo exige.
5. Una prueba restaura una copia con un conteo cerrado y compara todas las filas con las originales.

Migración `0037_copias` (tablas `copia_config` y `copia_seguridad`).

## Límites conocidos

- Si el servidor se reinicia de noche y nadie vuelve a entrar, los cambios de ese último día quedan sin copiar hasta el siguiente uso.
- Los archivos de las fotos no tienen copia automática (docs/09 §8.5).
- Falta ensayar la restauración contra un proyecto de Supabase.
