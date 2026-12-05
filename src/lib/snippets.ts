export type Snippet = {
  id: string;
  title: string;
  description?: string;
  content: string;
  category: string;
};

type SnippetCategory = { name: string; icon?: string };

const apiUrl = process.env.EXPO_PUBLIC_API_URL?.trim().replace(/\/+$/, '') ?? '';

export function snippetShareUrl(id: string) {
  return `${new URL(apiUrl).origin}/snippets/share/${encodeURIComponent(id)}`;
}

async function readSnippets(
  path: '/api/snippets' | '/api/snippets/categories',
  token: string,
  signal: AbortSignal,
): Promise<unknown> {
  if (!/^https:\/\/[^\s]+$/i.test(apiUrl)) throw new Error('Snippets are not connected yet.');
  const response = await fetch(`${apiUrl}${path}`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
    credentials: 'omit',
    redirect: 'error',
    signal,
  });

  if (response.status === 401) throw new Error('Your session has expired. Sign in again to view your snippets.');
  if (!response.ok) throw new Error('Could not load snippets. Please try again.');
  return response.json();
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isSnippet(value: unknown): value is Snippet {
  return isRecord(value) && typeof value.id === 'string' && typeof value.title === 'string' &&
    typeof value.content === 'string' && typeof value.category === 'string' &&
    (value.description === undefined || typeof value.description === 'string');
}

function isCategory(value: unknown): value is SnippetCategory {
  return isRecord(value) && typeof value.name === 'string' &&
    (value.icon === undefined || typeof value.icon === 'string');
}

export async function loadSnippetLibrary(token: string, signal: AbortSignal) {
  const [snippets, data] = await Promise.all([
    readSnippets('/api/snippets', token, signal),
    readSnippets('/api/snippets/categories', token, signal),
  ]);

  if (!Array.isArray(snippets) || !snippets.every(isSnippet) || !isRecord(data) ||
      data.success !== true || !Array.isArray(data.categories) || !data.categories.every(isCategory)) {
    throw new Error('The server returned an unexpected Snippets response.');
  }

  return { snippets, categories: data.categories };
}
