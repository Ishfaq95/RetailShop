import { io, type Socket } from "socket.io-client";
import { getAccessToken } from "./api/client";

let socket: Socket | null = null;

export function connectRealtime(onEvent: () => void) {
  const token = getAccessToken();
  if (!token) return () => undefined;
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
