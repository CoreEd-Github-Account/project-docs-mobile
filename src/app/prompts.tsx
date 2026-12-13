import { useCallback, useEffect, useRef, useState, type ComponentProps } from 'react';
import * as Clipboard from 'expo-clipboard';
import { Redirect, router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import {
  AccessibilityInfo, ActivityIndicator, FlatList, KeyboardAvoidingView, Modal, Platform, Pressable,
  ScrollView, Share, StyleSheet, Text, TextInput, View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AuthBackground } from '@/components/auth-background';
import { FormFooterAction } from '@/components/form-footer-action';
import { InnerBackButton } from '@/components/inner-back-button';
import {
  deleteSavedPrompt, loadPromptLibrary, promptShareUrl, savePrompt,
  type Prompt, type PromptDraft,
} from '@/lib/prompts';
import { useAppearance } from '@/providers/appearance-provider';
import { useAuth } from '@/providers/auth-provider';
import { dashboard, darkMaterial, libraryPalettes, lightColors, lightInnerCard, type LibraryColors } from '@/theme/colors';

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
  const [createOpen, setCreateOpen] = useState(false);
  const [editingPrompt, setEditingPrompt] = useState<Prompt | null>(null);
  const [draft, setDraft] = useState<PromptDraft>({ heading: '', description: '', prompt: '' });
  const [focusedField, setFocusedField] = useState<keyof PromptDraft | null>(null);
  const [saveError, setSaveError] = useState('');
  const [savingPrompt, setSavingPrompt] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Prompt | null>(null);
  const [deleteError, setDeleteError] = useState('');
  const [deletingPrompt, setDeletingPrompt] = useState(false);
  const copyFeedbackTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  const request = useRef<AbortController | null>(null);
  const saveRequest = useRef<AbortController | null>(null);
  const deleteRequest = useRef<AbortController | null>(null);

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
      const controllers = [request.current, saveRequest.current, deleteRequest.current];
      const copyTimeout = copyFeedbackTimeout.current;
      request.current = null;
      saveRequest.current = null;
      deleteRequest.current = null;
      copyFeedbackTimeout.current = null;
      controllers.forEach(controller => controller?.abort());
      if (copyTimeout !== null) clearTimeout(copyTimeout);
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
      if (copyFeedbackTimeout.current !== null) clearTimeout(copyFeedbackTimeout.current);
      copyFeedbackTimeout.current = setTimeout(() => {
        setCopiedId(current => current === item.id ? null : current);
        copyFeedbackTimeout.current = null;
      }, 1000);
      if (Platform.OS !== 'web') AccessibilityInfo.announceForAccessibility('Prompt copied');
    } catch {
      if (copyFeedbackTimeout.current !== null) clearTimeout(copyFeedbackTimeout.current);
      copyFeedbackTimeout.current = null;
      setCopiedId(null);
      setShareStatus('Could not copy the prompt. Please try again.');
    }
  }

  async function copyPromptDetail(value: string, label: 'Title' | 'Note') {
    try {
      const copied = await Clipboard.setStringAsync(value);
      if (!copied) throw new Error('Clipboard unavailable');
      setShareStatus(`${label} copied.`);
      if (Platform.OS !== 'web') AccessibilityInfo.announceForAccessibility(`${label} copied`);
    } catch {
      setShareStatus(`Could not copy the ${label.toLowerCase()}. Please try again.`);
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

  function openCreate() {
    setEditingPrompt(null);
    setDraft({ heading: '', description: '', prompt: '' });
    setSaveError('');
    setFocusedField(null);
    setCreateOpen(true);
  }

  function openEdit(item: Prompt) {
    setEditingPrompt(item);
    setDraft({ heading: item.heading, description: item.description ?? '', prompt: item.prompt });
    setSaveError('');
    setFocusedField(null);
    setCreateOpen(true);
  }

  function closeCreate() {
    if (savingPrompt) return;
    setCreateOpen(false);
    setEditingPrompt(null);
    setSaveError('');
    setFocusedField(null);
  }

  async function savePromptDraft() {
    if (savingPrompt) return;
    if (!draft.heading.trim()) {
      setSaveError('Enter a title.');
      return;
    }
    if (!draft.prompt.trim()) {
      setSaveError('Enter the prompt.');
      return;
    }

    const controller = new AbortController();
    saveRequest.current = controller;
    const timeout = setTimeout(() => controller.abort(), 15000);
    setSavingPrompt(true);
    setSaveError('');

    try {
      const item = await savePrompt(
        token,
        { ...draft, heading: draft.heading.trim(), description: draft.description.trim(), prompt: draft.prompt.trim() },
        controller.signal,
        editingPrompt ? { id: editingPrompt.id, createdAt: editingPrompt.createdAt } : undefined,
      );
      if (saveRequest.current !== controller) return;

      setLibrary(current => {
        if (!current) return [item];
        return editingPrompt
          ? current.map(prompt => prompt.id === editingPrompt.id ? item : prompt)
          : [item, ...current];
      });
      setCreateOpen(false);
      setEditingPrompt(null);
      setShareStatus(editingPrompt ? 'Prompt updated.' : 'Prompt added.');
      if (Platform.OS !== 'web') AccessibilityInfo.announceForAccessibility(editingPrompt ? 'Prompt updated' : 'Prompt added');
      void refresh();
    } catch (cause) {
      if (saveRequest.current !== controller) return;
      if (controller.signal.aborted) {
        setSaveError('Saving timed out. Please try again.');
      } else if (cause instanceof TypeError) {
        setSaveError('Cannot reach the server. Check your connection and try again.');
      } else {
        setSaveError(cause instanceof Error ? cause.message : 'Could not save the prompt. Please try again.');
      }
    } finally {
      clearTimeout(timeout);
      if (saveRequest.current === controller) {
        saveRequest.current = null;
        setSavingPrompt(false);
      }
    }
  }

  function openDelete(item: Prompt) {
    setDeleteTarget(item);
    setDeleteError('');
  }

  function closeDelete() {
    if (deletingPrompt) return;
    setDeleteTarget(null);
    setDeleteError('');
  }

  async function deletePrompt() {
    if (!deleteTarget || deletingPrompt) return;
    const target = deleteTarget;
    const controller = new AbortController();
    deleteRequest.current = controller;
    const timeout = setTimeout(() => controller.abort(), 15000);
    setDeletingPrompt(true);
    setDeleteError('');

    try {
      await deleteSavedPrompt(token, target.id, controller.signal);
      if (deleteRequest.current !== controller) return;

      setLibrary(current => current ? current.filter(item => item.id !== target.id) : current);
      setDeleteTarget(null);
      setShareStatus('Prompt deleted.');
      if (Platform.OS !== 'web') AccessibilityInfo.announceForAccessibility('Prompt deleted');
      void refresh();
    } catch (cause) {
      if (deleteRequest.current !== controller) return;
      if (controller.signal.aborted) {
        setDeleteError('Deleting timed out. Please try again.');
      } else if (cause instanceof TypeError) {
        setDeleteError('Cannot reach the server. Check your connection and try again.');
      } else {
        setDeleteError(cause instanceof Error ? cause.message : 'Could not delete the prompt. Please try again.');
      }
    } finally {
      clearTimeout(timeout);
      if (deleteRequest.current === controller) {
        deleteRequest.current = null;
        setDeletingPrompt(false);
      }
    }
  }

  const surface = { backgroundColor: colors.surface, borderColor: colors.border };
  const searchSurface = { backgroundColor: colors.surface, borderColor: colors.searchBorder };
  const glassSurface = { ...surface, backgroundColor: `${colors.surface}CC` };
  const codeSurface = { backgroundColor: colors.inset };
  const inputSurface = { backgroundColor: colors.inset, borderColor: colors.border };
  const errorColor = appearance === 'light' ? lightColors.danger : '#FFACB8';
  const promptSurface = appearance === 'dark'
    ? { backgroundColor: colors.background, borderColor: colors.border }
    : lightInnerCard;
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
            <View style={styles.headingRow}>
              <View style={styles.heading}>
                <Text accessibilityRole="header" style={[typography.hero, { color: colors.heading }]}>Prompts</Text>
                {library && <Text accessibilityLabel={`${library.length} saved prompts`}
                  style={[styles.savedCount, codeSurface, text]}>{library.length}</Text>}
              </View>
              <AddPromptButton colors={colors} onPress={openCreate} />
            </View>
            <TextInput
              accessibilityLabel="Search prompts"
              placeholder="Search prompts"
              placeholderTextColor={colors.muted}
              value={search}
              onChangeText={setSearch}
              autoCorrect={false}
              style={[styles.search, searchSurface, text]}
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
              <Text
                accessibilityHint="Press and hold to copy this title."
                onLongPress={() => void copyPromptDetail(item.heading, 'Title')}
                style={[styles.cardTitle, typography.tile, cardText]}>{item.heading}</Text>
              <CardIconAction
                colors={colors}
                label={`Share ${item.heading || 'prompt'}`}
                hint="Opens sharing options for the public prompt link."
                name={{ ios: 'square.and.arrow.up', android: 'share', web: 'share' }}
                onPress={() => void shareLink(item)}
              />
              <CardIconAction
                colors={colors}
                label={`Edit ${item.heading || 'prompt'}`}
                hint="Opens the prompt editor."
                name={{ ios: 'pencil', android: 'edit', web: 'edit' }}
                onPress={() => openEdit(item)}
              />
              <CardIconAction
                colors={colors}
                label={`Delete ${item.heading || 'prompt'}`}
                hint="Asks for confirmation before deleting this prompt."
                name={{ ios: 'trash', android: 'delete', web: 'delete' }}
                onPress={() => openDelete(item)}
              />
            </View>
            {!!item.description && (
              <Text
                accessibilityHint="Press and hold to copy this note."
                onLongPress={() => void copyPromptDetail(item.description ?? '', 'Note')}
                style={[typography.subtitle, muted]}>{item.description}</Text>
            )}
            <View style={[styles.promptBlock, promptSurface]}>
              <View style={[styles.promptHeader, { borderBottomColor: colors.border }]}>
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
      <Modal visible={createOpen} onRequestClose={closeCreate} animationType="none">
        <AuthBackground>
          <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
            <ScrollView
              accessibilityViewIsModal
              onAccessibilityEscape={closeCreate}
              contentInsetAdjustmentBehavior="automatic"
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={[styles.content, bodyInsets]}
            >
              <InnerBackButton label={editingPrompt ? 'Cancel prompt edit' : 'Cancel new prompt'}
                appearance={appearance} onPress={closeCreate} />
              <Text accessibilityRole="header" style={[typography.projects, { color: colors.heading }]}>
                {editingPrompt ? 'Edit Prompt' : 'New Prompt'}
              </Text>
              <View style={[styles.form, surface]}>
                <View style={styles.formField}>
                  <Text style={[styles.formLabel, muted]}>Title <Text style={{ color: errorColor }}>*</Text></Text>
                  <TextInput
                    accessibilityLabel="Prompt title"
                    placeholder="e.g. Next.js Refactor Prompt"
                    placeholderTextColor={colors.muted}
                    value={draft.heading}
                    onChangeText={heading => setDraft(current => ({ ...current, heading }))}
                    onFocus={() => setFocusedField('heading')}
                    onBlur={() => setFocusedField(null)}
                    editable={!savingPrompt}
                    autoCapitalize="sentences"
                    underlineColorAndroid="transparent"
                    style={[styles.formInput, inputSurface, text, {
                      borderColor: focusedField === 'heading' ? colors.focus : colors.border,
                    }]}
                  />
                </View>
                <View style={styles.formField}>
                  <Text style={[styles.formLabel, muted]}>Note (optional)</Text>
                  <TextInput
                    accessibilityLabel="Prompt note, optional"
                    placeholder="Short context or tag"
                    placeholderTextColor={colors.muted}
                    value={draft.description}
                    onChangeText={description => setDraft(current => ({ ...current, description }))}
                    onFocus={() => setFocusedField('description')}
                    onBlur={() => setFocusedField(null)}
                    editable={!savingPrompt}
                    underlineColorAndroid="transparent"
                    style={[styles.formInput, inputSurface, text, {
                      borderColor: focusedField === 'description' ? colors.focus : colors.border,
                    }]}
                  />
                </View>
                <View style={styles.formField}>
                  <Text style={[styles.formLabel, muted]}>Prompt <Text style={{ color: errorColor }}>*</Text></Text>
                  <TextInput
                    accessibilityLabel="Prompt text"
                    placeholder="Paste or write your prompt..."
                    placeholderTextColor={colors.muted}
                    value={draft.prompt}
                    onChangeText={prompt => setDraft(current => ({ ...current, prompt }))}
                    onFocus={() => setFocusedField('prompt')}
                    onBlur={() => setFocusedField(null)}
                    editable={!savingPrompt}
                    multiline
                    textAlignVertical="top"
                    autoCapitalize="sentences"
                    underlineColorAndroid="transparent"
                    style={[styles.formInput, styles.formPrompt, inputSurface, text, {
                      borderColor: focusedField === 'prompt' ? colors.focus : colors.border,
                    }]}
                  />
                </View>
                {!!saveError && (
                  <Text selectable accessibilityRole="alert" accessibilityLiveRegion="polite"
                    style={[typography.subtitle, { color: errorColor }]}>{saveError}</Text>
                )}
                <View style={styles.formActions}>
                  <FormFooterAction label="Cancel" colors={colors} onPress={closeCreate} disabled={savingPrompt} />
                  <FormFooterAction label={savingPrompt ? 'Saving…' : editingPrompt ? 'Save' : 'Add Prompt'}
                    colors={colors} onPress={() => void savePromptDraft()} disabled={savingPrompt} />
                </View>
              </View>
            </ScrollView>
          </KeyboardAvoidingView>
        </AuthBackground>
      </Modal>
      {deleteTarget && (
        <Modal visible onRequestClose={closeDelete} animationType="none">
          <AuthBackground>
            <ScrollView
              accessibilityViewIsModal
              onAccessibilityEscape={closeDelete}
              contentInsetAdjustmentBehavior="automatic"
              contentContainerStyle={[styles.content, bodyInsets]}
            >
              <InnerBackButton label="Cancel prompt deletion" appearance={appearance} onPress={closeDelete} />
              <Text accessibilityRole="header" style={[typography.projects, { color: colors.heading }]}>Delete Prompt?</Text>
              <View style={[styles.form, surface]}>
                <Text selectable style={[typography.subtitle, text]}>
                  Delete “{deleteTarget.heading.trim() || 'this prompt'}”? This action cannot be undone.
                </Text>
                {!!deleteError && (
                  <Text selectable accessibilityRole="alert" accessibilityLiveRegion="polite"
                    style={[typography.subtitle, { color: errorColor }]}>{deleteError}</Text>
                )}
                <View style={styles.formActions}>
                  <FormFooterAction label="Cancel" colors={colors} onPress={closeDelete} disabled={deletingPrompt} />
                  <FormFooterAction label={deletingPrompt ? 'Deleting…' : 'Delete Prompt'} colors={colors}
                    onPress={() => void deletePrompt()} disabled={deletingPrompt} labelColor={errorColor} />
                </View>
              </View>
            </ScrollView>
          </AuthBackground>
        </Modal>
      )}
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

function AddPromptButton({ colors, onPress }: { colors: LibraryColors; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel="Add Prompt"
      accessibilityHint="Opens the new prompt form." onPress={onPress}
      style={({ pressed }) => [styles.headerAddButton, pressed && { backgroundColor: colors.menu }]}>
      <View style={styles.headerAddGlyph} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <SymbolView name={{ ios: 'plus', android: 'add', web: 'add' }}
          tintColor={darkMaterial.brushedGold} size={18} />
      </View>
    </Pressable>
  );
}

function Action({ label, colors, onPress, disabled = false, primary = false, destructiveColor }: {
  label: string;
  colors: LibraryColors;
  onPress: () => void;
  disabled?: boolean;
  primary?: boolean;
  destructiveColor?: string;
}) {
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled} onPress={onPress}
      style={({ pressed }) => [styles.action, {
        borderColor: destructiveColor ?? (primary ? colors.accent : colors.border),
        backgroundColor: primary ? colors.accent : pressed ? colors.menu : colors.surface,
        opacity: disabled ? 0.55 : 1,
      }]}>
      <Text style={[styles.actionLabel, {
        color: destructiveColor ?? (primary ? colors.background : colors.text),
      }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { width: '100%', maxWidth: 720, alignSelf: 'center', gap: spacing.compact },
  group: { gap: spacing.sm },
  search: { minHeight: size.target, paddingHorizontal: spacing.compact, paddingVertical: spacing.sm, borderWidth: 1, borderRadius: radius.badge, fontSize: 16 },
  headingRow: { minHeight: size.target, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  heading: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  headerAddButton: { width: size.target, height: size.target, alignItems: 'center', justifyContent: 'center', borderRadius: radius.badge },
  headerAddGlyph: { width: 34, height: 34, borderRadius: radius.badge, borderWidth: StyleSheet.hairlineWidth, borderColor: darkMaterial.brushedGold, backgroundColor: 'rgba(187, 165, 131, 0.16)', alignItems: 'center', justifyContent: 'center' },
  emptyCard: { alignItems: 'center', padding: spacing.lg, borderRadius: radius.tile, borderWidth: StyleSheet.hairlineWidth },
  promptCard: { padding: spacing.compact, gap: spacing.sm, borderRadius: radius.tile, borderWidth: StyleSheet.hairlineWidth },
  cardHeading: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  cardTitle: { flex: 1, minWidth: 0 },
  savedCount: { paddingHorizontal: spacing.sm, paddingVertical: spacing.xs, borderRadius: radius.badge, fontSize: 12, fontWeight: '600' },
  form: { padding: spacing.compact, borderRadius: radius.tile, borderWidth: StyleSheet.hairlineWidth, gap: spacing.md },
  formField: { gap: spacing.xs },
  formLabel: { fontSize: 12, lineHeight: 18, fontWeight: '600' },
  formInput: { minHeight: size.target, paddingHorizontal: spacing.compact, paddingVertical: spacing.sm, borderWidth: 1, borderRadius: radius.badge, fontSize: 14, lineHeight: 20 },
  formPrompt: { minHeight: 180, fontFamily: 'monospace', fontSize: 13, lineHeight: 20 },
  formActions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: spacing.sm, flexWrap: 'wrap' },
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
