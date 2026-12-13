export type Subscription = {
  id: string;
  name: string;
  amount: number;
  purchaseDate: string;
  renewalDate: string;
};

export type SubscriptionDraft = Omit<Subscription, 'id'> & { id?: string };

const apiUrl = process.env.EXPO_PUBLIC_API_URL?.trim().replace(/\/+$/, '') ?? '';
const datePattern = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

function isSubscription(value: unknown): value is Subscription {
  if (typeof value !== 'object' || value === null) return false;
  const item = value as Record<string, unknown>;
  return typeof item.id === 'string' && typeof item.name === 'string' &&
    typeof item.amount === 'number' && Number.isFinite(item.amount) &&
    typeof item.purchaseDate === 'string' && datePattern.test(item.purchaseDate) &&
    typeof item.renewalDate === 'string' && datePattern.test(item.renewalDate);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function ensureSubscriptionsApiConfigured() {
  if (!/^https:\/\/[^\s]+$/i.test(apiUrl)) throw new Error('Subscriptions are not connected yet.');
}

function responseError(result: unknown, fallback: string) {
  return isRecord(result) && typeof result.error === 'string' ? result.error : fallback;
}

export async function loadSubscriptions(token: string, signal: AbortSignal): Promise<Subscription[]> {
  ensureSubscriptionsApiConfigured();
  const response = await fetch(`${apiUrl}/api/subscriptions`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
    credentials: 'omit',
    redirect: 'error',
    signal,
  });
  if (response.status === 401) throw new Error('Your session has expired. Sign in again to view subscriptions.');
  if (!response.ok) throw new Error('Could not load subscriptions. Please try again.');

  const subscriptions: unknown = await response.json();
  if (!Array.isArray(subscriptions) || !subscriptions.every(isSubscription)) {
    throw new Error('The server returned an unexpected Subscriptions response.');
  }
  return subscriptions;
}

export async function saveSubscription(
  token: string,
  draft: SubscriptionDraft,
  signal: AbortSignal,
): Promise<Subscription> {
  ensureSubscriptionsApiConfigured();
  const response = await fetch(`${apiUrl}/api/subscriptions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
    credentials: 'omit',
    redirect: 'error',
    signal,
    body: JSON.stringify(draft),
  });
  const result: unknown = await response.json().catch(() => null);
  if (response.status === 401) throw new Error('Your session has expired. Sign in again to save subscriptions.');
  if (!response.ok) throw new Error(responseError(result, 'Could not save the subscription. Please try again.'));
  if (!isRecord(result) || result.success !== true || !isSubscription(result.subscription)) {
    throw new Error('The server returned an unexpected Subscriptions response.');
  }
  return result.subscription;
}

export async function deleteSubscription(token: string, id: string, signal: AbortSignal): Promise<void> {
  ensureSubscriptionsApiConfigured();
  const response = await fetch(`${apiUrl}/api/subscriptions?id=${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
    credentials: 'omit',
    redirect: 'error',
    signal,
  });
  const result: unknown = await response.json().catch(() => null);
  if (response.status === 401) throw new Error('Your session has expired. Sign in again to delete subscriptions.');
  if (!response.ok) throw new Error(responseError(result, 'Could not delete the subscription. Please try again.'));
  if (!isRecord(result) || result.success !== true || result.id !== id) {
    throw new Error('The server returned an unexpected Subscriptions response.');
  }
}

export function subscriptionDate(value: string) {
  const [year, month, day] = value.split('-').map(Number);
  return new Date(year, month - 1, day);
}

export function renewsWithinThreeDays(renewalDate: string, now: Date) {
  const endOfDay = subscriptionDate(renewalDate);
  endOfDay.setHours(23, 59, 59, 999);
  return endOfDay.getTime() - now.getTime() <= 3 * 86400000;
}
