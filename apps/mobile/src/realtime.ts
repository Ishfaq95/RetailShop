import { io, type Socket } from "socket.io-client";
import { API_BASE_URL } from "./config";
import { getAccessToken } from "./api";

type Listener = () => void;

const listeners = new Set<Listener>();
let socket: Socket | null = null;

export function onRealtime(listener: Listener) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function emitRefresh() {
  for (const listener of listeners) listener();
}

export async function connectRealtime() {
  const token = await getAccessToken();
  if (!token) {
    disconnectRealtime();
    return;
  }
  socket?.disconnect();
  socket = io(API_BASE_URL, {
    auth: { token },
    transports: ["websocket"],
    forceNew: true,
  });
  socket.on("connect", emitRefresh);
  socket.on("domain.event", emitRefresh);
}

export function disconnectRealtime() {
  socket?.disconnect();
  socket = null;
}

export async function joinOrderRoom(orderId: string) {
  if (!socket) return;
  socket.emit("join", `order:${orderId}`);
}
