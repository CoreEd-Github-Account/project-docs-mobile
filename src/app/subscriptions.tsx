import { useCallback, useEffect, useRef, useState } from 'react';
import { Redirect, router } from 'expo-router';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CategoryFilters } from '@/components/category-filters';
import { InnerBackButton } from '@/components/inner-back-button';
import { TimeLeftButton } from '@/components/time-left-button';
import { getDueDateCountdown } from '@/lib/expenses';
import { loadSubscriptions, renewsWithinThreeDays, subscriptionDate, type Subscription } from '@/lib/subscriptions';
import { useAppearance } from '@/providers/appearance-provider';
import { useAuth } from '@/providers/auth-provider';
import { brand, dashboard, libraryPalettes, lightColors, lightInnerCard } from '@/theme/colors';

const amountFormat = new Intl.NumberFormat('en-PK', {
  minimumFractionDigits: 0, maximumFractionDigits: 2,
});
const dateFormat = new Intl.DateTimeFormat('en-PK', { day: 'numeric', month: 'short', year: 'numeric' });

const { spacing, radius, typography } = dashboard;
export default function Subscriptions() {
  const { session } = useAuth();
  if (!session) return <Redirect href="/login" />;
  return <SubscriptionList key={session.user.id} token={session.token} />;
}

function SubscriptionList({ token }: { token: string }) {
  const { appearance } = useAppearance();
  const colors = libraryPalettes[appearance];
  const insets = useSafeAreaInsets();
  const [library, setLibrary] = useState<Subscription[] | null>(null);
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
      const result = await loadSubscriptions(token, controller.signal);
      if (request.current === controller) setLibrary(result);
    } catch (cause) {
      if (request.current === controller) {
        setError(cause instanceof Error && !(cause instanceof TypeError) && !(cause instanceof SyntaxError)
          ? cause.message : 'Could not load subscriptions. Check your connection and try again.');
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
  const dueSoon = (library ?? []).filter(item => renewsWithinThreeDays(item.renewalDate, today));
  const visible = [...(filter === 'reminder' ? dueSoon : library ?? [])]
    .sort((a, b) => a.renewalDate.localeCompare(b.renewalDate));
  const monthlyTotal = (library ?? []).reduce((total, entry) => total + entry.amount, 0);
  const surface = { backgroundColor: colors.surface, borderColor: colors.border };
  const glass = { ...surface, backgroundColor: `${colors.surface}CC` };
  const inset = { backgroundColor: colors.inset, borderColor: colors.border };
  const muted = { color: colors.muted };
  const warning = appearance === 'dark' ? '#F4CA82' : lightColors.warning;
  const success = appearance === 'dark' ? colors.accent : brand.olive;
  const danger = appearance === 'dark' ? '#DDA1A9' : lightColors.danger;

  return (
    <FlatList
      data={visible}
      keyExtractor={item => item.id}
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
              Subscriptions
            </Text>
            {library && <Text style={[styles.badge, inset, muted]} accessibilityLabel={`${library.length} saved subscriptions`}>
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
              <View style={styles.controls}>
                <View style={styles.filters}>
                  <CategoryFilters appearance={appearance} selected={filter}
                    onSelect={setFilter} countNoun="subscription" options={[
                      { id: null, label: 'All', count: library.length },
                      { id: 'reminder', label: 'Due ≤ 3d', count: dueSoon.length },
                    ]} />
                </View>
                {library.length > 0 && (
                  <TimeLeftButton label="Time Left" accessibilityLabel="Calculate time left for all subscriptions"
                    tint={success} backgroundColor={colors.actionSurface}
                    onPress={() => {
                      const now = new Date();
                      setCalculatedAt(new Map(library.map(item => [item.id, now])));
                    }} />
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
        ? <ActivityIndicator accessibilityLabel="Loading subscriptions" color={colors.accent} />
        : library && !error
          ? <View style={[styles.emptyCard, surface]}>
              <Text style={[typography.subtitle, muted]}>
                {library.length ? 'No renewals due soon.' : 'No subscriptions saved yet.'}
              </Text>
            </View>
          : undefined}
      renderItem={({ item }) => {
        const timestamp = calculatedAt.get(item.id);
        const countdown = timestamp ? getDueDateCountdown(item.renewalDate, timestamp, 'subscription') : undefined;
        const timerColor = countdown ? countdown.overdue ? danger : warning : success;
        return (
          <View style={[styles.card, glass]}>
            <View style={styles.cardHeading}>
              <Text style={[styles.cardTitle, typography.tile, { color: colors.cardText }]}>{item.name}</Text>
              <Text style={[typography.tile, { color: colors.text }]}>{`PKR ${amountFormat.format(item.amount)}`}</Text>
            </View>
            <View style={[styles.subscriptionDetails, appearance === 'light' ? lightInnerCard : inset]}>
              <View style={styles.detail}>
                <Text style={[styles.detailLabel, muted]}>STARTED</Text>
                <Text style={[typography.subtitle, { color: colors.text }]}>{dateFormat.format(subscriptionDate(item.purchaseDate))}</Text>
              </View>
              <View style={styles.detail}>
                <Text style={[styles.detailLabel, muted]}>RENEWS</Text>
                <Text style={[typography.subtitle, { color: colors.text }]}>{dateFormat.format(subscriptionDate(item.renewalDate))}</Text>
                <TimeLeftButton label={countdown?.text ?? 'Time left'} tint={timerColor}
                  backgroundColor={countdown ? `${timerColor}16` : colors.actionSurface}
                  accessibilityLabel={countdown ? `${countdown.text}. Refresh time left for ${item.name}` : `Calculate time left for ${item.name}`}
                  onPress={() => {
                    const now = new Date();
                    setCalculatedAt(previous => new Map(previous).set(item.id, now));
                  }} />
              </View>
            </View>
          </View>
        );
      }}
    />
  );
}

const styles = StyleSheet.create({
  content: { width: '100%', maxWidth: 720, alignSelf: 'center', gap: spacing.compact },
  group: { gap: spacing.sm },
  heading: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm },
  summary: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm,
    paddingHorizontal: spacing.compact, paddingVertical: spacing.sm, borderRadius: radius.badge, borderWidth: StyleSheet.hairlineWidth },
  total: { fontSize: 19, lineHeight: 25, fontWeight: '700', flexShrink: 1 },
  controls: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  filters: { flex: 1, minWidth: 0 },
  emptyCard: { alignItems: 'center', padding: spacing.lg, borderRadius: radius.tile, borderWidth: StyleSheet.hairlineWidth },
  card: { padding: spacing.compact, gap: spacing.sm, borderRadius: radius.tile, borderWidth: StyleSheet.hairlineWidth },
  cardTitle: { flexShrink: 1 },
  cardHeading: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  badge: { alignSelf: 'flex-start', borderRadius: radius.badge, overflow: 'hidden', paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs, fontSize: 12, fontWeight: '600' },
  subscriptionDetails: { flexDirection: 'row', flexWrap: 'wrap', columnGap: spacing.md, rowGap: spacing.sm,
    paddingHorizontal: spacing.compact, paddingTop: spacing.sm, paddingBottom: spacing.xs,
    borderRadius: 14, borderWidth: StyleSheet.hairlineWidth },
  detail: { flexGrow: 1, minWidth: '40%', gap: spacing.xs },
  detailLabel: { fontSize: 11, lineHeight: 16, fontWeight: '600', letterSpacing: 0.3 },
  retry: { alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center', paddingHorizontal: spacing.compact,
    borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.badge },
  actionLabel: { fontSize: 13, lineHeight: 18, fontWeight: '600' },
});
