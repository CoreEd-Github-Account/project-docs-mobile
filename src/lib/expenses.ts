export type Expense = {
  id: string;
  name: string;
  category: string;
  amount: number;
  dueDate: string;
  isPaid: boolean;
  paidMonth?: string | null;
};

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

export async function loadExpenses(token: string, signal: AbortSignal): Promise<Expense[]> {
  if (!/^https:\/\/[^\s]+$/i.test(apiUrl)) throw new Error('Expenses are not connected yet.');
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
  if (typeof data !== 'object' || data === null || !('expenses' in data) ||
      !Array.isArray(data.expenses) || !data.expenses.every(isExpense)) {
    throw new Error('The server returned an unexpected Expenses response.');
  }
  return data.expenses;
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
