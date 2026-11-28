# Quiz Equipo CIC

Quiz en vivo estilo Kahoot. Hay una pantalla para el presentador, que se proyecta, y los jugadores responden desde el celular.

- **Jugadores:** `https://TU-PROYECTO.web.app/` (escanean el QR o entran el código de 4 números)
- **Presentador:** `https://TU-PROYECTO.web.app/host.html`

## Cambiar las preguntas

Editá `public/js/questions.js`. Cada pregunta lleva un texto, 4 opciones y el índice de la correcta (0 = la primera).
El tiempo por pregunta está en `public/js/config.js` (`SECONDS_PER_QUESTION`).

## Publicarlo en Firebase (una sola vez, unos 15 minutos)

1. Entrá a <https://console.firebase.google.com> y elegí **Crear un proyecto**. Google Analytics no hace falta.
2. **Agregá una app web** con el ícono `</>`. Copiá el objeto `firebaseConfig` que te muestra
   y pegalo en `public/js/config.js`, en lugar del que está vacío.
3. Andá a **Compilación → Authentication → Comenzar → Método de acceso** y habilitá **Anónimo**.
4. Andá a **Compilación → Firestore Database → Crear base de datos**. Elegí el modo de producción
   y la ubicación `southamerica-east1` (San Pablo).
5. En la terminal, dentro de esta carpeta:

   ```bash
   npm install -g firebase-tools
   firebase login
   firebase use --add        # elegí el proyecto que creaste
   firebase deploy           # sube la página y las reglas de seguridad
   ```

6. Abrí `https://TU-PROYECTO.web.app/host.html` en la compu que va al proyector y tocá **Crear partida**.

Cuando cambies preguntas, volvé a correr `firebase deploy`.

## Probar sin Firebase

Mientras `projectId` esté vacío en `config.js`, la app funciona en **modo prueba local**:

```bash
python3 -m http.server 5173 --directory public
```

Abrí `http://localhost:5173/host.html` en una pestaña y `http://localhost:5173/` en otras, para simular jugadores.

## Cómo se juega

- Las respuestas correctas suman entre 500 y 1000 puntos según la velocidad. Las incorrectas suman 0.
- La pregunta se cierra sola cuando se termina el tiempo o cuando respondieron todos. **Cerrar ya** la corta antes.
- Si el presentador recarga la página, aparece **Retomar partida**. Si un jugador recarga, vuelve a entrar solo.

## Límites del plan gratuito (Spark)

Para 100 personas sobra. Una partida de 20 preguntas usa unas 15.000 lecturas
y 4.000 escrituras, y el límite diario es de 50.000 lecturas y 20.000 escrituras.
Si hacés muchos ensayos el mismo día con mucha gente, podés llegar al tope.

## Archivos

| Archivo | Qué es |
|---|---|
| `public/index.html`, `js/player.js` | Pantalla del jugador (celular) |
| `public/host.html`, `js/host.js` | Pantalla del presentador (proyector) |
| `public/js/questions.js` | Las preguntas |
| `public/js/config.js` | Configuración de Firebase y tiempo por pregunta |
| `public/js/backend.js` | Conexión con Firestore (o modo local) |
| `firestore.rules` | Reglas de seguridad: una respuesta por persona, solo con la pregunta abierta, y puntajes que escribe solo el presentador |
