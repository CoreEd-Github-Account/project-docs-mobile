export type Prompt = {
  id: string;
  heading: string;
  description?: string;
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
    (item.description === undefined || typeof item.description === 'string');
}

export async function loadPromptLibrary(token: string, signal: AbortSignal): Promise<Prompt[]> {
  if (!/^https:\/\/[^\s]+$/i.test(apiUrl)) throw new Error('Prompts are not connected yet.');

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
