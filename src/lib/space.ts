/** Tiny Supabase RPC client for the two-person space (no extra packages). */
const URL_BASE = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.replace(/\/$/, '');
const KEY = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const configured = Boolean(URL_BASE && KEY);

export type Reply = {
  ok?: boolean;
  exists?: boolean;
  error?: string;
  tries_left?: number;
  retry_after?: number;
  token?: string;
  name?: string;
  code?: string;
  members?: number;
};

export async function rpc(fn: string, args: Record<string, string> = {}): Promise<Reply> {
  const headers: Record<string, string> = { apikey: KEY!, 'Content-Type': 'application/json' };
  if (KEY!.startsWith('eyJ')) headers.Authorization = `Bearer ${KEY}`;
  const response = await fetch(`${URL_BASE}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers,
    body: JSON.stringify(args),
  });
  if (!response.ok) throw new Error(`Supabase ${response.status}`);
  return response.json();
}

const wrap = (store: () => Storage) => ({
  get(key: string) {
    try { return store().getItem(key); } catch { return null; }
  },
  set(key: string, value: string | null) {
    try {
      if (value === null) store().removeItem(key);
      else store().setItem(key, value);
    } catch { /* storage unavailable */ }
  },
});

export const device = wrap(() => localStorage);
export const session = wrap(() => sessionStorage);

export const formatCode = (code: string) => code.replace(/(.{4})(?=.)/g, '$1-');
export const inviteLink = (code: string) => `${window.location.origin}/?invite=${code}`;
