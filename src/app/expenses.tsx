import { useCallback, useEffect, useRef, useState } from 'react';
import { Redirect, router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CategoryFilters } from '@/components/category-filters';
import { InnerBackButton } from '@/components/inner-back-button';
import { getExpenseCountdown, getExpenseSchedule, loadExpenses, type Expense } from '@/lib/expenses';
import { useAppearance } from '@/providers/appearance-provider';
import { useAuth } from '@/providers/auth-provider';
import { brand, dashboard, libraryPalettes } from '@/theme/colors';

const amountFormat = new Intl.NumberFormat('en-PK', {
  minimumFractionDigits: 0, maximumFractionDigits: 2,
});
const dateFormat = new Intl.DateTimeFormat('en-PK', { day: 'numeric', month: 'short', year: 'numeric' });

const { spacing, radius, typography } = dashboard;
export default function Expenses() {
  const { session } = useAuth();
  if (!session) return <Redirect href="/login" />;
  return <ExpenseList key={session.user.id} token={session.token} />;
}

function ExpenseList({ token }: { token: string }) {
  const { appearance } = useAppearance();
  const colors = libraryPalettes[appearance];
  const insets = useSafeAreaInsets();
  const [library, setLibrary] = useState<Expense[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState<string | null>(null);
  const [calculatedAt, setCalculatedAt] = useState<Map<string, Date>>(() => new Map());
  const request = useRef<AbortController | null>(null);

  const refresh = useCallback(async () => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    const timeout = setTimeout(() => {
      if (request.current !== controller) return;
      request.current = null;
      controller.abort();
      setError('The request timed out. Please try again.');
      setLoading(false);
    }, 15000);
    setLoading(true);
    setError('');
    try {
      const result = await loadExpenses(token, controller.signal);
      if (request.current === controller) setLibrary(result);
    } catch (cause) {
      if (request.current === controller) {
        setError(cause instanceof Error && !(cause instanceof TypeError) && !(cause instanceof SyntaxError)
          ? cause.message : 'Could not load expenses. Check your connection and try again.');
      }
    } finally {
      clearTimeout(timeout);
      if (request.current === controller) {
        request.current = null;
        setLoading(false);
      }
    }
  }, [token]);

  useEffect(() => {
    void refresh();
    return () => {
      const controller = request.current;
      request.current = null;
      controller?.abort();
    };
  }, [refresh]);

  const today = new Date();
  const scheduled = (library ?? []).map(item => ({ item, ...getExpenseSchedule(item, today) }));
  const dueSoon = scheduled.filter(entry => !entry.paid && entry.daysLeft <= 3);
  const overdue = dueSoon.filter(entry => entry.daysLeft < 0);
  const reminder = overdue[0] ?? dueSoon[0];
  const visible = [...(filter === 'reminder' ? dueSoon : scheduled)]
    .sort((a, b) => a.dueDate.getTime() - b.dueDate.getTime());
  const monthlyTotal = (library ?? []).reduce((total, entry) => total + entry.amount, 0);
  const surface = { backgroundColor: colors.surface, borderColor: colors.border };
  const glass = { ...surface, backgroundColor: `${colors.surface}CC` };
  const inset = { backgroundColor: colors.inset, borderColor: colors.border };
  const muted = { color: colors.muted };
  const warning = appearance === 'dark' ? '#F4CA82' : '#804900';
  const success = appearance === 'dark' ? colors.accent : brand.olive;
  const danger = appearance === 'dark' ? '#DDA1A9' : '#923D49';
  const warningTint = appearance === 'dark' ? '#F4CA8214' : '#B7791512';
  const warningButton = appearance === 'dark' ? '#F4CA8222' : '#B7791526';

  return (
    <FlatList
      data={visible}
      keyExtractor={({ item }) => item.id}
      refreshing={loading && library !== null}
      onRefresh={refresh}
      contentContainerStyle={[styles.content, {
        paddingTop: insets.top + spacing.compact, paddingBottom: insets.bottom + spacing.lg,
        paddingLeft: insets.left + spacing.md, paddingRight: insets.right + spacing.md,
      }]}
      ListHeaderComponent={
        <View style={styles.group}>
          <InnerBackButton label="Back to Home" appearance={appearance}
            onPress={() => router.canGoBack() ? router.back() : router.replace('/welcome')} />
          <View style={styles.heading}>
            <Text accessibilityRole="header" style={[typography.hero, { color: colors.heading }]}>
              Monthly Expenses
            </Text>
            {library && <Text style={[styles.badge, inset, muted]} accessibilityLabel={`${library.length} saved expenses`}>
              {library.length}
            </Text>}
          </View>
          {library && (
            <>
              <View style={[styles.summary, inset]}>
                <Text style={[typography.subtitle, muted]}>Monthly total</Text>
                <Text style={[styles.total, { color: success }]}>
                  { `PKR ${amountFormat.format(monthlyTotal)}` }
                  <Text style={[styles.actionLabel, muted]}> /mo</Text>
                </Text>
              </View>
              {reminder && (
                <View style={[styles.summary, { backgroundColor: warningTint, borderColor: warningButton }]}>
                  <View style={styles.reminderCopy}>
                    <Text style={[styles.summaryText, { color: warning }]}>
                      {overdue.length
                        ? `${overdue.length} overdue ${overdue.length === 1 ? 'expense' : 'expenses'}`
                        : `${dueSoon.length} ${dueSoon.length === 1 ? 'expense' : 'expenses'} due soon`}
                    </Text>
                    <Text style={[typography.subtitle, { color: warning }]}>
                      {`${reminder.item.name} · PKR ${amountFormat.format(reminder.item.amount)}`}
                    </Text>
                  </View>
                  <Pressable accessibilityRole="button" accessibilityHint="Shows due and overdue expenses."
                    onPress={() => setFilter('reminder')}
                    style={({ pressed }) => [styles.timerAction, pressed && styles.pressed]}>
                    <Text style={[styles.timerPill, { color: warning, backgroundColor: warningButton }]}>Filter</Text>
                  </Pressable>
                </View>
              )}
              <View style={styles.controls}>
                <View style={styles.filters}>
                  <CategoryFilters appearance={appearance} selected={filter}
                    onSelect={setFilter} countNoun="expense" options={[
                      { id: null, label: 'All', count: library.length },
                      { id: 'reminder', label: 'Due ≤ 3d', count: dueSoon.length },
                    ]} />
                </View>
                {library.length > 0 && (
                  <Pressable accessibilityRole="button" accessibilityLabel="Calculate time left for all expenses"
                    onPress={() => {
                      const now = new Date();
                      setCalculatedAt(new Map(library.map(item => [item.id, now])));
                    }}
                    style={({ pressed }) => [styles.timerAction, pressed && styles.pressed]}>
                    <TimeLeftLabel label="Time Left" tint={success} backgroundColor={colors.actionSurface} />
                  </Pressable>
                )}
              </View>
            </>
          )}
          {!!error && (
            <View style={styles.group}>
              <Text accessibilityRole="alert" style={[typography.subtitle, { color: colors.text }]}>{error}</Text>
              <Pressable accessibilityRole="button" onPress={() => void refresh()} style={[styles.retry, surface]}>
                <Text style={[styles.actionLabel, { color: colors.text }]}>Try again</Text>
              </Pressable>
            </View>
          )}
        </View>
      }
      ListEmptyComponent={loading && !library
        ? <ActivityIndicator accessibilityLabel="Loading expenses" color={colors.accent} />
        : library && !error
          ? <View style={[styles.emptyCard, surface]}>
              <Text style={[typography.subtitle, muted]}>
                {library.length ? 'No expenses due soon.' : 'No monthly expenses saved yet.'}
              </Text>
            </View>
          : undefined}
      renderItem={({ item: { item, dueDate, daysLeft, paid } }) => {
        const status = paid ? 'Paid' : daysLeft < 0 ? 'Overdue' : daysLeft <= 3 ? 'Due soon' : 'Upcoming';
        const statusColor = paid ? success : daysLeft < 0 ? danger : warning;
        const timestamp = calculatedAt.get(item.id);
        const countdown = timestamp ? getExpenseCountdown(item.dueDate, timestamp) : undefined;
        const timerColor = countdown ? countdown.overdue ? danger : warning : success;
        return (
          <View style={[styles.card, glass]}>
            <View style={styles.group}>
              <Text style={[typography.tile, { color: colors.cardText }]}>{item.name}</Text>
              <View style={styles.metadata}>
                <Text style={[styles.badge, { color: colors.muted, backgroundColor: `${colors.border}66` }]}>{item.category}</Text>
                <Text style={[styles.badge, { color: statusColor, backgroundColor: `${statusColor}16` }]}>{status}</Text>
              </View>
            </View>
            <View style={[styles.expenseDetails, inset]}>
              <View style={styles.detail}>
                <Text style={[styles.detailLabel, muted]}>AMOUNT</Text>
                <Text style={[typography.tile, { color: colors.text }]}>{`PKR ${amountFormat.format(item.amount)}`}</Text>
              </View>
              <View style={styles.detail}>
                <Text style={[styles.detailLabel, muted]}>DUE DATE</Text>
                <Text style={[typography.subtitle, { color: colors.text }]}>{dateFormat.format(dueDate)}</Text>
                <Pressable accessibilityRole="button"
                  accessibilityLabel={countdown ? `${countdown.text}. Refresh time left for ${item.name}` : `Calculate time left for ${item.name}`}
                  onPress={() => {
                    const now = new Date();
                    setCalculatedAt(previous => new Map(previous).set(item.id, now));
                  }}
                  style={({ pressed }) => [styles.timerAction, pressed && styles.pressed]}>
                  <TimeLeftLabel label={countdown?.text ?? 'Time left'} tint={timerColor}
                    backgroundColor={countdown ? `${timerColor}16` : colors.actionSurface} />
                </Pressable>
              </View>
            </View>
          </View>
        );
      }}
    />
  );
}

function TimeLeftLabel({ label, tint, backgroundColor }: { label: string; tint: string; backgroundColor: string }) {
  return (
    <View style={[styles.timerBadge, { backgroundColor }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <SymbolView name={{ ios: 'stopwatch', android: 'timer', web: 'timer' }} size={13} tintColor={tint} />
      <Text style={[styles.timerText, { color: tint }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { width: '100%', maxWidth: 720, alignSelf: 'center', gap: spacing.compact },
  group: { gap: spacing.sm },
  heading: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm },
  summary: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm,
    paddingHorizontal: spacing.compact, paddingVertical: spacing.sm, borderRadius: radius.badge, borderWidth: StyleSheet.hairlineWidth },
  total: { fontSize: 19, lineHeight: 25, fontWeight: '700', flexShrink: 1 },
  reminderCopy: { flex: 1, gap: spacing.xs },
  summaryText: { fontSize: 13, lineHeight: 18, fontWeight: '600' },
  controls: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  filters: { flex: 1, minWidth: 0 },
  emptyCard: { alignItems: 'center', padding: spacing.lg, borderRadius: radius.tile, borderWidth: StyleSheet.hairlineWidth },
  card: { padding: spacing.compact, gap: spacing.sm, borderRadius: radius.tile, borderWidth: StyleSheet.hairlineWidth },
  metadata: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm },
  badge: { alignSelf: 'flex-start', borderRadius: radius.badge, overflow: 'hidden', paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs, fontSize: 12, fontWeight: '600' },
  expenseDetails: { flexDirection: 'row', flexWrap: 'wrap', columnGap: spacing.md, rowGap: spacing.sm,
    paddingHorizontal: spacing.compact, paddingVertical: spacing.sm,
    borderRadius: 14, borderWidth: StyleSheet.hairlineWidth },
  detail: { flexGrow: 1, minWidth: '40%', gap: spacing.xs },
  detailLabel: { fontSize: 11, lineHeight: 16, fontWeight: '600', letterSpacing: 0.3 },
  retry: { alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center', paddingHorizontal: spacing.compact,
    borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.badge },
  actionLabel: { fontSize: 13, lineHeight: 18, fontWeight: '600' },
  timerAction: { minHeight: 44, minWidth: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  timerPill: { paddingHorizontal: spacing.sm, paddingVertical: spacing.xs, borderRadius: radius.badge,
    overflow: 'hidden', fontSize: 12, lineHeight: 18, fontWeight: '600', textAlign: 'center' },
  timerBadge: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs,
    paddingHorizontal: spacing.sm, paddingVertical: spacing.xs, borderRadius: radius.badge },
  timerText: { fontSize: 12, lineHeight: 18, fontWeight: '600' },
  pressed: { opacity: 0.75 },
});
