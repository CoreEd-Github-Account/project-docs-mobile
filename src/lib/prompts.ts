export type Prompt = {
  id: string;
  heading: string;
  description?: string;
  prompt: string;
  createdAt?: string;
};

export type PromptDraft = {
  heading: string;
  description: string;
  prompt: string;
};

const apiUrl = process.env.EXPO_PUBLIC_API_URL?.trim().replace(/\/+$/, '') ?? '';

export function promptShareUrl(id: string) {
  return `${new URL(apiUrl).origin}/prompts/share/${encodeURIComponent(id)}`;
}

function isPrompt(value: unknown): value is Prompt {
  if (typeof value !== 'object' || value === null) return false;
  const item = value as Record<string, unknown>;
  return typeof item.id === 'string' && typeof item.heading === 'string' &&
    typeof item.prompt === 'string' &&
    (item.description === undefined || typeof item.description === 'string') &&
    (item.createdAt === undefined || typeof item.createdAt === 'string');
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function ensurePromptApiConfigured() {
  if (!/^https:\/\/[^\s]+$/i.test(apiUrl)) throw new Error('Prompts are not connected yet.');
}

export async function loadPromptLibrary(token: string, signal: AbortSignal): Promise<Prompt[]> {
  ensurePromptApiConfigured();

  const response = await fetch(`${apiUrl}/api/prompts`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
    credentials: 'omit',
    redirect: 'error',
    signal,
  });
  if (response.status === 401) throw new Error('Your session has expired. Sign in again to view your prompts.');
  if (!response.ok) throw new Error('Could not load prompts. Please try again.');

  const prompts: unknown = await response.json();
  if (!Array.isArray(prompts) || !prompts.every(isPrompt)) {
    throw new Error('The server returned an unexpected Prompts response.');
  }
  return prompts;
}

export async function savePrompt(
  token: string,
  draft: PromptDraft,
  signal: AbortSignal,
  existing?: Pick<Prompt, 'id' | 'createdAt'>,
): Promise<Prompt> {
  ensurePromptApiConfigured();

  const response = await fetch(`${apiUrl}/api/prompts`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
    credentials: 'omit',
    redirect: 'error',
    signal,
    body: JSON.stringify({
      ...draft,
      ...(existing ? { id: existing.id, createdAt: existing.createdAt } : {}),
    }),
  });
  const result: unknown = await response.json().catch(() => null);

  if (response.status === 401) {
    throw new Error('Your session has expired. Sign in again to save your prompt.');
  }
  if (!response.ok) {
    const message = isRecord(result) && typeof result.error === 'string' ? result.error : '';
    throw new Error(response.status === 400 && message ? message : 'Could not save the prompt. Please try again.');
  }
  if (!isRecord(result) || result.success !== true || !isPrompt(result.item)) {
    throw new Error('The server returned an unexpected Prompts response.');
  }
  return result.item;
}

export async function deleteSavedPrompt(token: string, id: string, signal: AbortSignal): Promise<void> {
  ensurePromptApiConfigured();

  const response = await fetch(`${apiUrl}/api/prompts?id=${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
    credentials: 'omit',
    redirect: 'error',
    signal,
  });
  const result: unknown = await response.json().catch(() => null);

  if (!response.ok) {
    if (response.status === 401) {
      throw new Error('Your session has expired. Sign in again to delete this prompt.');
    }
    if (response.status === 400 && isRecord(result) && typeof result.error === 'string') {
      throw new Error(result.error);
    }
    if (response.status >= 500) {
      throw new Error('Could not delete the prompt right now. Please try again later.');
    }
    throw new Error('Could not delete the prompt. Please try again.');
  }
  if (!isRecord(result) || result.success !== true) {
    throw new Error('The server returned an unexpected response. Please try again.');
  }
}
