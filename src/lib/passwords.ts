import { fetch as expoFetch } from 'expo/fetch';

export type Credential = {
  id: string;
  projectName: string;
  url: string;
  identifier: string;
};

const apiUrl = process.env.EXPO_PUBLIC_API_URL?.trim().replace(/\/+$/, '') ?? '';

function isCredential(value: unknown): value is Credential & { password: string } {
  if (typeof value !== 'object' || value === null) return false;
  const item = value as Record<string, unknown>;
  return typeof item.id === 'string' && typeof item.projectName === 'string' &&
    typeof item.url === 'string' && typeof item.identifier === 'string' &&
    typeof item.password === 'string';
}

export async function loadCredentials(token: string, signal: AbortSignal) {
  if (!/^https:\/\/[^\s]+$/i.test(apiUrl)) throw new Error('Passwords are not connected yet.');

  const headers = {
    Authorization: `Bearer ${token}`,
    Accept: 'application/json',
    'Cache-Control': 'no-store',
  };
  const options = { method: 'GET', headers, credentials: 'omit', redirect: 'error', signal } as const;
  const url = `${apiUrl}/api/passwords`;
  let response: Pick<Response, 'status' | 'ok' | 'json'>;
  try {
    response = process.env.EXPO_OS === 'web'
      ? await fetch(url, { ...options, cache: 'no-store' })
      : await expoFetch(url, options);
  } catch {
    throw new Error('Could not connect to Passwords. Please try again.');
  }
  if (response.status === 401) throw new Error('Your session has expired. Sign in again to view Passwords.');
  if (!response.ok) throw new Error('Could not load Passwords. Please try again.');

  let data: unknown;
  try {
    data = await response.json();
  } catch {
    throw new Error('The server returned an unexpected Passwords response.');
  }
  if (!Array.isArray(data) || !data.every(isCredential)) {
    throw new Error('The server returned an unexpected Passwords response.');
  }

  const passwords = new Map<string, string>();
  const credentials = data.map(({ password, id, projectName, url, identifier }) => {
    passwords.set(id, password);
    return { id, projectName, url, identifier };
  });
  return { credentials, passwords };
}
