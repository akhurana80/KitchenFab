import { useEffect, useState } from 'react';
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
 * Seeds with the last-known location via REST, then updates on every
 * `tracking:location` broadcast — no polling.
 */
export function useDriverLocation(orderId: string, token: string | null, enabled: boolean) {
  const [location, setLocation] = useState<LiveCoord | null>(null);
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    if (!enabled || !orderId || !token) return;
    let cancelled = false;

    api.driverLocation(token, orderId)
      .then(loc => {
        if (cancelled) return;
        const c = toCoord(loc);
        if (c) setLocation(prev => prev ?? c);
      })
      .catch(() => {});

    const socket: Socket = io(config.socketUrl, {
      auth: { token },
      transports: ['websocket', 'polling'],
      reconnectionAttempts: 5,
    });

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
      setConnected(false);
    };
  }, [orderId, token, enabled]);

  return { location, connected };
}
