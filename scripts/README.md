# Scripts del repositorio

Utilidades versionadas que no dependen de la máquina de cada quien.

## `setup-hooks.sh`

Instala los hooks de Git desde `scripts/hooks/` en `.git/hooks/`.

```sh
sh scripts/setup-hooks.sh
```

Se corre una vez por clon. No borra hooks ajenos: sobrescribe solo `pre-commit` y `commit-msg`.

## `check-attribution.sh`

Falla si un commit del rango trae atribución de un asistente (Claude, Cursor, OpenCode, Copilot, Codex).

```sh
sh scripts/check-attribution.sh origin/main..HEAD
```

Sin argumento revisa el último commit. El CI lo corre sobre el rango del PR.

## `comprobar-respaldo.psql`

Comprobación de solo lectura (transacción `READ ONLY` con `ROLLBACK`) de una base antes de respaldarla y después de restaurarla: filas y huella por tabla, totales congelados, secuencias, RLS, restricciones, disparadores y rol de la aplicación. Se corre con el rol migrador en el origen y en el destino y se comparan las salidas. Uso y comandos en `docs/09-despliegue.md` §8.

## `hooks/`

- `pre-commit`: bloquea publicar los archivos locales del arnés (`.claude/`, `.cursor/`, `.opencode/`, `AGENTS.md`, `CLAUDE.md`, `MEMORY.md`, `opencode.jsonc`).
- `commit-msg`: elimina la atribución de IA del mensaje antes de crear el commit.

Los hooks locales de `.git/hooks/` no viajan con el repositorio. Estas copias sí.
