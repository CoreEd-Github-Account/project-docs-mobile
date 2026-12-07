import { useCallback, useEffect, useRef, useState, type ComponentProps } from 'react';
import * as Clipboard from 'expo-clipboard';
import { Redirect, router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import {
  AccessibilityInfo, ActivityIndicator, FlatList, Platform, Pressable,
  Share, StyleSheet, Text, TextInput, View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CategoryFilters } from '@/components/category-filters';
import { InnerBackButton } from '@/components/inner-back-button';
import { loadCommandLibrary, commandShareUrl, type Command } from '@/lib/commands';
import { highlightCommand } from '@/lib/command-highlighting';
import { useAppearance } from '@/providers/appearance-provider';
import { useAuth } from '@/providers/auth-provider';
import { brand, commandPalettes, dashboard, libraryPalettes, lightInnerCard, type LibraryColors } from '@/theme/colors';

type Library = Awaited<ReturnType<typeof loadCommandLibrary>>;
const { spacing, radius, size, typography } = dashboard;
const environmentLabels = [
  ['github', 'Git'], ['npm', 'npm'], ['linux', 'Linux'],
  ['docker', 'Docker'], ['database', 'SQL'], ['other', 'CLI'],
] as const;

const normalize = (value: string) => value.trim().toLowerCase();

export default function Commands() {
  const { session } = useAuth();
  if (!session) return <Redirect href="/login" />;
  return <CommandLibrary key={session.user.id} token={session.token} />;
}

function CommandLibrary({ token }: { token: string }) {
  const { appearance } = useAppearance();
  const colors = libraryPalettes[appearance];
  const commandColors = commandPalettes[appearance];
  const insets = useSafeAreaInsets();
  const [library, setLibrary] = useState<Library | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<string | null>(null);
  const [shareStatus, setShareStatus] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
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
      const result = await loadCommandLibrary(token, controller.signal);
      if (request.current === controller) setLibrary(result);
    } catch (cause) {
      if (request.current === controller) {
        setError(cause instanceof Error && !(cause instanceof TypeError) && !(cause instanceof SyntaxError)
          ? cause.message : 'Could not load commands. Check your connection and try again.');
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

  const categories = new Map<string, string>(environmentLabels);
  const counts = new Map<string, number>();
  for (const item of library ?? []) {
    const key = normalize(item.category);
    if (!categories.has(key)) categories.set(key, item.category);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const activeCategory = category && categories.has(category) ? category : null;
  const query = normalize(search);
  const visible = (library ?? []).filter(item => {
    const key = normalize(item.category);
    return (!activeCategory || key === activeCategory) &&
      (!query || [item.title, item.command, item.category, categories.get(key)]
        .some(value => value?.toLowerCase().includes(query)));
  });

  async function copyCommand(item: Command) {
    setShareStatus('');
    try {
      const copied = await Clipboard.setStringAsync(item.command);
      if (!copied) throw new Error('Clipboard unavailable');
      setCopiedId(item.id);
      if (Platform.OS !== 'web') AccessibilityInfo.announceForAccessibility('Command copied');
    } catch {
      setCopiedId(null);
      setShareStatus('Could not copy the command. Please try again.');
    }
  }

  async function shareLink(item: Command) {
    setShareStatus('');
    try {
      const url = commandShareUrl(item.id);
      if (Platform.OS === 'web') {
        if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
          await navigator.share({ title: item.title, url });
        } else if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(url);
          setShareStatus('Share link copied.');
        } else {
          setShareStatus('Sharing is unavailable in this browser.');
        }
      } else {
        await Share.share({ message: url });
      }
    } catch (cause) {
      if (!(cause instanceof Error && cause.name === 'AbortError')) {
        setShareStatus('Could not open sharing. Please try again.');
      }
    }
  }

  const surface = { backgroundColor: colors.surface, borderColor: colors.border };
  const glassSurface = { ...surface, backgroundColor: `${colors.surface}CC` };
  const codeSurface = { backgroundColor: colors.inset };
  const categoryAccent = appearance === 'light' ? brand.olive : colors.accent;
  const categorySurface = colors.oliveBadge;
  const categoryBadgeText = appearance === 'light' ? colors.accent : categoryAccent;
  const cardText = { color: colors.cardText };
  const text = { color: colors.text };
  const muted = { color: colors.muted };
  const bodyInsets = {
    paddingTop: insets.top + spacing.compact, paddingBottom: insets.bottom + spacing.lg,
    paddingLeft: insets.left + spacing.md, paddingRight: insets.right + spacing.md,
  };

  return (
    <View style={styles.screen}>
      <FlatList
        data={visible}
        keyExtractor={item => item.id}
        refreshing={loading && library !== null}
        onRefresh={refresh}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[styles.content, bodyInsets]}
        ListHeaderComponent={(
          <View style={styles.group}>
            <InnerBackButton label="Back to Home" appearance={appearance}
              onPress={() => router.canGoBack() ? router.back() : router.replace('/welcome')} />
            <View style={styles.heading}>
              <Text accessibilityRole="header" style={[typography.hero, { color: colors.heading }]}>Commands</Text>
              {library && <Text accessibilityLabel={`${library.length} saved commands`}
                style={[styles.categoryBadge, codeSurface, text]}>{library.length}</Text>}
            </View>
            <TextInput
              accessibilityLabel="Search commands"
              placeholder="Search commands"
              placeholderTextColor={colors.muted}
              value={search}
              onChangeText={setSearch}
              autoCorrect={false}
              style={[styles.search, surface, text]}
            />
            <CategoryFilters appearance={appearance} selected={activeCategory} onSelect={setCategory}
              options={[
                { id: null, label: 'All', count: library?.length },
                ...[...categories].map(([id, label]) => ({ id, label, count: counts.get(id) })),
              ]} />
            {!!error && <View style={styles.group}>
              <Text accessibilityRole="alert" style={[typography.subtitle, text]}>{error}</Text>
              <Action label="Try again" colors={colors} onPress={refresh} />
            </View>}
            {!!shareStatus && <Text accessibilityLiveRegion="polite" style={[typography.subtitle, muted]}>{shareStatus}</Text>}
          </View>
        )}
        ListEmptyComponent={loading && !library
          ? <ActivityIndicator accessibilityLabel="Loading commands" color={colors.accent} />
          : library && !error
            ? <View style={[styles.emptyCard, surface]}>
                <Text style={[typography.subtitle, muted]}>
                  {library.length ? 'No matching commands.' : 'No commands saved yet.'}
                </Text>
              </View>
            : undefined}
        renderItem={({ item }) => (
          <View style={[styles.commandCard, glassSurface]}>
            <View style={styles.cardHeading}>
              <View style={styles.cardTitleRow}>
                <Text style={[styles.categoryBadge, { color: categoryBadgeText, backgroundColor: categorySurface }]}>
                  {categories.get(normalize(item.category))}
                </Text>
                {!!item.title && <Text style={[typography.subtitle, styles.cardTitle, cardText]}>{item.title}</Text>}
              </View>
            </View>
            <View style={[styles.codeBlock, appearance === 'light' ? lightInnerCard : codeSurface]}>
              {appearance === 'light' && <View pointerEvents="none" accessible={false} style={styles.frostOutline} />}
              <Text selectable style={[styles.code, text]}>
                {highlightCommand(item.command).map(token => (
                  <Text key={token.offset} style={{ color: commandColors.syntax[token.kind] }}>
                    {token.text}
                  </Text>
                ))}
              </Text>
            </View>
            <View style={styles.cardActions}>
              <CardIconAction
                colors={colors}
                label={copiedId === item.id ? `Copied ${item.title || 'command'}` : `Copy ${item.title || 'command'}`}
                name={copiedId === item.id
                  ? { ios: 'checkmark', android: 'check', web: 'check' }
                  : { ios: 'doc.on.doc', android: 'content_copy', web: 'content_copy' }}
                onPress={() => void copyCommand(item)}
              />
              <CardIconAction
                colors={colors}
                label={`Share ${item.title || 'command'}`}
                hint="Opens sharing options for the public command link."
                name={{ ios: 'square.and.arrow.up', android: 'share', web: 'share' }}
                onPress={() => void shareLink(item)}
              />
            </View>
          </View>
        )}
      />
    </View>
  );
}

function CardIconAction({ name, label, hint, colors, onPress }: {
  name: ComponentProps<typeof SymbolView>['name'];
  label: string;
  hint?: string;
  colors: LibraryColors;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      onPress={onPress}
      style={({ pressed }) => [styles.cardAction, pressed && { backgroundColor: colors.menu }]}
    >
      <View style={[styles.actionGlyph, { backgroundColor: colors.actionSurface, borderColor: colors.border }]}
        accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <SymbolView name={name} tintColor={colors.accent} size={17} />
      </View>
    </Pressable>
  );
}

function Action({ label, colors, onPress }: { label: string; colors: LibraryColors; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress}
      style={({ pressed }) => [styles.action, {
        borderColor: colors.border,
        backgroundColor: pressed ? colors.menu : colors.surface,
      }]}>
      <Text style={[styles.actionLabel, { color: colors.text }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { width: '100%', maxWidth: 720, alignSelf: 'center', gap: spacing.compact },
  group: { gap: spacing.sm },
  search: { minHeight: size.target, paddingHorizontal: spacing.compact, paddingVertical: spacing.sm, borderWidth: 1, borderRadius: radius.badge, fontSize: 16 },
  heading: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  emptyCard: { alignItems: 'center', padding: spacing.lg, borderRadius: radius.tile, borderWidth: StyleSheet.hairlineWidth },
  commandCard: { padding: spacing.compact, gap: spacing.sm, borderRadius: radius.tile, borderWidth: StyleSheet.hairlineWidth },
  cardHeading: { paddingRight: size.target * 2, minHeight: size.target - spacing.sm, justifyContent: 'center' },
  cardTitleRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.xs },
  cardTitle: { flexShrink: 1 },
  categoryBadge: { maxWidth: '100%', paddingHorizontal: spacing.sm, paddingVertical: spacing.xs, borderRadius: radius.badge, fontSize: 12, fontWeight: '600' },
  codeBlock: { borderRadius: radius.badge, padding: spacing.sm },
  frostOutline: {
    ...StyleSheet.absoluteFill, borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.badge, borderColor: lightInnerCard.borderColor,
  },
  code: { fontFamily: Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' }), fontSize: 13, lineHeight: 26 },
  cardActions: { position: 'absolute', top: spacing.xs, right: spacing.xs, flexDirection: 'row' },
  cardAction: { width: size.target, height: size.target, alignItems: 'center', justifyContent: 'center', borderRadius: radius.badge },
  actionGlyph: { width: 34, height: 34, borderRadius: radius.badge, borderWidth: StyleSheet.hairlineWidth, alignItems: 'center', justifyContent: 'center' },
  action: { alignSelf: 'flex-start', minHeight: 44, minWidth: 44, paddingHorizontal: spacing.sm, paddingVertical: spacing.xs, justifyContent: 'center', alignItems: 'center', borderWidth: 1, borderRadius: radius.badge },
  actionLabel: { fontSize: 13, lineHeight: 18, fontWeight: '600' },
});
