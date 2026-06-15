import { useEffect, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import { api } from '../api';
import { config } from '../config';

export type LiveCoord = { lat: number; lng: number; heading?: number; speed?: number };

function toCoord(raw: unknown): LiveCoord | null {
  const r = raw as Record<string, unknown> | null;
  const lat = Number(r?.lat);
  const lng = Number(r?.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || (lat === 0 && lng === 0)) return null;
  return {
    lat,
    lng,
    heading: r?.heading != null ? Number(r.heading) : undefined,
    speed: r?.speed != null ? Number(r.speed) : undefined,
  };
}

/**
 * Streams the assigned driver's live location for an order over Socket.IO.
 * Seeds with the last-known location via REST so a dot appears immediately,
 * then updates on every `tracking:location` broadcast. No polling — the only
 * network cost is the socket itself, which is already part of the stack.
 */
export function useDriverLocation(orderId: string, token: string, enabled: boolean) {
  const [location, setLocation] = useState<LiveCoord | null>(null);
  const [connected, setConnected] = useState(false);
  const socketRef = useRef<Socket | null>(null);

  useEffect(() => {
    if (!enabled || !orderId || !token) return;
    let cancelled = false;

    // Immediate seed so the driver dot renders before the first socket push.
    api.driverLocation(orderId)
      .then(loc => {
        if (cancelled) return;
        const c = toCoord(loc);
        if (c) setLocation(prev => prev ?? c);
      })
      .catch(() => {});

    const socket = io(config.socketUrl, {
      auth: { token },
      transports: ['websocket'],
      reconnection: true,
    });
    socketRef.current = socket;

    socket.on('connect', () => {
      setConnected(true);
      socket.emit('order:join', orderId);
    });
    socket.on('disconnect', () => setConnected(false));

    const onLocation = (payload: unknown) => {
      const c = toCoord(payload);
      if (c) setLocation(c);
    };
    socket.on('tracking:location', onLocation);

    return () => {
      cancelled = true;
      socket.off('tracking:location', onLocation);
      socket.disconnect();
      socketRef.current = null;
      setConnected(false);
    };
  }, [orderId, token, enabled]);

  return { location, connected };
}
