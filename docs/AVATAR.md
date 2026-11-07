# Intérprete 3D y estudio de señas

## Qué hace

El avatar (VRM) firma saludos cuando la IA responde y puede **aprender señas nuevas grabadas con tu cámara**. Una seña grabada reemplaza al borrador predefinido de la misma glosa y se enlaza con el texto: una seña `BUENOS_DIAS` se firma cuando la respuesta contiene «buenos días».

## Flujo de trabajo (Estudio de señas)

1. Enciende la cámara en **Reconocer** (MediaPipe ya publica manos, postura y cara).
2. En la tarjeta del intérprete pulsa el icono del estudio (claqueta).
3. Escribe la glosa, opcionalmente un nombre para mostrar y un **código anónimo** de quien firma (nunca un nombre).
4. **Grabar**: cuenta atrás de 3 s y hasta 6 s de captura a 15 fotogramas por segundo. El avatar del estudio imita lo que se guardaría.
5. **Revisión**: recorta inicio y fin, mira avisos de calidad (manos poco visibles, brazos fuera de cuadro, seña demasiado corta) y previsualiza en el avatar.
6. Marca el **consentimiento** de la persona que firma y guarda: queda como **borrador**.
7. Un **administrador** registra la **validación**, con el nombre de la persona que firma LSBO y revisó la seña. Solo entonces la seña figura como «Validada por …».

Si al previsualizar el avatar usa la mano contraria a la tuya, activa «Invertir izquierda y derecha» y vuelve a grabar.

## Qué se guarda (y qué no)

- **Sí**: rotaciones de huesos (euler, radianes) y expresiones por fotograma, duración, glosa, código anónimo, quién la creó y, en su caso, quién la validó.
- **No**: video, imágenes ni landmarks crudos de la persona.
- Todo se guarda en la base SQLite local (`avatar_clips`, migración 3).

## Garantía de calidad (honestidad)

- Las señas **predefinidas** son borradores hechos a mano y las grabadas empiezan como borrador: ninguna se considera LSBO correcto hasta que una persona que firma LSBO la valide.
- La interfaz lo indica: la insignia del intérprete muestra «Borrador n/N» y solo pasa a «Validadas» cuando todas lo están.
- La calidad depende de la cámara, la luz y de que se vea el torso y las manos. El avatar actual es un maniquí: la expresión facial no se anima salvo parpadeo.

## API (resumen)

| Método y ruta | Rol mínimo | Descripción |
|---|---|---|
| `GET /api/avatar/clips` | cualquiera | Lista las señas con sus claves de animación |
| `POST /api/avatar/clips` | operator | Guarda un borrador (exige consentimiento y valida huesos, rangos y tamaño) |
| `POST /api/avatar/clips/{id}/validate` | admin | Marca como validada (nombre de quien valida, nota opcional) |
| `DELETE /api/avatar/clips/{id}` | admin | Elimina la seña |

Las acciones quedan en la bitácora de auditoría (`avatar_clip_create`, `avatar_clip_validate`, `avatar_clip_delete`).

## Para desarrolladores

- `src/avatar/solver.js`: landmarks → rotaciones (Kalidokit). Aquí vive `RIG_AXIS_SIGN` si un modelo gira al revés.
- `src/avatar/recording.js`: remuestreo, suavizado, recorte y análisis de calidad (puro, con pruebas).
- `src/avatar/clips/index.js`: biblioteca viva (`registerClips`) y mapeo texto → glosas.
- Sin cámara, en desarrollo se pueden inyectar fotogramas sintéticos con `window.__avatarBus.inject(frame)`.
