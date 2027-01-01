# Marie CETYS

A Spanish-language PIENSE II study site with tutor-led lessons, exam-style exercises, and spaced review.

The default plan includes sixty minutes per day from Monday through Friday. The lesson material is open for optional practice at any time.

## Uso

- Abre **Hoy** para ver el plan del día: repaso, lección y miniexamen. Pulsa **Iniciar clase** para medir el tiempo o **Estudiar sin cronómetro** para entrar sin él. Si hay repaso pendiente, la app lo abre primero. Puedes entregarlo o elegir **Pasar a la clase**.
- Cada lección va por pasos, uno por regla. En cada paso lee la explicación, termina el ejemplo, resuelve **Practica con ayuda** (con pista y segundo intento) y después **Ahora sin ayuda**. Si fallas, pulsa **Resolver otra**. La lección abre en la primera regla sin practicar. **Leer toda la explicación** muestra todas las reglas juntas.
- El último paso es el **Miniexamen** de 10 preguntas. Solo cuenta la primera respuesta de cada pregunta. Cada error muestra la explicación. El resultado enlaza cada regla que falló con un ejercicio nuevo y la marca como **Corregida** cuando se resuelve sin ayuda. Sin cronómetro, pulsa **Marcar la lección como terminada** para cerrarla.
- El cronómetro de clase sigue en el miniexamen. Usa **Pausar** y **Reanudar** durante un descanso. Pulsa **Guardar clase** para registrar los minutos medidos. Usa **Ajustar minutos** si necesitas corregirlos.
- En la lección, abre **Más opciones** para copiar el enlace, fijarla como clase de hoy o registrar tiempo manual. **Guía para quien te acompaña** tiene la secuencia de una sesión.
- En **Repaso** hay como máximo 15 preguntas al día, con los refuerzos incluidos. Lo que no cabe queda repartido en los próximos días. Una variación correcta quita de la lista la pregunta que fallaste. Al terminar, puedes hacer una **Ronda extra** opcional.
- En **Plan**, selecciona los días, minutos por sesión, fecha de inicio, fecha del examen y días libres.
- En **Próximas clases**, pulsa una fecha para cambiar sus minutos. Si el día no aparece en la lista, selecciónalo en **Tiempo por fecha**.
- En **Progreso**, selecciona **Día**, **Semana** o **Mes**. El tiempo del miniexamen que coincide con la clase cuenta una sola vez. Los registros anteriores conservan los minutos anotados.
- El progreso se guarda en el navegador. Inicia sesión en `piensa.musel.dev` para sincronizarlo entre dispositivos. En **Plan** también puedes descargar un respaldo.

## Desarrollo

Usa Node.js 22.12 o una versión posterior.

```sh
npm ci
npm run dev
npm run check
npx playwright install chromium
npm run test:browser
```

## Material

- [Temario y cobertura](docs/temario.md)
- [Primera clase](docs/primera-clase.md)
- [Diseño de la arquitectura](docs/superpowers/specs/2026-11-23-piensa-study-site.md)
- [Plan de implementación](docs/superpowers/plans/2026-11-23-piensa-study-site.md)
- [Despliegue en VPS](docs/deployment.md)
