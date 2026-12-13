import { useCallback, useRef, useState } from 'react';
import * as Clipboard from 'expo-clipboard';
import { Redirect, router, useFocusEffect } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import {
  ActivityIndicator, AppState, FlatList, Keyboard, KeyboardAvoidingView, Linking, Modal, Platform,
  Pressable, ScrollView, StyleSheet, Text, TextInput, View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AuthBackground } from '@/components/auth-background';
import { FormFooterAction } from '@/components/form-footer-action';
import { InnerBackButton } from '@/components/inner-back-button';
import { loadCredentials, type Credential } from '@/lib/passwords';
import { useAppearance } from '@/providers/appearance-provider';
import { useAuth } from '@/providers/auth-provider';
import { dashboard, darkMaterial, libraryPalettes, palettes, type LibraryColors } from '@/theme/colors';
import { getProjectPreviewCardSurfaces } from '@/theme/project-preview-card';

const { spacing, radius, size, typography } = dashboard;
const maskedPassword = '••••••••';

type NewCredentialDraft = { projectName: string; url: string; identifier: string; password: string };
type CredentialPayload = NewCredentialDraft & { id?: string };
const emptyCredentialDraft = (): NewCredentialDraft => ({ projectName: '', url: '', identifier: '', password: '' });
const apiUrl = process.env.EXPO_PUBLIC_API_URL?.trim().replace(/\/+$/, '') ?? '';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isSavedCredential(value: unknown): value is Credential & { password: string } {
  if (!isRecord(value)) return false;
  return typeof value.id === 'string' && typeof value.projectName === 'string' &&
    typeof value.url === 'string' && typeof value.identifier === 'string' && typeof value.password === 'string';
}

async function postCredential(token: string, draft: CredentialPayload, signal: AbortSignal): Promise<Credential> {
  if (!/^https:\/\/[^\s]+$/i.test(apiUrl)) throw new Error('Passwords are not connected yet.');

  let response: Response;
  try {
    response = await fetch(`${apiUrl}/api/passwords`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/json',
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store',
      },
      credentials: 'omit',
      redirect: 'error',
      signal,
      body: JSON.stringify(draft),
    });
  } catch {
    if (signal.aborted) throw new Error('The save request was cancelled.');
    throw new Error('Could not connect to Passwords. Please try again.');
  }

  const result: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    if (response.status === 401) throw new Error('Your session has expired. Sign in again to save a password.');
    if (response.status === 400 && isRecord(result) && typeof result.error === 'string') throw new Error(result.error);
    if (response.status >= 500) throw new Error('Could not save the password right now. Please try again later.');
    throw new Error('Could not save the password. Please try again.');
  }
  if (!isRecord(result) || result.success !== true || !isSavedCredential(result.item)) {
    throw new Error('The server returned an unexpected Passwords response.');
  }
  const { id, projectName, url, identifier } = result.item;
  return { id, projectName, url, identifier };
}

async function deleteCredentialRequest(token: string, id: string, signal: AbortSignal): Promise<void> {
  if (!/^https:\/\/[^\s]+$/i.test(apiUrl)) throw new Error('Passwords are not connected yet.');

  let response: Response;
  try {
    response = await fetch(`${apiUrl}/api/passwords?id=${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/json', 'Cache-Control': 'no-store' },
      credentials: 'omit',
      redirect: 'error',
      signal,
    });
  } catch {
    if (signal.aborted) throw new Error('The delete request was cancelled.');
    throw new Error('Could not connect to Passwords. Please try again.');
  }

  const result: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    if (response.status === 401) throw new Error('Your session has expired. Sign in again to delete credentials.');
    if (response.status === 400 && isRecord(result) && typeof result.error === 'string') throw new Error(result.error);
    if (response.status >= 500) throw new Error('Could not delete the credentials right now. Please try again later.');
    throw new Error('Could not delete the credentials. Please try again.');
  }
  if (!isRecord(result) || result.success !== true) {
    throw new Error('The server returned an unexpected Passwords response.');
  }
}

function websiteLink(value: string) {
  try {
    const url = new URL(value.trim());
    return (url.protocol === 'https:' || url.protocol === 'http:') &&
      url.hostname && !url.username && !url.password ? url.href : undefined;
  } catch {
    return undefined;
  }
}

export default function Passwords() {
  const { session } = useAuth();
  if (!session) return <Redirect href="/login" />;
  return <PasswordList key={session.user.id} token={session.token} />;
}

function PasswordList({ token }: { token: string }) {
  const { appearance } = useAppearance();
  const colors = libraryPalettes[appearance];
  const errorColor = palettes[appearance].error;
  const insets = useSafeAreaInsets();
  const [credentials, setCredentials] = useState<Credential[] | null>(null);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');
  const [revealedId, setRevealedId] = useState<string | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [editingCredential, setEditingCredential] = useState<Credential | null>(null);
  const [savingCredential, setSavingCredential] = useState(false);
  const [addError, setAddError] = useState('');
  const [draft, setDraft] = useState<NewCredentialDraft>(emptyCredentialDraft);
  const [showFormPassword, setShowFormPassword] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Credential | null>(null);
  const [deleteError, setDeleteError] = useState('');
  const [deletingCredential, setDeletingCredential] = useState(false);
  const request = useRef<AbortController | null>(null);
  const saveRequest = useRef<AbortController | null>(null);
  const deleteRequest = useRef<AbortController | null>(null);
  const passwords = useRef(new Map<string, string>());
  const active = useRef(false);

  const discardSecrets = useCallback(() => {
    const pending = request.current;
    request.current = null;
    pending?.abort();
    const pendingSave = saveRequest.current;
    saveRequest.current = null;
    pendingSave?.abort();
    const pendingDelete = deleteRequest.current;
    deleteRequest.current = null;
    pendingDelete?.abort();
    passwords.current.clear();
  }, []);

  const clearList = useCallback(() => {
    discardSecrets();
    setRevealedId(null);
    setCredentials(null);
    setStatus('');
    setError('');
    setAddOpen(false);
    setEditingCredential(null);
    setSavingCredential(false);
    setAddError('');
    setDraft(emptyCredentialDraft());
    setShowFormPassword(false);
    setDeleteTarget(null);
    setDeleteError('');
    setDeletingCredential(false);
  }, [discardSecrets]);

  const refresh = useCallback(async () => {
    if (!active.current) return;
    clearList();
    const controller = new AbortController();
    request.current = controller;
    const timeout = setTimeout(() => controller.abort(), 15000);

    try {
      const result = await loadCredentials(token, controller.signal);
      if (request.current === controller && active.current && !controller.signal.aborted) {
        passwords.current = result.passwords;
        setCredentials(result.credentials);
      } else {
        result.passwords.clear();
        if (request.current === controller) setError('The request timed out. Please try again.');
      }
    } catch (cause) {
      if (request.current === controller) {
        setError(controller.signal.aborted
          ? 'The request timed out. Please try again.'
          : cause instanceof Error ? cause.message : 'Could not load Passwords. Please try again.');
      }
    } finally {
      clearTimeout(timeout);
      if (request.current === controller) request.current = null;
    }
  }, [clearList, token]);

  useFocusEffect(useCallback(() => {
    function updateActivity(isActive: boolean) {
      if (active.current === isActive) return;
      active.current = isActive;
      if (isActive) void refresh();
      else clearList();
    }

    const subscription = AppState.addEventListener('change', state => updateActivity(state === 'active'));
    const blur = Platform.OS === 'android' ? AppState.addEventListener('blur', () => updateActivity(false)) : undefined;
    const focus = Platform.OS === 'android'
      ? AppState.addEventListener('focus', () => updateActivity(AppState.currentState === 'active'))
      : undefined;
    updateActivity(AppState.currentState === 'active' || AppState.currentState === null);

    return () => {
      active.current = false;
      subscription.remove();
      blur?.remove();
      focus?.remove();
      clearList();
    };
  }, [clearList, refresh]));

  async function copyCredential(item: Credential, kind: 'identifier' | 'password') {
    if (!active.current) return;
    const secret = kind === 'password';
    if (secret && Platform.OS === 'web') return;
    const value = secret ? passwords.current.get(item.id) : item.identifier;
    if (value === undefined) return;
    const currentPasswords = passwords.current;
    setStatus('');
    try {
      const copied = await Clipboard.setStringAsync(value, {
        android: { isSensitive: true },
        ...(secret && { ios: { localOnly: true, expiresAt: new Date(Date.now() + 30000) } }),
      });
      if (!copied) throw new Error('Clipboard unavailable');
      if (active.current && currentPasswords === passwords.current && currentPasswords.has(item.id)) {
        setStatus(secret ? 'Password copied.' : 'Account ID copied.');
      }
    } catch {
      if (active.current && currentPasswords === passwords.current && currentPasswords.has(item.id)) {
        setStatus('Could not copy. Please try again.');
      }
    }
  }

  function openAdd() {
    setEditingCredential(null);
    setDraft(emptyCredentialDraft());
    setAddError('');
    setShowFormPassword(false);
    setStatus('');
    setAddOpen(true);
  }

  function openEdit(item: Credential) {
    const password = passwords.current.get(item.id);
    if (password === undefined) {
      setStatus('Password unavailable. Refresh the list and try again.');
      return;
    }
    setEditingCredential(item);
    setDraft({ projectName: item.projectName, url: item.url, identifier: item.identifier, password });
    setAddError('');
    setShowFormPassword(false);
    setStatus('');
    setAddOpen(true);
  }

  function closeAdd() {
    if (savingCredential) return;
    setAddOpen(false);
    setEditingCredential(null);
    setDraft(emptyCredentialDraft());
    setAddError('');
    setShowFormPassword(false);
  }

  async function saveCredentialDraft() {
    if (savingCredential) return;
    if (!draft.projectName.trim() || !draft.identifier.trim() || !draft.password) {
      setAddError('Enter a project or service, account ID, and password.');
      return;
    }

    Keyboard.dismiss();
    const controller = new AbortController();
    saveRequest.current = controller;
    const timeout = setTimeout(() => controller.abort(), 15000);
    setSavingCredential(true);
    setAddError('');

    try {
      const saved = await postCredential(token, {
        ...(editingCredential ? { id: editingCredential.id } : {}),
        projectName: draft.projectName.trim(),
        url: draft.url.trim(),
        identifier: draft.identifier.trim(),
        password: draft.password,
      }, controller.signal);
      if (saveRequest.current !== controller || !active.current || controller.signal.aborted) return;

      if (editingCredential && editingCredential.id !== saved.id) passwords.current.delete(editingCredential.id);
      passwords.current.set(saved.id, draft.password);
      setCredentials(current => editingCredential
        ? (current ?? []).map(item => item.id === editingCredential.id ? saved : item)
        : [saved, ...(current ?? [])]);
      setAddOpen(false);
      setEditingCredential(null);
      setDraft(emptyCredentialDraft());
      setAddError('');
      setShowFormPassword(false);
      setStatus(editingCredential ? 'Password updated.' : 'Password added.');
    } catch (cause) {
      if (saveRequest.current !== controller) return;
      setDraft(current => ({ ...current, password: '' }));
      setShowFormPassword(false);
      setAddError(controller.signal.aborted
        ? 'Saving timed out. Please try again.'
        : cause instanceof Error ? cause.message : 'Could not save the password. Please try again.');
    } finally {
      clearTimeout(timeout);
      if (saveRequest.current === controller) {
        saveRequest.current = null;
        setSavingCredential(false);
      }
    }
  }

  function openDelete(item: Credential) {
    setDeleteTarget(item);
    setDeleteError('');
    setStatus('');
  }

  function closeDelete() {
    if (deletingCredential) return;
    setDeleteTarget(null);
    setDeleteError('');
  }

  async function deleteCredential() {
    if (!deleteTarget || deletingCredential) return;
    const target = deleteTarget;
    const controller = new AbortController();
    deleteRequest.current = controller;
    const timeout = setTimeout(() => controller.abort(), 15000);
    setDeletingCredential(true);
    setDeleteError('');

    try {
      await deleteCredentialRequest(token, target.id, controller.signal);
      if (deleteRequest.current !== controller || !active.current || controller.signal.aborted) return;

      passwords.current.delete(target.id);
      setCredentials(current => (current ?? []).filter(item => item.id !== target.id));
      setRevealedId(current => current === target.id ? null : current);
      setDeleteTarget(null);
      setStatus('Password deleted.');
    } catch (cause) {
      if (deleteRequest.current !== controller) return;
      setDeleteError(controller.signal.aborted
        ? 'Deleting timed out. Please try again.'
        : cause instanceof Error ? cause.message : 'Could not delete the credentials. Please try again.');
    } finally {
      clearTimeout(timeout);
      if (deleteRequest.current === controller) {
        deleteRequest.current = null;
        setDeletingCredential(false);
      }
    }
  }

  const query = search.trim().toLowerCase();
  const shown = (credentials ?? []).filter(item =>
    [item.projectName, item.url, item.identifier].some(field => field.toLowerCase().includes(query)),
  );
  const surface = { backgroundColor: colors.surface, borderColor: colors.border };
  const searchSurface = { backgroundColor: colors.surface, borderColor: colors.searchBorder };
  const inset = { backgroundColor: colors.inset, borderColor: colors.border };
  const previewCardSurfaces = getProjectPreviewCardSurfaces(colors, appearance);
  const text = { color: colors.text };
  const muted = { color: colors.muted };

  return (
    <>
    <FlatList
      data={shown}
      keyExtractor={item => item.id}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={[styles.content, {
        paddingTop: insets.top + spacing.compact, paddingBottom: insets.bottom + spacing.lg,
        paddingLeft: insets.left + spacing.md, paddingRight: insets.right + spacing.md,
      }]}
      ListHeaderComponent={
        <View style={styles.group}>
          <InnerBackButton label="Back to Home" appearance={appearance}
            onPress={() => router.canGoBack() ? router.back() : router.replace('/welcome')} />
          <View style={styles.headingRow}>
            <View style={styles.heading}>
              <Text accessibilityRole="header" style={[typography.hero, { color: colors.heading }]}>Passwords</Text>
              {credentials && (
                <Text accessibilityLabel={`${credentials.length} saved credentials`}
                  style={[styles.count, inset, text]}>{credentials.length}</Text>
              )}
            </View>
            <AddPasswordButton colors={colors} onPress={openAdd} />
          </View>
          <TextInput accessibilityLabel="Search credentials" placeholder="Search credentials"
            placeholderTextColor={colors.muted} value={search} onChangeText={setSearch}
            autoCorrect={false} style={[styles.search, searchSurface, text]} />
          {!!error && (
            <View style={styles.group}>
              <Text accessibilityRole="alert" style={[typography.subtitle, text]}>{error}</Text>
              <VaultAction label="Try again" colors={colors} onPress={() => void refresh()} />
            </View>
          )}
          {!!status && <Text accessibilityLiveRegion="polite" style={[typography.subtitle, muted]}>{status}</Text>}
        </View>
      }
      ListEmptyComponent={credentials === null
        ? error ? undefined : <ActivityIndicator accessibilityLabel="Loading passwords" color={colors.accent} />
        : <View style={[styles.emptyCard, surface]}>
            <Text style={[typography.subtitle, muted]}>
              {credentials.length ? 'No matching credentials.' : 'No passwords saved yet.'}
            </Text>
          </View>}
      renderItem={({ item }) => {
        const password = active.current && revealedId === item.id ? passwords.current.get(item.id) : undefined;
        const revealed = password !== undefined;
        const website = websiteLink(item.url);
        return (
          <View style={[styles.card, previewCardSurfaces.outer]}>
            <View style={styles.cardHeaderRow}>
              <View style={styles.cardHeadingContent}>
                <Text style={[typography.tile, { color: colors.cardText }]}>{item.projectName}</Text>
                {website ? (
                  <Pressable accessibilityRole="link" accessibilityLabel={`Open website for ${item.projectName}`}
                    style={({ pressed }) => [styles.websiteLink, pressed && styles.pressed]}
                    onPress={() => {
                      void Linking.openURL(website).catch(() => {
                        if (active.current) setStatus('Could not open the website.');
                      });
                    }}>
                    <Text style={[styles.websiteText, { color: colors.accent }]}>{item.url}</Text>
                    <SymbolView name={{ ios: 'arrow.up.right.square', android: 'open_in_new', web: 'open_in_new' }}
                      tintColor={colors.accent} size={12} />
                  </Pressable>
                ) : !!item.url && <Text style={[styles.websiteText, muted]}>{item.url}</Text>}
              </View>
              <View style={styles.cardActions}>
                <VaultAction label="Edit password" hint={`Edits credentials for ${item.projectName}.`}
                  colors={colors} icon="edit" onPress={() => openEdit(item)} />
                <VaultAction label="Delete password" hint={`Deletes credentials for ${item.projectName}.`}
                  colors={colors} icon="delete" onPress={() => openDelete(item)} />
              </View>
            </View>
            <View style={[styles.inset, previewCardSurfaces.inner, !!item.url && styles.accountAfterWebsite]}>
              <View style={[styles.fieldHeader, { borderBottomColor: previewCardSurfaces.inner.borderColor }]}>
                <Text style={[styles.fieldLabel, muted]}>ACCOUNT ID</Text>
                <VaultAction label="Copy ID" colors={colors} copyIcon onPress={() => void copyCredential(item, 'identifier')} />
              </View>
              <Text selectable style={[styles.credentialText, text]}>{item.identifier}</Text>
            </View>
            <View style={[styles.inset, previewCardSurfaces.inner]}>
              <View style={[styles.fieldHeader, { borderBottomColor: previewCardSurfaces.inner.borderColor }]}>
                <Text style={[styles.fieldLabel, muted]}>PASSWORD</Text>
                <View style={styles.fieldActions}>
                  <VaultAction label={revealed ? 'Hide' : 'Show'} colors={colors}
                    hint={revealed ? 'Masks the password.' : 'Reveals the password on screen.'}
                    onPress={() => {
                      if (active.current && passwords.current.has(item.id)) {
                        setRevealedId(revealed ? null : item.id);
                      }
                    }} />
                  {Platform.OS !== 'web' && (
                    <VaultAction label="Copy password" colors={colors} copyIcon
                      hint="Copies the password to your system clipboard."
                      onPress={() => void copyCredential(item, 'password')} />
                  )}
                </View>
              </View>
              <Text accessibilityLabel={revealed ? undefined : 'Password hidden'}
                style={[styles.credentialText, text]}>{password ?? maskedPassword}</Text>
            </View>
          </View>
        );
      }}
    />
    <Modal visible={addOpen} onRequestClose={closeAdd} animationType="none">
      <AuthBackground>
        <KeyboardAvoidingView style={styles.modalScreen} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
          <ScrollView
            accessibilityViewIsModal
            onAccessibilityEscape={closeAdd}
            contentInsetAdjustmentBehavior="automatic"
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={[styles.content, {
              paddingTop: insets.top + spacing.compact, paddingBottom: insets.bottom + spacing.lg,
              paddingLeft: insets.left + spacing.md, paddingRight: insets.right + spacing.md,
            }]}
          >
            <InnerBackButton label={editingCredential ? 'Cancel editing a password' : 'Cancel adding a password'}
              appearance={appearance} onPress={closeAdd} />
            <Text accessibilityRole="header" style={[typography.projects, { color: colors.heading }]}>
              {editingCredential ? 'Edit Password' : 'Add Password'}
            </Text>
            <View style={[styles.form, surface]}>
              <View style={styles.formField}>
                <Text style={[styles.formLabel, muted]}>Project / Service <Text style={{ color: errorColor }}>*</Text></Text>
                <TextInput
                  accessibilityLabel="Project or service"
                  placeholder="e.g. Supabase, AWS, GitHub"
                  placeholderTextColor={colors.muted}
                  value={draft.projectName}
                  onChangeText={projectName => setDraft(current => ({ ...current, projectName }))}
                  editable={!savingCredential}
                  autoCapitalize="words"
                  autoCorrect={false}
                  style={[styles.formInput, surface, text]}
                />
              </View>
              <View style={styles.formField}>
                <Text style={[styles.formLabel, muted]}>URL (optional)</Text>
                <TextInput
                  accessibilityLabel="Website URL, optional"
                  placeholder="https://..."
                  placeholderTextColor={colors.muted}
                  value={draft.url}
                  onChangeText={url => setDraft(current => ({ ...current, url }))}
                  editable={!savingCredential}
                  autoCapitalize="none"
                  autoCorrect={false}
                  keyboardType="url"
                  style={[styles.formInput, surface, text]}
                />
              </View>
              <View style={styles.formField}>
                <Text style={[styles.formLabel, muted]}>Username / Email <Text style={{ color: errorColor }}>*</Text></Text>
                <TextInput
                  accessibilityLabel="Username or email"
                  placeholder="admin@example.com"
                  placeholderTextColor={colors.muted}
                  value={draft.identifier}
                  onChangeText={identifier => setDraft(current => ({ ...current, identifier }))}
                  editable={!savingCredential}
                  autoCapitalize="none"
                  autoCorrect={false}
                  style={[styles.formInput, surface, text]}
                />
              </View>
              <View style={styles.formField}>
                <View style={styles.formPasswordHeader}>
                  <Text style={[styles.formLabel, muted]}>Password <Text style={{ color: errorColor }}>*</Text></Text>
                  <VaultAction label={showFormPassword ? 'Hide' : 'Show'} colors={colors}
                    hint={showFormPassword ? 'Hides the password entry.' : 'Shows the password entry.'}
                    disabled={savingCredential}
                    onPress={() => setShowFormPassword(value => !value)} />
                </View>
                <TextInput
                  accessibilityLabel="Password"
                  placeholder="Password"
                  placeholderTextColor={colors.muted}
                  value={draft.password}
                  onChangeText={password => setDraft(current => ({ ...current, password }))}
                  editable={!savingCredential}
                  secureTextEntry={!showFormPassword}
                  autoCapitalize="none"
                  autoCorrect={false}
                  style={[styles.formInput, styles.formPasswordInput, surface, text]}
                />
              </View>
              {!!addError && <Text selectable accessibilityRole="alert" accessibilityLiveRegion="polite"
                style={[typography.subtitle, { color: errorColor }]}>{addError}</Text>}
              <View style={styles.formActions}>
                <FormFooterAction label="Cancel" colors={colors} disabled={savingCredential} onPress={closeAdd} />
                <FormFooterAction label={savingCredential ? 'Saving…' : editingCredential ? 'Save Changes' : 'Add Password'} colors={colors}
                  disabled={savingCredential} onPress={() => void saveCredentialDraft()} />
              </View>
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </AuthBackground>
    </Modal>
    <Modal visible={deleteTarget !== null} onRequestClose={closeDelete} animationType="none">
      <AuthBackground>
        <KeyboardAvoidingView style={styles.modalScreen} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
          <ScrollView
            accessibilityViewIsModal
            onAccessibilityEscape={closeDelete}
            contentInsetAdjustmentBehavior="automatic"
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={[styles.content, {
              paddingTop: insets.top + spacing.compact, paddingBottom: insets.bottom + spacing.lg,
              paddingLeft: insets.left + spacing.md, paddingRight: insets.right + spacing.md,
            }]}
          >
            <InnerBackButton label="Cancel deleting a password" appearance={appearance} onPress={closeDelete} />
            <Text accessibilityRole="header" style={[typography.projects, { color: colors.heading }]}>Delete Password?</Text>
            <View style={[styles.form, surface]}>
              <Text style={[typography.subtitle, text]}>
                Delete credentials for “{deleteTarget?.projectName ?? ''}”? This action cannot be undone.
              </Text>
              {!!deleteError && <Text selectable accessibilityRole="alert" accessibilityLiveRegion="polite"
                style={[typography.subtitle, { color: errorColor }]}>{deleteError}</Text>}
              <View style={styles.formActions}>
                <FormFooterAction label="Cancel" colors={colors} disabled={deletingCredential} onPress={closeDelete} />
                <FormFooterAction label={deletingCredential ? 'Deleting…' : 'Delete Password'} colors={colors}
                  labelColor={errorColor} disabled={deletingCredential} onPress={() => void deleteCredential()} />
              </View>
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </AuthBackground>
    </Modal>
    </>
  );
}

function VaultAction({ label, hint, colors, onPress, copyIcon, icon, iconColor, labelColor, disabled = false }: {
  label: string; hint?: string; colors: LibraryColors; onPress: () => void; copyIcon?: boolean;
  icon?: 'edit' | 'delete'; iconColor?: string; labelColor?: string; disabled?: boolean;
}) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityHint={hint}
      accessibilityState={{ disabled }} disabled={disabled} onPress={onPress}
      style={({ pressed }) => [styles.action, disabled && styles.disabled, pressed && !disabled && styles.pressed]}>
      {copyIcon || icon
        ? <View style={[styles.actionIcon, { backgroundColor: colors.actionSurface }]}>
            <SymbolView
              name={copyIcon
                ? { ios: 'doc.on.doc', android: 'content_copy', web: 'content_copy' }
                : icon === 'edit'
                  ? { ios: 'pencil', android: 'edit', web: 'edit' }
                  : { ios: 'trash', android: 'delete', web: 'delete' }}
              tintColor={iconColor ?? colors.accent} size={16} />
          </View>
        : <Text style={[styles.actionLabel, { color: labelColor ?? colors.accent, backgroundColor: colors.actionSurface }]}>{label}</Text>}
    </Pressable>
  );
}

function AddPasswordButton({ colors, onPress }: { colors: LibraryColors; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel="Add Password"
      accessibilityHint="Opens the new password form." onPress={onPress}
      style={({ pressed }) => [styles.headerAddButton, pressed && { backgroundColor: colors.menu }]}>
      <View style={styles.headerAddGlyph} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <SymbolView name={{ ios: 'plus', android: 'add', web: 'add' }}
          tintColor={darkMaterial.brushedGold} size={18} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  modalScreen: { flex: 1 },
  content: { width: '100%', maxWidth: 720, alignSelf: 'center', gap: spacing.compact },
  group: { gap: spacing.sm },
  headingRow: { minHeight: size.target, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  heading: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  count: { paddingHorizontal: spacing.sm, paddingVertical: spacing.xs, borderRadius: radius.badge, fontSize: 12, fontWeight: '600', overflow: 'hidden' },
  search: { minHeight: size.target, paddingHorizontal: spacing.compact, paddingVertical: spacing.sm, borderWidth: 1, borderRadius: radius.badge, fontSize: 16 },
  emptyCard: { alignItems: 'center', padding: spacing.lg, borderRadius: radius.tile, borderWidth: StyleSheet.hairlineWidth },
  form: { padding: spacing.compact, borderRadius: radius.tile, borderWidth: StyleSheet.hairlineWidth, gap: spacing.md },
  formField: { gap: spacing.xs },
  formLabel: { fontSize: 13, lineHeight: 18, fontWeight: '600' },
  formPasswordHeader: { minHeight: size.target, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  formInput: { minHeight: size.target, paddingHorizontal: spacing.compact, paddingVertical: spacing.sm, borderWidth: 1, borderRadius: radius.badge, fontSize: 14 },
  formPasswordInput: { fontFamily: Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' }) },
  formActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: spacing.sm, flexWrap: 'wrap', paddingTop: spacing.sm },
  headerAddButton: { width: size.target, height: size.target, alignItems: 'center', justifyContent: 'center', borderRadius: radius.badge },
  headerAddGlyph: { width: 34, height: 34, borderRadius: radius.badge, borderWidth: StyleSheet.hairlineWidth, borderColor: darkMaterial.brushedGold, backgroundColor: 'rgba(187, 165, 131, 0.16)', alignItems: 'center', justifyContent: 'center' },
  card: { padding: spacing.compact, gap: spacing.sm, borderRadius: radius.tile, borderWidth: StyleSheet.hairlineWidth },
  cardHeaderRow: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.xs },
  cardHeadingContent: { flex: 1, minWidth: 0 },
  cardActions: { flexShrink: 0, flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', gap: spacing.xs },
  websiteLink: { minHeight: 44, alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: spacing.xs, maxWidth: '100%' },
  websiteText: { flexShrink: 1, fontSize: 12, lineHeight: 17 },
  accountAfterWebsite: { marginTop: -spacing.xs },
  inset: { padding: 14, gap: spacing.xs, borderWidth: StyleSheet.hairlineWidth, borderRadius: 14 },
  credentialText: { fontSize: 14, lineHeight: 18 },
  fieldHeader: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: StyleSheet.hairlineWidth },
  fieldLabel: { fontSize: 11, lineHeight: 16, fontWeight: '600', letterSpacing: 1 },
  fieldActions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm },
  action: { minHeight: 44, minWidth: 44, alignSelf: 'flex-start', alignItems: 'center', justifyContent: 'center' },
  actionLabel: { paddingHorizontal: spacing.sm, paddingVertical: spacing.xs, borderRadius: radius.badge, overflow: 'hidden', fontSize: 13, lineHeight: 18, fontWeight: '600' },
  actionIcon: { width: 30, height: 30, borderRadius: radius.badge, alignItems: 'center', justifyContent: 'center' },
  disabled: { opacity: 0.55 },
  pressed: { opacity: 0.7 },
});
