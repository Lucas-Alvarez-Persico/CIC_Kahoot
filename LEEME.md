# Quiz Equipo CIC

Quiz en vivo estilo Kahoot. Hay una pantalla para el presentador, que se proyecta, y los jugadores responden desde el celular.
Corre entero en Cloudflare: un Worker sirve las páginas y un Durable Object por partida guarda el estado
y mantiene a todos conectados en vivo.

- **Jugadores:** `https://cic-kahoot.TU-CUENTA.workers.dev/` (escanean el QR o entran el código de 4 números)
- **Presentador:** `https://cic-kahoot.TU-CUENTA.workers.dev/host`

## Publicarlo (una sola vez)

1. Creá una cuenta gratis en <https://dash.cloudflare.com/sign-up>.
2. En el panel, andá a **Workers & Pages → Create → Import a repository**.
3. Conectá GitHub y elegí el repo **CIC_Kahoot**.
4. Dejá todo como viene y tocá **Deploy**.

A partir de ahí, cada vez que se suba un cambio a `main`, Cloudflare lo vuelve a publicar solo.

## Cambiar las preguntas

Editá `src/questions.js`. Cada pregunta lleva un texto, 4 opciones y el índice de la correcta (0 = la primera).
El tiempo por pregunta está arriba de todo en ese archivo (`SECONDS_PER_QUESTION`).
Las respuestas correctas quedan solo en el servidor: los celulares no las pueden ver.

## Probarlo en la compu

```bash
npm install
npm run dev
```

Abrí `http://localhost:8787/host` en una pestaña y `http://localhost:8787/` en otras, para simular jugadores.

## Cómo se juega

- Las respuestas correctas suman entre 500 y 1000 puntos según la velocidad. Las incorrectas suman 0.
- La pregunta se cierra sola cuando se termina el tiempo o cuando respondieron todos. **Cerrar ya** la corta antes.
- Si el presentador recarga la página, aparece **Retomar partida**. Si un jugador recarga, vuelve a entrar solo.

## Capacidad

Lo probé con 100 jugadores simulados respondiendo a la vez. El plan gratuito de Cloudflare
alcanza de sobra para una partida de este tamaño.

## Archivos

| Archivo | Qué es |
|---|---|
| `src/questions.js` | Las preguntas |
| `src/worker.js` | Servidor: crea partidas, recibe respuestas, calcula puntajes |
| `public/index.html`, `public/js/player.js` | Pantalla del jugador (celular) |
| `public/host.html`, `public/js/host.js` | Pantalla del presentador (proyector) |
| `public/js/live.js` | Conexión en vivo con reconexión automática |
| `wrangler.jsonc` | Configuración de Cloudflare |
