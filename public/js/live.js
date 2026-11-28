// Conexión en vivo con la partida (WebSocket), con reconexión automática.
export function connectGame(code, params, { onState, onError, onStatus }) {
  let ws;
  let closed = false;
  let retry = 0;
  let offset = 0; // diferencia entre el reloj del servidor y el del dispositivo

  const open = () => {
    const proto = location.protocol === "https:" ? "wss:" : "ws:";
    ws = new WebSocket(`${proto}//${location.host}/ws/${code}?${new URLSearchParams(params)}`);
    ws.onopen = () => {
      retry = 0;
      onStatus?.(true);
    };
    ws.onmessage = (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.t === "error") {
        closed = true;
        return onError?.(msg.reason);
      }
      if (msg.t === "state") {
        offset = msg.game.serverNow - Date.now();
        onState(msg);
      }
    };
    ws.onclose = () => {
      onStatus?.(false);
      if (closed) return;
      retry = Math.min(retry + 1, 6);
      setTimeout(open, 300 * 2 ** retry);
    };
  };
  open();

  return {
    send: (msg) => ws?.readyState === 1 && ws.send(JSON.stringify(msg)),
    serverNow: () => Date.now() + offset,
    close: () => {
      closed = true;
      ws?.close();
    },
  };
}
