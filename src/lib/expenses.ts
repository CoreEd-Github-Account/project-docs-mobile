export type Expense = {
  id: string;
  name: string;
  category: string;
  amount: number;
  dueDate: string;
  isPaid: boolean;
  paidMonth?: string | null;
};

export type ExpenseDraft = Omit<Expense, 'id'> & { id?: string };
export type ExpenseLibrary = { expenses: Expense[]; categories: string[] };

const apiUrl = process.env.EXPO_PUBLIC_API_URL?.trim().replace(/\/+$/, '') ?? '';
const dateFormat = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const millisecondsPerDay = 86400000;

function isExpense(value: unknown): value is Expense {
  if (typeof value !== 'object' || value === null) return false;
  const item = value as Record<string, unknown>;
  return typeof item.id === 'string' && typeof item.name === 'string' && typeof item.category === 'string' &&
    typeof item.amount === 'number' && Number.isFinite(item.amount) &&
    typeof item.dueDate === 'string' && dateFormat.test(item.dueDate) && typeof item.isPaid === 'boolean' &&
    (item.paidMonth == null || typeof item.paidMonth === 'string');
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function ensureExpensesApiConfigured() {
  if (!/^https:\/\/[^\s]+$/i.test(apiUrl)) throw new Error('Expenses are not connected yet.');
}

function responseError(result: unknown, fallback: string) {
  return isRecord(result) && typeof result.error === 'string' ? result.error : fallback;
}

export async function loadExpenses(token: string, signal: AbortSignal): Promise<ExpenseLibrary> {
  ensureExpensesApiConfigured();
  const response = await fetch(`${apiUrl}/api/expenses`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
    credentials: 'omit',
    redirect: 'error',
    signal,
  });
  if (response.status === 401) throw new Error('Your session has expired. Sign in again to view expenses.');
  if (!response.ok) throw new Error('Could not load expenses. Please try again.');

  const data: unknown = await response.json();
  if (!isRecord(data) || !Array.isArray(data.expenses) || !data.expenses.every(isExpense) ||
      !Array.isArray(data.categories) || !data.categories.every(category => typeof category === 'string')) {
    throw new Error('The server returned an unexpected Expenses response.');
  }
  return { expenses: data.expenses, categories: data.categories };
}

export async function saveExpense(token: string, draft: ExpenseDraft, signal: AbortSignal): Promise<Expense> {
  ensureExpensesApiConfigured();
  const response = await fetch(`${apiUrl}/api/expenses`, {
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
  if (response.status === 401) throw new Error('Your session has expired. Sign in again to save expenses.');
  if (!response.ok) throw new Error(responseError(result, 'Could not save the expense. Please try again.'));
  if (!isRecord(result) || result.success !== true || !isExpense(result.expense)) {
    throw new Error('The server returned an unexpected Expenses response.');
  }
  return result.expense;
}

export async function addExpenseCategory(token: string, categoryName: string, signal: AbortSignal): Promise<string[]> {
  ensureExpensesApiConfigured();
  const response = await fetch(`${apiUrl}/api/expenses`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
    credentials: 'omit',
    redirect: 'error',
    signal,
    body: JSON.stringify({ action: 'add_category', categoryName }),
  });
  const result: unknown = await response.json().catch(() => null);
  if (response.status === 401) throw new Error('Your session has expired. Sign in again to save categories.');
  if (!response.ok) throw new Error(responseError(result, 'Could not save the category. Please try again.'));
  if (!isRecord(result) || result.success !== true || typeof result.category !== 'string' ||
      !Array.isArray(result.categories) || !result.categories.every(category => typeof category === 'string')) {
    throw new Error('The server returned an unexpected Expenses response.');
  }
  return result.categories;
}

export async function deleteExpense(token: string, id: string, signal: AbortSignal): Promise<void> {
  ensureExpensesApiConfigured();
  const response = await fetch(`${apiUrl}/api/expenses?id=${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
    credentials: 'omit',
    redirect: 'error',
    signal,
  });
  const result: unknown = await response.json().catch(() => null);
  if (response.status === 401) throw new Error('Your session has expired. Sign in again to delete expenses.');
  if (!response.ok) throw new Error(responseError(result, 'Could not delete the expense. Please try again.'));
  if (!isRecord(result) || result.success !== true || result.id !== id) {
    throw new Error('The server returned an unexpected Expenses response.');
  }
}

export function getExpenseSchedule(expense: Expense, today: Date) {
  const year = today.getFullYear();
  const month = today.getMonth();
  const monthKey = `${year}-${String(month + 1).padStart(2, '0')}`;
  const dueDay = Math.min(Number(expense.dueDate.slice(8, 10)), new Date(year, month + 1, 0).getDate());
  const dueDate = new Date(year, month, dueDay);
  const daysLeft = (Date.UTC(year, month, dueDay) - Date.UTC(year, month, today.getDate())) / millisecondsPerDay;
  const paid = expense.paidMonth
    ? expense.paidMonth === monthKey
    : expense.isPaid && expense.dueDate.startsWith(monthKey);
  return { dueDate, daysLeft, paid };
}

export function getDueDateCountdown(dueDate: string, now: Date, kind: 'expense' | 'subscription') {
  const [year, month, day] = dueDate.split('-').map(Number);
  const remaining = new Date(year, month - 1, day).getTime() - now.getTime();
  if (remaining <= 0) {
    if (now.getTime() < new Date(year, month - 1, day + 1).getTime()) {
      return { text: kind === 'expense' ? 'Due today' : 'Renews today', overdue: false };
    }
    const days = Math.floor(-remaining / millisecondsPerDay);
    const text = kind === 'expense'
      ? (days ? `${days}d overdue` : 'Overdue')
      : (days ? `Expired ${days}d ago` : 'Expired');
    return { text, overdue: true };
  }

  const days = Math.floor(remaining / millisecondsPerDay);
  const hours = Math.floor(remaining / 3600000) % 24;
  const minutes = Math.floor(remaining / 60000) % 60;
  return { text: `${days ? `${days}d ` : ''}${hours}h ${minutes}m`, overdue: false };
}
