// A minimal subscriber for one public Broadcast channel (docs/02 "Realtime"), written against the
// Realtime websocket protocol directly so the listener page does not ship supabase-js (~30 kB). It
// only listens; listeners never send on the channel.

type Message = { topic: string; event: string; payload: unknown; ref: string | null };

const HEARTBEAT_MS = 25_000;
const RETRY_MS = [1_000, 2_000, 5_000, 10_000, 30_000];

export type Subscription = { close: () => void };

/**
 * Listen to `event` on the public channel `channel`. `onState` gets each payload; `onStatus` says
 * whether the socket is joined, so the page can fall back to polling while it is not.
 */
export function listen(options: {
  url: string;
  anonKey: string;
  channel: string;
  event: string;
  onMessage: (payload: unknown) => void;
  onStatus?: (joined: boolean) => void;
  WebSocketImpl?: typeof WebSocket;
}): Subscription {
  const Socket = options.WebSocketImpl ?? WebSocket;
  const endpoint = `${options.url.replace(/^http/, "ws")}/realtime/v1/websocket?apikey=${encodeURIComponent(options.anonKey)}&vsn=1.0.0`;
  const topic = `realtime:${options.channel}`;
  let socket: WebSocket | null = null;
  let heartbeat: ReturnType<typeof setInterval> | undefined;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let attempts = 0;
  let ref = 0;
  let closed = false;

  const send = (message: Omit<Message, "ref">) => socket?.readyState === 1 && socket.send(JSON.stringify({ ...message, ref: String(++ref) }));

  const connect = () => {
    if (closed) return;
    socket = new Socket(endpoint);
    socket.onopen = () => {
      send({
        topic,
        event: "phx_join",
        payload: { config: { broadcast: { ack: false, self: false }, presence: { key: "" }, private: false }, access_token: options.anonKey },
      });
      heartbeat = setInterval(() => send({ topic: "phoenix", event: "heartbeat", payload: {} }), HEARTBEAT_MS);
    };
    socket.onmessage = (raw) => {
      let message: Message;
      try {
        message = JSON.parse(String(raw.data)) as Message;
      } catch {
        return;
      }
      if (message.topic !== topic) return;
      if (message.event === "phx_reply") {
        const ok = (message.payload as { status?: string })?.status === "ok";
        if (ok) attempts = 0;
        options.onStatus?.(ok);
      } else if (message.event === "phx_error" || message.event === "phx_close") {
        // The channel dropped while the socket stayed open: say so, so the page polls, and rejoin.
        options.onStatus?.(false);
        socket?.close();
      } else if (message.event === "broadcast") {
        const inner = message.payload as { event?: string; payload?: unknown };
        if (inner?.event === options.event) options.onMessage(inner.payload);
      }
    };
    socket.onclose = () => {
      clearInterval(heartbeat);
      options.onStatus?.(false);
      if (closed) return;
      retry = setTimeout(connect, RETRY_MS[Math.min(attempts++, RETRY_MS.length - 1)]);
    };
    socket.onerror = () => socket?.close();
  };

  connect();
  return {
    close() {
      closed = true;
      clearTimeout(retry);
      clearInterval(heartbeat);
      socket?.close();
    },
  };
}
