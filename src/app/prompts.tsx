import { useCallback, useEffect, useRef, useState, type ComponentProps } from 'react';
import * as Clipboard from 'expo-clipboard';
import { Redirect, router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import {
  AccessibilityInfo, ActivityIndicator, FlatList, Platform, Pressable,
  Share, StyleSheet, Text, TextInput, View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { InnerBackButton } from '@/components/inner-back-button';
import { loadPromptLibrary, promptShareUrl, type Prompt } from '@/lib/prompts';
import { useAppearance } from '@/providers/appearance-provider';
import { useAuth } from '@/providers/auth-provider';
import { dashboard, libraryPalettes, type LibraryColors } from '@/theme/colors';

type Library = Awaited<ReturnType<typeof loadPromptLibrary>>;
const { spacing, radius, size, typography } = dashboard;
export default function Prompts() {
  const { session } = useAuth();
  if (!session) return <Redirect href="/login" />;
  return <PromptLibrary key={session.user.id} token={session.token} />;
}

function PromptLibrary({ token }: { token: string }) {
  const { appearance } = useAppearance();
  const colors = libraryPalettes[appearance];
  const insets = useSafeAreaInsets();
  const [library, setLibrary] = useState<Library | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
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
      const result = await loadPromptLibrary(token, controller.signal);
      if (request.current === controller) setLibrary(result);
    } catch (cause) {
      if (request.current === controller) {
        setError(cause instanceof Error && !(cause instanceof TypeError) && !(cause instanceof SyntaxError)
          ? cause.message : 'Could not load prompts. Check your connection and try again.');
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

  const query = search.trim().toLowerCase();
  const visible = (library ?? []).filter(item =>
    !query || [item.heading, item.description, item.prompt].some(value => value?.toLowerCase().includes(query)),
  );

  async function copyPrompt(item: Prompt) {
    setShareStatus('');
    try {
      const copied = await Clipboard.setStringAsync(item.prompt);
      if (!copied) throw new Error('Clipboard unavailable');
      setCopiedId(item.id);
      if (Platform.OS !== 'web') AccessibilityInfo.announceForAccessibility('Prompt copied');
    } catch {
      setCopiedId(null);
      setShareStatus('Could not copy the prompt. Please try again.');
    }
  }

  async function shareLink(item: Prompt) {
    setShareStatus('');
    try {
      const url = promptShareUrl(item.id);
      if (Platform.OS === 'web') {
        if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
          await navigator.share({ title: item.heading, url });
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
  const promptSurface = appearance === 'dark'
    ? { backgroundColor: colors.background, borderColor: colors.border }
    : { backgroundColor: colors.inset, borderColor: colors.border };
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
              <Text accessibilityRole="header" style={[typography.hero, { color: colors.heading }]}>Prompts</Text>
              {library && <Text accessibilityLabel={`${library.length} saved prompts`}
                style={[styles.savedCount, codeSurface, text]}>{library.length}</Text>}
            </View>
            <TextInput
              accessibilityLabel="Search prompts"
              placeholder="Search prompts"
              placeholderTextColor={colors.muted}
              value={search}
              onChangeText={setSearch}
              autoCorrect={false}
              style={[styles.search, surface, text]}
            />
            {!!error && <View style={styles.group}>
              <Text accessibilityRole="alert" style={[typography.subtitle, text]}>{error}</Text>
              <Action label="Try again" colors={colors} onPress={refresh} />
            </View>}
            {!!shareStatus && <Text accessibilityLiveRegion="polite" style={[typography.subtitle, muted]}>{shareStatus}</Text>}
          </View>
        )}
        ListEmptyComponent={loading && !library
          ? <ActivityIndicator accessibilityLabel="Loading prompts" color={colors.accent} />
          : library && !error
            ? <View style={[styles.emptyCard, surface]}>
                <Text style={[typography.subtitle, muted]}>
                  {library.length ? 'No matching prompts.' : 'No prompts saved yet.'}
                </Text>
              </View>
            : undefined}
        renderItem={({ item }) => (
          <View style={[styles.promptCard, glassSurface]}>
            <View style={styles.cardHeading}>
              <Text style={[styles.cardTitle, typography.tile, cardText]}>{item.heading}</Text>
              <CardIconAction
                colors={colors}
                label={`Share ${item.heading || 'prompt'}`}
                hint="Opens sharing options for the public prompt link."
                name={{ ios: 'square.and.arrow.up', android: 'share', web: 'share' }}
                onPress={() => void shareLink(item)}
              />
            </View>
            {!!item.description && <Text style={[typography.subtitle, muted]}>{item.description}</Text>}
            <View style={[styles.promptBlock, promptSurface]}>
              <View style={[styles.promptHeader, { borderBottomColor: promptSurface.borderColor }]}>
                <Text style={[styles.promptLabel, muted]}>PROMPT</Text>
                <CardIconAction
                  colors={colors}
                  label={copiedId === item.id ? `Copied ${item.heading || 'prompt'}` : `Copy ${item.heading || 'prompt'}`}
                  name={copiedId === item.id
                    ? { ios: 'checkmark', android: 'check', web: 'check' }
                    : { ios: 'doc.on.doc', android: 'content_copy', web: 'content_copy' }}
                  onPress={() => void copyPrompt(item)}
                />
              </View>
              <PromptPreview key={item.prompt} content={item.prompt} colors={colors} />
            </View>
          </View>
        )}
      />
    </View>
  );
}

function PromptPreview({ content, colors }: { content: string; colors: LibraryColors }) {
  const [expanded, setExpanded] = useState(false);
  const [fullHeight, setFullHeight] = useState(0);
  const [previewHeight, setPreviewHeight] = useState(0);
  const hasOverflow = previewHeight > 0 && fullHeight > previewHeight + 1;
  const previewLines = 5;

  return (
    <View>
      <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
        aria-hidden style={styles.measurement}>
        <Text style={styles.promptText} onLayout={({ nativeEvent }) => setFullHeight(nativeEvent.layout.height)}>
          {content}
        </Text>
      </View>
      <Text selectable numberOfLines={expanded ? undefined : previewLines}
        onLayout={expanded ? undefined : ({ nativeEvent }) => setPreviewHeight(nativeEvent.layout.height)}
        style={[styles.promptText, { color: colors.text }]}>
        {content}
      </Text>
      {(hasOverflow || expanded) && (
        <Pressable accessibilityRole="button" accessibilityState={{ expanded }}
          onPress={() => setExpanded(value => !value)} style={styles.previewToggle}>
          <Text style={[styles.actionLabel, { color: colors.accent }]}>{expanded ? 'Show less' : 'Read more'}</Text>
        </Pressable>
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
  heading: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  emptyCard: { alignItems: 'center', padding: spacing.lg, borderRadius: radius.tile, borderWidth: StyleSheet.hairlineWidth },
  promptCard: { padding: spacing.compact, gap: spacing.sm, borderRadius: radius.tile, borderWidth: StyleSheet.hairlineWidth },
  cardHeading: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  cardTitle: { flex: 1, minWidth: 0 },
  savedCount: { paddingHorizontal: spacing.sm, paddingVertical: spacing.xs, borderRadius: radius.badge, fontSize: 12, fontWeight: '600' },
  promptBlock: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 14, padding: 14, gap: spacing.sm },
  promptHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: StyleSheet.hairlineWidth },
  promptLabel: { fontSize: 11, lineHeight: 16, fontWeight: '600', letterSpacing: 1 },
  promptText: { fontSize: 14, lineHeight: 22 },
  measurement: { position: 'absolute', top: 0, left: 0, right: 0, opacity: 0 },
  previewToggle: { minHeight: 44, alignSelf: 'flex-start', justifyContent: 'center' },
  cardAction: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: radius.badge },
  actionGlyph: { width: 34, height: 34, borderRadius: radius.badge, borderWidth: StyleSheet.hairlineWidth, alignItems: 'center', justifyContent: 'center' },
  action: { alignSelf: 'flex-start', minHeight: 44, minWidth: 44, paddingHorizontal: spacing.sm, paddingVertical: spacing.xs, justifyContent: 'center', alignItems: 'center', borderWidth: 1, borderRadius: radius.badge },
  actionLabel: { fontSize: 13, lineHeight: 18, fontWeight: '600' },
});
