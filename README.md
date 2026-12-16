# Koma — Plataforma SaaS de Restaurantes

Plataforma SaaS multi-restaurante para menú digital, pedidos por QR, gestión de mesas, cuentas, pagos, personal, cocina y reportes.

- **Identidad y logos:** colocar archivos de marca en `assets/koma/logos/`.
- **Backend:** Node.js + TypeScript + Express + PostgreSQL con RLS + `FORCE RLS` (`src/`, `migrations/`).
- **Documentación:** `docs/` y `AGENTS.md`.

## Cómo usarlo con OpenCode y NVIDIA Nemotron

1. Descarga y descomprime este paquete dentro de la carpeta raíz de un proyecto nuevo.
2. Abre esa carpeta como proyecto en OpenCode.
3. Configura Nemotron como modelo en OpenCode según el proveedor y endpoint que estés usando.
4. Inicia una conversación nueva con el agente.
5. Pega el contenido de `docs/00_PROMPT_INICIAL.md` o escribe:

   `Lee AGENTS.md y todos los archivos de docs. Ejecuta la fase de planeación siguiendo docs/00_PROMPT_INICIAL.md. No escribas código todavía. Entrega los resultados y las decisiones que debo aprobar.`

6. Revisa la propuesta. Pide correcciones y aprueba explícitamente arquitectura, alcance y stack antes de solicitar implementación.

## Archivos incluidos
- `AGENTS.md`: instrucciones persistentes para el agente.
- `docs/00_PROMPT_INICIAL.md`: prompt para iniciar planeación.
- `docs/01_VISION_Y_PRODUCTO.md`: visión y modelo de producto.
- `docs/02_REQUERIMIENTOS_FUNCIONALES.md`: funcionalidades iniciales.
- `docs/03_REGLAS_DE_NEGOCIO.md`: reglas y decisiones pendientes.
- `docs/04_ROLES_Y_PERMISOS.md`: matriz preliminar de roles.
- `docs/05_GLOSARIO.md`: términos del proyecto.

## Importante
Este paquete describe una base inicial de requisitos, no una especificación final. Revisa las decisiones pendientes con el agente. No compartas credenciales ni claves API en los documentos.
