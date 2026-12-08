# ADR-006: Correo de usuario global: una persona, un correo por empresa

> **Borrador** de la spec 026, aceptado por el humano el 2026-12-07 (Q2 de `spec.md`); aún no está en `docs/adr/`: lo copia T6 con autorización explícita del humano. Número 006 porque ADR-005 («Identidad de plataforma y acceso multi-tenant por funciones acotadas») está reservado por la spec 017 y sigue sin escribir.

- **Estado:** Aceptado (humano, 2026-12-07); se copia a docs/adr/ en T6
- **Fecha:** 2026-12-07

## Contexto

- `usuario` es global (no pertenece a un tenant) y `usuario.email` es **único** en todo AssetControl (`docs/03-modelo-datos.md:48`). Una persona entra a una empresa por su `membresia`.
- Reglas ya decididas que dependen de eso: con varias membresías activas el login **falla cerrado** (Q6 de la spec 002); aceptar una invitación con un correo que ya tiene cuenta da el mismo `invitacion_invalida` que un enlace vencido (Q16); la recuperación de contraseña de la 014 no sirve con dos membresías activas ni con ninguna (D1/D2 de `specs/014-recuperar-contrasena/plan.md`); la consola de la 017 permite reactivar una membresía aunque haya otra activa en otra empresa, y entonces el login falla cerrado (D6 de `specs/017-consola-plataforma/tasks.md`).
- Riesgo H-2 (`security-reviewer`, spec 002, T9): quien crea una invitación puede deducir si un correo ya tiene cuenta (al aceptar, `400` solo si existe), y un admin de la empresa A puede aceptar su propia invitación para un correo libre y ocuparlo, de modo que B ya no podrá invitarlo. Con una sola empresa cliente el riesgo es bajo; se pidió registrarlo antes de un segundo tenant.
- La spec 026 envía la invitación por correo: el dueño de un correo con cuenta en otra empresa recibirá invitaciones que no puede aceptar.

## Decisión

El correo de una cuenta sigue siendo **único y global**. Regla de uso: **una persona, un correo por empresa**; quien necesite entrar a otra empresa lo hace con otro correo. Las invitaciones a un correo que ya tiene cuenta se crean y se envían igual (sin oráculo de existencia) y su aceptación falla con el error genérico. **Se revisa antes de incorporar un segundo cliente.**

## Alternativas consideradas

- **B. Correo único por empresa (usuario por tenant).** Cada empresa tendría sus propias cuentas y el mismo correo podría repetirse. Elimina H-2 entre empresas, pero rehace el login (¿qué empresa?), la recuperación de la 014, las funciones `acceso.*` y la consola de la 017. Demasiado para el MVP con un cliente.
- **C. Una cuenta con varias membresías activas y selector de empresa al entrar.** Es el modelo natural multiempresa, pero cambia Q6, la forma del token (un tenant por token), la recuperación (D1/D2 de la 014) y la reactivación de la 017 (D6). Queda como candidata cuando haya un segundo cliente.

## Consecuencias

- Sin cambios de esquema ni de las reglas Q6/Q16; la 026 solo añade el envío por correo y una nota fija en el mensaje.
- Se mantiene el riesgo H-2 (oráculo al aceptar y «ocupar» un correo libre) mientras haya un solo cliente; el límite de invitaciones de la 026 lo acota.
- Una persona que trabaje para dos empresas cliente necesitará dos correos.
- Disparador de revisión: antes de dar de alta un segundo tenant real, decidir entre mantener esta regla, B o C, y revisar D1/D2 de la 014 y D6 de la 017.
