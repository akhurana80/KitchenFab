export const config = {
  apiBaseUrl: (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim() || 'http://localhost:8080',
  socketUrl:  (import.meta.env.VITE_SOCKET_URL  as string | undefined)?.trim() || 'http://localhost:8080',
};
