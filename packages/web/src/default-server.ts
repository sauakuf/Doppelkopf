/** Der übliche Server (beim Bauen über VITE_SERVER_URL). Nicht in beta.ts: das lädt auch der Server, ohne Vite. */
export const DEFAULT_SERVER: string = (import.meta.env.VITE_SERVER_URL as string | undefined) || 'https://doppelkopf.dokotisch.workers.dev';
