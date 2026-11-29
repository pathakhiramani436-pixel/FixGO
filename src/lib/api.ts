const SESSION_STORAGE_KEY = 'fixgo_session_token';
let inMemorySessionToken: string | null = null;

export function getSessionToken(): string | null {
  if (inMemorySessionToken) return inMemorySessionToken;
  try {
    const stored = typeof window !== 'undefined' ? window.sessionStorage.getItem(SESSION_STORAGE_KEY) : null;
    if (stored) {
      inMemorySessionToken = stored;
      return stored;
    }
  } catch {
    // Ignore storage access errors in restricted contexts
  }
  return null;
}

export function setSessionToken(token: string | null) {
  inMemorySessionToken = token;
  try {
    if (typeof window !== 'undefined') {
      if (token) {
        window.sessionStorage.setItem(SESSION_STORAGE_KEY, token);
      } else {
        window.sessionStorage.removeItem(SESSION_STORAGE_KEY);
      }
    }
  } catch {
    // Ignore storage access errors
  }
}

export class ApiError extends Error {
  status: number;
  data: Record<string, unknown>;
  constructor(message: string, status: number, data: Record<string, unknown> = {}) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

export async function apiFetch<T>(url: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (!headers.has('Authorization')) {
    const token = getSessionToken();
    if (token) {
      headers.set('Authorization', `Bearer ${token}`);
    }
  }

  const res = await fetch(url, {
    ...options,
    headers,
    credentials: 'include',
  });

  const text = await res.text();
  let json: Record<string, unknown> = {};
  try {
    json = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    json = {};
  }

  if (res.status === 401 && !url.startsWith('/api/auth/login') && !url.startsWith('/api/auth/register')) {
    setSessionToken(null);
  }

  if (!res.ok) {
    throw new ApiError(
      (typeof json.error === 'string' && json.error) || `Request failed (${res.status})`,
      res.status,
      json
    );
  }

  return json as T;
}

export function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read selected file.'));
    reader.readAsDataURL(file);
  });
}

export async function uploadMediaFile(file: File): Promise<{
  url: string;
  kind: 'image' | 'video' | 'document';
  mimeType: string;
  base64Data: string;
}> {
  const base64Data = await readFileAsBase64(file);
  const res = await apiFetch<{
    url: string;
    kind: 'image' | 'video' | 'document';
    mimeType: string;
  }>('/api/uploads', {
    method: 'POST',
    body: JSON.stringify({
      mimeType: file.type,
      base64Data,
    }),
  });
  return { ...res, base64Data };
}

export async function uploadPrivateHomeFile(file: File): Promise<{
  url: string;
  kind: 'image' | 'video' | 'document';
}> {
  const base64Data = await readFileAsBase64(file);
  return apiFetch<{ url: string; kind: 'image' | 'video' | 'document' }>(
    '/api/my-home/private-upload',
    {
      method: 'POST',
      body: JSON.stringify({
        mimeType: file.type,
        base64Data,
      }),
    }
  );
}

