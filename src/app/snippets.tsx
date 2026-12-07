import { useCallback, useEffect, useRef, useState, type ComponentProps } from 'react';
import * as Clipboard from 'expo-clipboard';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import {
  AccessibilityInfo, ActivityIndicator, FlatList, Modal, Platform, Pressable, ScrollView,
  Share, StyleSheet, Text, TextInput, View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AuthBackground } from '@/components/auth-background';
import { CategoryFilters } from '@/components/category-filters';
import { InnerBackButton } from '@/components/inner-back-button';
import { loadSnippetLibrary, snippetShareUrl, type Snippet } from '@/lib/snippets';
import { useAppearance } from '@/providers/appearance-provider';
import { useAuth } from '@/providers/auth-provider';
import { brand, dashboard, libraryPalettes, lightInnerCard, type LibraryColors } from '@/theme/colors';

type Library = Awaited<ReturnType<typeof loadSnippetLibrary>>;
const { spacing, radius, size, typography } = dashboard;
const normalize = (value: string) => value.trim().toLowerCase();

export default function Snippets() {
  const { session } = useAuth();
  const { snippetId } = useLocalSearchParams<{ snippetId?: string }>();
  const linkedId = typeof snippetId === 'string' ? snippetId : undefined;
  if (!session) {
    return <Redirect href={linkedId ? { pathname: '/login', params: { snippetId: linkedId } } : '/login'} />;
  }
  return <SnippetLibrary key={session.user.id} token={session.token} linkedId={linkedId} />;
}

function SnippetLibrary({ token, linkedId }: { token: string; linkedId?: string }) {
  const { appearance } = useAppearance();
  const colors = libraryPalettes[appearance];
  const insets = useSafeAreaInsets();
  const [library, setLibrary] = useState<Library | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<string | null>(null);
  const [selected, setSelected] = useState<Snippet | null>(null);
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
      const result = await loadSnippetLibrary(token, controller.signal);
      if (request.current === controller) setLibrary(result);
    } catch (cause) {
      if (request.current === controller) {
        setError(cause instanceof Error && !(cause instanceof TypeError) && !(cause instanceof SyntaxError)
          ? cause.message : 'Could not load snippets. Check your connection and try again.');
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

  useEffect(() => {
    if (!linkedId || loading || error || !library) return;
    const snippet = library.snippets.find(item => item.id === linkedId);
    setSelected(snippet ?? null);
    setShareStatus(snippet ? '' : 'This snippet is unavailable to your account.');
    router.setParams({ snippetId: '' });
  }, [linkedId, loading, error, library]);

  const categories = new Map<string, { name: string; icon?: string }>();
  for (const item of library?.categories ?? []) categories.set(normalize(item.name), item);
  for (const item of library?.snippets ?? []) {
    const key = normalize(item.category);
    if (key && !categories.has(key)) categories.set(key, { name: item.category });
  }
  const activeCategory = category && categories.has(category) ? category : null;
  const query = normalize(search);
  const visible = (library?.snippets ?? []).filter(item =>
    (!activeCategory || normalize(item.category) === activeCategory) &&
    (!query || [item.title, item.description, item.content, item.category].some(value => value?.toLowerCase().includes(query))),
  );

  const closeDetail = () => setSelected(null);

  async function copySnippet(item: Snippet) {
    setShareStatus('');
    try {
      const copied = await Clipboard.setStringAsync(item.content);
      if (!copied) throw new Error('Clipboard unavailable');
      setCopiedId(item.id);
      if (Platform.OS !== 'web') AccessibilityInfo.announceForAccessibility('Snippet copied');
    } catch {
      setCopiedId(null);
      setShareStatus('Could not copy the snippet. Please try again.');
    }
  }

  async function shareLink(item: Snippet) {
    setShareStatus('');
    try {
      const url = snippetShareUrl(item.id);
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
            <Text accessibilityRole="header" style={[typography.hero, { color: colors.heading }]}>Snippets</Text>
            <TextInput
              accessibilityLabel="Search snippets"
              placeholder="Search snippets"
              placeholderTextColor={colors.muted}
              value={search}
              onChangeText={setSearch}
              autoCorrect={false}
              style={[styles.search, surface, text]}
            />
            {categories.size > 0 && (
              <CategoryFilters appearance={appearance} selected={activeCategory} onSelect={setCategory}
                options={[
                  { id: null, label: 'All' },
                  ...[...categories].map(([id, item]) => ({
                    id, label: item.icon ? `${item.icon} ${item.name}` : item.name,
                  })),
                ]} />
            )}
            {!!error && <View style={styles.group}>
              <Text accessibilityRole="alert" style={[typography.subtitle, text]}>{error}</Text>
              <Action label="Try again" colors={colors} onPress={refresh} />
            </View>}
            {!!shareStatus && <Text accessibilityLiveRegion="polite" style={[typography.subtitle, muted]}>{shareStatus}</Text>}
          </View>
        )}
        ListEmptyComponent={loading && !library
          ? <ActivityIndicator accessibilityLabel="Loading snippets" color={colors.accent} />
          : library
            ? <Text style={[typography.subtitle, muted]}>{library.snippets.length ? 'No matching snippets.' : 'Your library has no snippets yet.'}</Text>
            : undefined}
        renderItem={({ item }) => (
          <View style={[styles.snippetCard, glassSurface]}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`View ${item.title}`}
              accessibilityHint={item.description || undefined}
              onPress={() => setSelected(item)}
              style={({ pressed }) => [styles.cardBody, pressed && { backgroundColor: colors.menu }]}
            >
              <View style={styles.cardHeading}>
                <View style={styles.cardTitleRow}>
                  <Text style={[typography.tile, styles.cardTitle, cardText]}>{item.title}</Text>
                  {!!item.category && (
                    <Text style={[styles.categoryBadge, { color: categoryBadgeText, backgroundColor: categorySurface }]}>
                      {item.category}
                    </Text>
                  )}
                </View>
                {!!item.description && <Text style={[typography.subtitle, muted]} numberOfLines={2}>{item.description}</Text>}
              </View>
              <View style={[styles.codePreview, appearance === 'light' ? lightInnerCard : codeSurface]}>
                {appearance === 'light' && <View pointerEvents="none" accessible={false} style={styles.frostOutline} />}
                <Text numberOfLines={4} style={[styles.code, text]}>{item.content}</Text>
              </View>
            </Pressable>
            <View style={styles.cardActions}>
              <CardIconAction
                colors={colors}
                label={copiedId === item.id ? `Copied ${item.title}` : `Copy ${item.title}`}
                name={copiedId === item.id
                  ? { ios: 'checkmark', android: 'check', web: 'check' }
                  : { ios: 'doc.on.doc', android: 'content_copy', web: 'content_copy' }}
                onPress={() => void copySnippet(item)}
              />
              <CardIconAction
                colors={colors}
                label={`Share ${item.title}`}
                hint="Opens sharing options for the public snippet link."
                name={{ ios: 'square.and.arrow.up', android: 'share', web: 'share' }}
                onPress={() => void shareLink(item)}
              />
            </View>
          </View>
        )}
      />
      {selected && (
        <Modal visible onRequestClose={closeDetail} animationType="none">
          <AuthBackground>
            <ScrollView accessibilityViewIsModal onAccessibilityEscape={closeDetail}
              style={styles.screen} contentContainerStyle={[styles.content, bodyInsets]}>
              <InnerBackButton label="Back to Snippets" appearance={appearance} onPress={closeDetail} />
              <Text accessibilityRole="header" style={[typography.projects, cardText]}>{selected.title}</Text>
              {!!selected.category && <Text style={[styles.category, { color: categoryAccent }]}>{selected.category}</Text>}
              {!!selected.description && <Text selectable style={[typography.subtitle, muted]}>{selected.description}</Text>}
              <View style={[styles.card, surface, codeSurface]}>
                <Text selectable style={[styles.code, text]}>{selected.content}</Text>
              </View>
            </ScrollView>
          </AuthBackground>
        </Modal>
      )}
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
  card: { padding: spacing.compact, borderRadius: radius.tile, borderWidth: StyleSheet.hairlineWidth, gap: spacing.xs },
  category: { fontSize: 13, lineHeight: 18, fontWeight: '600' },
  snippetCard: { overflow: 'hidden', borderRadius: radius.tile, borderWidth: StyleSheet.hairlineWidth },
  cardBody: { padding: spacing.compact, gap: spacing.sm },
  cardHeading: { paddingRight: size.target * 2, minHeight: size.target - spacing.sm, gap: spacing.xs },
  cardTitleRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.xs },
  cardTitle: { flexShrink: 1 },
  categoryBadge: { maxWidth: '100%', paddingHorizontal: spacing.sm, paddingVertical: spacing.xs, borderRadius: radius.badge, fontSize: 12, fontWeight: '600' },
  codePreview: { borderRadius: radius.badge, padding: spacing.sm },
  frostOutline: {
    ...StyleSheet.absoluteFill, borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.badge, borderColor: lightInnerCard.borderColor,
  },
  code: { fontFamily: Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' }), fontSize: 13, lineHeight: 19 },
  cardActions: { position: 'absolute', top: spacing.xs, right: spacing.xs, flexDirection: 'row' },
  cardAction: { width: size.target, height: size.target, alignItems: 'center', justifyContent: 'center', borderRadius: radius.badge },
  actionGlyph: { width: 34, height: 34, borderRadius: radius.badge, borderWidth: StyleSheet.hairlineWidth, alignItems: 'center', justifyContent: 'center' },
  action: { alignSelf: 'flex-start', minHeight: 44, minWidth: 44, paddingHorizontal: spacing.sm, paddingVertical: spacing.xs, justifyContent: 'center', alignItems: 'center', borderWidth: 1, borderRadius: radius.badge },
  actionLabel: { fontSize: 13, lineHeight: 18, fontWeight: '600' },
});
