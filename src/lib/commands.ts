export type Command = {
  id: string;
  title?: string;
  command: string;
  category: string;
};

const apiUrl = process.env.EXPO_PUBLIC_API_URL?.trim().replace(/\/+$/, '') ?? '';

export function commandShareUrl(id: string) {
  return `${new URL(apiUrl).origin}/commands/share/${encodeURIComponent(id)}`;
}

function isCommand(value: unknown): value is Command {
  if (typeof value !== 'object' || value === null) return false;
  const item = value as Record<string, unknown>;
  return typeof item.id === 'string' && typeof item.command === 'string' &&
    typeof item.category === 'string' &&
    (item.title === undefined || typeof item.title === 'string');
}

export async function loadCommandLibrary(token: string, signal: AbortSignal): Promise<Command[]> {
  if (!/^https:\/\/[^\s]+$/i.test(apiUrl)) throw new Error('Commands are not connected yet.');
  const response = await fetch(`${apiUrl}/api/commands`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
    credentials: 'omit',
    redirect: 'error',
    signal,
  });
  if (response.status === 401) throw new Error('Your session has expired. Sign in again to view your commands.');
  if (!response.ok) throw new Error('Could not load commands. Please try again.');

  const commands: unknown = await response.json();
  if (!Array.isArray(commands) || !commands.every(isCommand)) {
    throw new Error('The server returned an unexpected Commands response.');
  }
  return commands;
}
