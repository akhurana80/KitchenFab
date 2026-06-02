import { useEffect, useRef } from 'react';
import { io, Socket } from 'socket.io-client';
import { config } from '../config';

export function useSocket(token: string | null, onOrderUpdate: (data: unknown) => void) {
  const socketRef = useRef<Socket | null>(null);

  useEffect(() => {
    if (!token) return;
    const socket = io(config.socketUrl, {
      auth: { token },
      transports: ['websocket', 'polling'],
      reconnectionAttempts: 5,
    });
    socketRef.current = socket;
    socket.on('order:update', onOrderUpdate);
    return () => { socket.disconnect(); socketRef.current = null; };
  }, [token]);

  return socketRef;
}
