import { io, type Socket } from "socket.io-client";
import { getAccessToken } from "./api/client";

let socket: Socket | null = null;

const POLLED_KEYS = ["customer-orders", "customer-order", "notifications", "shop-account", "customer-accounts"];

export function connectRealtime(onEvent: (keys?: string[]) => void) {
  const token = getAccessToken();
  if (!token) return () => undefined;
  // Netlify Functions cannot hold sockets open, so refresh periodically instead.
  if (import.meta.env.MODE === "netlify") {
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") onEvent(POLLED_KEYS);
    }, 60_000);
    return () => window.clearInterval(timer);
  }
  socket?.disconnect();
  socket = io({
    path: "/socket.io",
    auth: { token },
    transports: ["websocket", "polling"],
  });
  const refresh = () => onEvent();
  socket.on("connect", refresh);
  socket.on("domain.event", refresh);
  return () => {
    socket?.off("connect", refresh);
    socket?.off("domain.event", refresh);
    socket?.disconnect();
    socket = null;
  };
}
