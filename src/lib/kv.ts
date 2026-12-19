export function getStoreInfo() {
  if (process.env.KV_REST_API_URL?.trim() && process.env.KV_REST_API_TOKEN?.trim()) {
    return { backend: 'kv', kvConfigured: true } as const;
  }
  return {
    backend: process.env.NODE_ENV === 'production' ? 'unavailable' : 'memory',
    kvConfigured: false,
    reason: 'KV_REST_API_URL or KV_REST_API_TOKEN is missing',
  } as const;
}

export async function getKV() {
  const { backend } = getStoreInfo();
  if (backend === 'unavailable') throw new Error('KV storage unavailable');
  return backend === 'kv' ? (await import('@vercel/kv')).kv : null;
}
