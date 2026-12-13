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
import { CategoryFilters } from '@/components/category-filters';
import { FormFooterAction } from '@/components/form-footer-action';
import { InnerBackButton } from '@/components/inner-back-button';
import { loadCommandLibrary, commandShareUrl, type Command } from '@/lib/commands';
import { highlightCommand } from '@/lib/command-highlighting';
import { useAppearance } from '@/providers/appearance-provider';
import { useAuth } from '@/providers/auth-provider';
import { brand, commandPalettes, dashboard, libraryPalettes, lightInnerCard, palettes, type LibraryColors } from '@/theme/colors';

type EditableCommand = Command & { isPinned?: boolean };
type Library = EditableCommand[];
type NewCommandDraft = { title: string; command: string; category: string; isPinned: boolean };
type CommandPayload = NewCommandDraft & { id?: string };
const { spacing, radius, size, typography } = dashboard;
const environmentLabels = [
  ['github', 'Git'], ['npm', 'npm'], ['linux', 'Linux'],
  ['docker', 'Docker'], ['database', 'SQL'], ['other', 'CLI'],
] as const;

const normalize = (value: string) => value.trim().toLowerCase();
const apiUrl = process.env.EXPO_PUBLIC_API_URL?.trim().replace(/\/+$/, '') ?? '';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isCommandResponse(value: unknown): value is EditableCommand {
  return isRecord(value) && typeof value.id === 'string' && typeof value.command === 'string' &&
    typeof value.category === 'string' &&
    (value.title === undefined || typeof value.title === 'string') &&
    (value.isPinned === undefined || typeof value.isPinned === 'boolean');
}

async function postCommand(token: string, command: CommandPayload): Promise<EditableCommand> {
  if (!/^https:\/\/[^\s]+$/i.test(apiUrl)) throw new Error('Commands are not connected yet.');

  const response = await fetch(`${apiUrl}/api/commands`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
    credentials: 'omit',
    redirect: 'error',
    body: JSON.stringify(command),
  });
  const result: unknown = await response.json().catch(() => null);

  if (response.status === 401) {
    throw new Error('Your session has expired. Sign in again to save your command.');
  }
  if (!response.ok) {
    const message = isRecord(result) && typeof result.error === 'string' ? result.error : '';
    throw new Error(response.status === 400 && message ? message : 'Could not save command. Please try again.');
  }
  if (!isRecord(result) || result.success !== true || !isCommandResponse(result.item)) {
    throw new Error('The server returned an unexpected Commands response.');
  }
  return result.item;
}

async function deleteCommandRequest(token: string, id: string, signal: AbortSignal): Promise<void> {
  if (!/^https:\/\/[^\s]+$/i.test(apiUrl)) throw new Error('Commands are not connected yet.');

  const response = await fetch(`${apiUrl}/api/commands?id=${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
    credentials: 'omit',
    redirect: 'error',
    signal,
  });
  const result: unknown = await response.json().catch(() => null);

  if (!response.ok) {
    if (response.status === 401) throw new Error('Your session has expired. Sign in again to delete this command.');
    if (response.status === 400 && isRecord(result) && typeof result.error === 'string') throw new Error(result.error);
    if (response.status >= 500) throw new Error('Could not delete the command right now. Please try again later.');
    throw new Error('Could not delete the command. Please try again.');
  }
  if (!isRecord(result) || result.success !== true) {
    throw new Error('The server returned an unexpected response. Please try again.');
  }
}

export default function Commands() {
  const { session } = useAuth();
  if (!session) return <Redirect href="/login" />;
  return <CommandLibrary key={session.user.id} token={session.token} />;
}

function CommandLibrary({ token }: { token: string }) {
  const { appearance } = useAppearance();
  const colors = libraryPalettes[appearance];
  const commandColors = commandPalettes[appearance];
  const errorColor = palettes[appearance].error;
  const insets = useSafeAreaInsets();
  const [library, setLibrary] = useState<Library | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<string | null>(null);
  const [shareStatus, setShareStatus] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [editingCommand, setEditingCommand] = useState<EditableCommand | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<EditableCommand | null>(null);
  const [deleteError, setDeleteError] = useState('');
  const [deletingCommand, setDeletingCommand] = useState(false);
  const [savingCommand, setSavingCommand] = useState(false);
  const [createError, setCreateError] = useState('');
  const [draft, setDraft] = useState<NewCommandDraft>({ title: '', command: '', category: 'github', isPinned: false });
  const [addingCustomEnvironment, setAddingCustomEnvironment] = useState(false);
  const [customEnvironment, setCustomEnvironment] = useState('');
  const request = useRef<AbortController | null>(null);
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
      const deleteController = deleteRequest.current;
      deleteRequest.current = null;
      deleteController?.abort();
    };
  }, [refresh]);

  const categories = new Map<string, string>(environmentLabels);
  const counts = new Map<string, number>();
  for (const item of library ?? []) {
    const key = normalize(item.category);
    if (!categories.has(key)) categories.set(key, item.category);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const formCategories = new Map(categories);
  const draftCategoryKey = normalize(draft.category);
  if (draftCategoryKey && !formCategories.has(draftCategoryKey)) {
    formCategories.set(draftCategoryKey, draft.category);
  }
  const activeCategory = category && categories.has(category) ? category : null;
  const query = normalize(search);
  const visible = (library ?? []).filter(item => {
    const key = normalize(item.category);
    return (!activeCategory || key === activeCategory) &&
      (!query || [item.title, item.command, item.category, categories.get(key)]
        .some(value => value?.toLowerCase().includes(query)));
  });

  function categoryValue(id: string) {
    const builtIn = environmentLabels.find(([value]) => value === id);
    return builtIn?.[0] ?? categories.get(id) ?? id;
  }

  function openCreate() {
    setEditingCommand(null);
    setDraft({ title: '', command: '', category: category ? categoryValue(category) : 'github', isPinned: false });
    setCustomEnvironment('');
    setAddingCustomEnvironment(false);
    setCreateError('');
    setShareStatus('');
    setCreateOpen(true);
  }

  function openEdit(item: EditableCommand) {
    setEditingCommand(item);
    setDraft({
      title: item.title ?? '',
      command: item.command,
      category: item.category || 'github',
      isPinned: Boolean(item.isPinned),
    });
    setCustomEnvironment('');
    setAddingCustomEnvironment(false);
    setCreateError('');
    setShareStatus('');
    setCreateOpen(true);
  }

  function closeCreate() {
    if (savingCommand) return;
    setCreateOpen(false);
    setEditingCommand(null);
    setCreateError('');
    setAddingCustomEnvironment(false);
    setCustomEnvironment('');
  }

  function openDelete(item: EditableCommand) {
    setDeleteError('');
    setDeleteTarget(item);
  }

  function closeDelete() {
    if (deletingCommand) return;
    setDeleteTarget(null);
    setDeleteError('');
  }

  function selectEnvironment(id: string | null) {
    if (!id) return;
    setDraft(current => ({ ...current, category: categoryValue(id) }));
    setAddingCustomEnvironment(false);
    setCustomEnvironment('');
    setCreateError('');
  }

  function confirmCustomEnvironment() {
    const clean = customEnvironment.trim();
    if (!clean) {
      setCreateError('Enter an environment name.');
      return;
    }
    const key = normalize(clean);
    const builtIn = environmentLabels.find(([id, label]) => normalize(id) === key || normalize(label) === key);
    const selected = builtIn?.[0] ?? categories.get(key) ?? clean;
    setDraft(current => ({ ...current, category: selected }));
    setCustomEnvironment('');
    setAddingCustomEnvironment(false);
    setCreateError('');
  }

  async function saveCommandDraft() {
    if (savingCommand) return;
    if (!draft.command.trim()) {
      setCreateError('Enter a command to save.');
      return;
    }

    setSavingCommand(true);
    setCreateError('');
    try {
      const saved = await postCommand(token, {
        ...(editingCommand ? { id: editingCommand.id } : {}),
        title: draft.title.trim(),
        command: draft.command.trim(),
        category: draft.category.trim() || 'github',
        isPinned: draft.isPinned,
      });
      setLibrary(current => {
        if (!current) return [saved];
        const updated = editingCommand
          ? current.map(item => item.id === editingCommand.id ? saved : item)
          : [saved, ...current];
        return updated.sort((left, right) => Number(Boolean(right.isPinned)) - Number(Boolean(left.isPinned)));
      });
      setCreateOpen(false);
      setEditingCommand(null);
      setDraft({ title: '', command: '', category: 'github', isPinned: false });
      setShareStatus(editingCommand ? 'Command updated.' : 'Command added.');
    } catch (cause) {
      setCreateError(cause instanceof Error && !(cause instanceof TypeError)
        ? cause.message : 'Could not save command. Check your connection and try again.');
    } finally {
      setSavingCommand(false);
    }
  }

  async function deleteCommand() {
    if (!deleteTarget || deletingCommand) return;
    const target = deleteTarget;
    const controller = new AbortController();
    deleteRequest.current = controller;
    const timeout = setTimeout(() => controller.abort(), 15000);
    setDeletingCommand(true);
    setDeleteError('');

    try {
      await deleteCommandRequest(token, target.id, controller.signal);
      if (deleteRequest.current !== controller) return;
      setLibrary(current => current ? current.filter(item => item.id !== target.id) : current);
      setDeleteTarget(null);
      setShareStatus('Command deleted.');
      void refresh();
    } catch (cause) {
      if (deleteRequest.current !== controller) return;
      if (controller.signal.aborted) {
        setDeleteError('Deleting timed out. Please try again.');
      } else if (cause instanceof TypeError) {
        setDeleteError('Cannot reach the server. Check your connection and try again.');
      } else {
        setDeleteError(cause instanceof Error ? cause.message : 'Could not delete the command. Please try again.');
      }
    } finally {
      clearTimeout(timeout);
      if (deleteRequest.current === controller) {
        deleteRequest.current = null;
        setDeletingCommand(false);
      }
    }
  }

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
  const searchSurface = { backgroundColor: colors.surface, borderColor: colors.searchBorder };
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
            <View style={styles.headingRow}>
              <View style={styles.heading}>
                <Text accessibilityRole="header" style={[typography.hero, { color: colors.heading }]}>Commands</Text>
                {library && <Text accessibilityLabel={`${library.length} saved commands`}
                  style={[styles.categoryBadge, codeSurface, text]}>{library.length}</Text>}
              </View>
              <CardIconAction
                colors={colors}
                accentColor="#BBA583"
                accentSurfaceColor="rgba(187, 165, 131, 0.16)"
                label="Add a command"
                hint="Opens the new command form."
                name={{ ios: 'plus', android: 'add', web: 'add' }}
                onPress={openCreate}
              />
            </View>
            <TextInput
              accessibilityLabel="Search commands"
              placeholder="Search commands"
              placeholderTextColor={colors.muted}
              value={search}
              onChangeText={setSearch}
              autoCorrect={false}
              style={[styles.search, searchSurface, text]}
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
              <Text style={[styles.categoryBadge, { color: categoryBadgeText, backgroundColor: categorySurface }]}>
                {categories.get(normalize(item.category))}
              </Text>
            </View>
            {!!item.title && <Text style={[typography.subtitle, styles.cardTitle, cardText]}>{item.title}</Text>}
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
              <CardIconAction
                colors={colors}
                label={`Edit ${item.title || 'command'}`}
                hint="Opens this command in the edit form."
                name={{ ios: 'pencil', android: 'edit', web: 'edit' }}
                onPress={() => openEdit(item)}
              />
              <CardIconAction
                colors={colors}
                label={`Delete ${item.title || 'command'}`}
                hint="Asks for confirmation before deleting this command."
                name={{ ios: 'trash', android: 'delete', web: 'delete' }}
                onPress={() => openDelete(item)}
              />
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
              <InnerBackButton label={editingCommand ? 'Cancel command edit' : 'Cancel new command'}
                appearance={appearance} onPress={closeCreate} />
              <Text accessibilityRole="header" style={[typography.projects, { color: colors.heading }]}>
                {editingCommand ? 'Edit Command' : 'New Command'}
              </Text>
              <View style={[styles.form, surface]}>
                <View style={styles.formField}>
                  <View style={styles.environmentHeader}>
                    <Text style={[styles.formLabel, muted]}>Environment</Text>
                    <Pressable accessibilityRole="button"
                      accessibilityLabel={addingCustomEnvironment ? 'Cancel custom environment' : 'Add a custom environment'}
                      onPress={() => {
                        setAddingCustomEnvironment(open => !open);
                        setCustomEnvironment('');
                        setCreateError('');
                      }}>
                      <Text style={[styles.customEnvironmentLabel, { color: appearance === 'dark' ? '#BBA583' : brand.deepBurgundy }]}>
                        {addingCustomEnvironment ? 'Cancel' : '+ Custom'}
                      </Text>
                    </Pressable>
                  </View>
                  {addingCustomEnvironment && (
                    <View style={styles.customEnvironmentRow}>
                      <TextInput
                        accessibilityLabel="Custom environment name"
                        placeholder="e.g. Python, AWS, Rust"
                        placeholderTextColor={colors.muted}
                        value={customEnvironment}
                        onChangeText={setCustomEnvironment}
                        editable={!savingCommand}
                        autoCapitalize="words"
                        returnKeyType="done"
                        onSubmitEditing={confirmCustomEnvironment}
                        style={[styles.formInput, styles.customEnvironmentInput, surface, text]}
                      />
                      <Action label="Add" colors={colors} onPress={confirmCustomEnvironment}
                        disabled={savingCommand || !customEnvironment.trim()} />
                    </View>
                  )}
                  <CategoryFilters appearance={appearance} selected={draftCategoryKey || null}
                    onSelect={selectEnvironment}
                    options={[...formCategories].map(([id, label]) => ({ id, label }))} />
                </View>
                <View style={styles.formField}>
                  <Text style={[styles.formLabel, muted]}>Command <Text style={{ color: errorColor }}>*</Text></Text>
                  <TextInput
                    accessibilityLabel="Command text"
                    placeholder="Enter a command to save"
                    placeholderTextColor={colors.muted}
                    value={draft.command}
                    onChangeText={command => setDraft(current => ({ ...current, command }))}
                    editable={!savingCommand}
                    autoCapitalize="none"
                    autoCorrect={false}
                    multiline
                    textAlignVertical="top"
                    style={[styles.formInput, styles.commandInput, surface, text]}
                  />
                </View>
                <View style={styles.formField}>
                  <Text style={[styles.formLabel, muted]}>What does this command do? (optional)</Text>
                  <TextInput
                    accessibilityLabel="What this command does, optional"
                    placeholder="Add a short description"
                    placeholderTextColor={colors.muted}
                    value={draft.title}
                    onChangeText={title => setDraft(current => ({ ...current, title }))}
                    editable={!savingCommand}
                    multiline
                    textAlignVertical="top"
                    style={[styles.formInput, styles.descriptionInput, surface, text]}
                  />
                </View>
                <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: draft.isPinned, disabled: savingCommand }}
                  disabled={savingCommand} onPress={() => setDraft(current => ({ ...current, isPinned: !current.isPinned }))}
                  style={styles.pinOption}>
                  <View style={styles.checkboxGlyph} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                    <SymbolView
                      name={draft.isPinned
                        ? { ios: 'checkmark.square.fill', android: 'check_box', web: 'check_box' }
                        : { ios: 'square', android: 'check_box_outline_blank', web: 'check_box_outline_blank' }}
                      tintColor={draft.isPinned ? colors.accent : colors.muted}
                      size={21}
                    />
                  </View>
                  <Text style={[typography.subtitle, text]}>Pin to top</Text>
                </Pressable>
                {!!createError && <Text selectable accessibilityRole="alert" accessibilityLiveRegion="polite"
                  style={[typography.subtitle, { color: errorColor }]}>{createError}</Text>}
                <View style={styles.formActions}>
                  <FormFooterAction label="Cancel" colors={colors} onPress={closeCreate} disabled={savingCommand} />
                  <FormFooterAction label={savingCommand ? 'Saving…' : editingCommand ? 'Update Command' : 'Add Command'} colors={colors}
                    onPress={() => void saveCommandDraft()} disabled={savingCommand} />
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
              <InnerBackButton label="Cancel command deletion" appearance={appearance} onPress={closeDelete} />
              <Text accessibilityRole="header" style={[typography.projects, { color: colors.heading }]}>Delete Command?</Text>
              <View style={[styles.form, surface]}>
                <Text style={[typography.subtitle, text]}>
                  Delete “{deleteTarget.title?.trim() || 'this command'}”? This action cannot be undone.
                </Text>
                {!!deleteError && <Text selectable accessibilityRole="alert" accessibilityLiveRegion="polite"
                  style={[typography.subtitle, { color: errorColor }]}>{deleteError}</Text>}
                <View style={styles.formActions}>
                  <FormFooterAction label="Cancel" colors={colors} onPress={closeDelete} disabled={deletingCommand} />
                  <FormFooterAction label={deletingCommand ? 'Deleting…' : 'Delete Command'} colors={colors}
                    onPress={() => void deleteCommand()} disabled={deletingCommand} labelColor={errorColor} />
                </View>
              </View>
            </ScrollView>
          </AuthBackground>
        </Modal>
      )}
    </View>
  );
}

function CardIconAction({ name, label, hint, colors, onPress, accentColor, accentSurfaceColor }: {
  name: ComponentProps<typeof SymbolView>['name'];
  label: string;
  hint?: string;
  colors: LibraryColors;
  onPress: () => void;
  accentColor?: string;
  accentSurfaceColor?: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      onPress={onPress}
      style={({ pressed }) => [styles.cardAction, pressed && { backgroundColor: colors.menu }]}
    >
      <View style={[styles.actionGlyph, {
        backgroundColor: accentSurfaceColor ?? colors.actionSurface,
        borderColor: accentColor ?? colors.border,
      }]}
        accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <SymbolView name={name} tintColor={accentColor ?? colors.accent} size={17} />
      </View>
    </Pressable>
  );
}

function Action({ label, colors, onPress, disabled = false, destructiveColor }: {
  label: string; colors: LibraryColors; onPress: () => void; disabled?: boolean; destructiveColor?: string;
}) {
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled} onPress={onPress}
      style={({ pressed }) => [styles.action, disabled && styles.actionDisabled, {
        borderColor: destructiveColor ?? colors.border,
        backgroundColor: pressed && !disabled ? colors.menu : colors.surface,
      }]}>
      <Text style={[styles.actionLabel, { color: destructiveColor ?? colors.text }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { width: '100%', maxWidth: 720, alignSelf: 'center', gap: spacing.compact },
  group: { gap: spacing.sm },
  headingRow: { minHeight: size.target, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  search: { minHeight: size.target, paddingHorizontal: spacing.compact, paddingVertical: spacing.sm, borderWidth: 1, borderRadius: radius.badge, fontSize: 16 },
  heading: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  emptyCard: { alignItems: 'center', padding: spacing.lg, borderRadius: radius.tile, borderWidth: StyleSheet.hairlineWidth },
  form: { padding: spacing.compact, borderRadius: radius.tile, borderWidth: StyleSheet.hairlineWidth, gap: spacing.md },
  formField: { gap: spacing.xs },
  formLabel: { fontSize: 13, lineHeight: 18, fontWeight: '600' },
  formInput: { minHeight: size.target, paddingHorizontal: spacing.compact, paddingVertical: spacing.sm, borderWidth: 1, borderRadius: radius.badge, fontSize: 14 },
  commandInput: { minHeight: 112, fontFamily: Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' }), fontSize: 13, lineHeight: 21 },
  descriptionInput: { minHeight: 76, lineHeight: 20 },
  environmentHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  customEnvironmentLabel: { fontSize: 12, lineHeight: 18, fontWeight: '600', paddingHorizontal: spacing.xs, paddingVertical: spacing.xs },
  customEnvironmentRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  customEnvironmentInput: { flex: 1, minWidth: 0 },
  pinOption: { minHeight: size.target, flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  checkboxGlyph: { width: size.target - spacing.xs, height: size.target - spacing.xs, alignItems: 'center', justifyContent: 'center' },
  formActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: spacing.sm, paddingTop: spacing.sm },
  commandCard: { padding: spacing.compact, gap: spacing.sm, borderRadius: radius.tile, borderWidth: StyleSheet.hairlineWidth },
  cardHeading: { paddingRight: size.target * 4, minHeight: size.target, alignItems: 'flex-start', justifyContent: 'center' },
  cardTitle: { alignSelf: 'stretch', fontSize: 12 },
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
  actionDisabled: { opacity: 0.55 },
});
