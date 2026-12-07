import { useCallback, useRef, useState } from 'react';
import * as Clipboard from 'expo-clipboard';
import { Redirect, router, useFocusEffect } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import {
  ActivityIndicator, AppState, FlatList, Linking, Platform, Pressable, StyleSheet, Text, TextInput, View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { InnerBackButton } from '@/components/inner-back-button';
import { loadCredentials, type Credential } from '@/lib/passwords';
import { useAppearance } from '@/providers/appearance-provider';
import { useAuth } from '@/providers/auth-provider';
import { dashboard, libraryPalettes, lightInnerCard, type LibraryColors } from '@/theme/colors';

const { spacing, radius, size, typography } = dashboard;
const maskedPassword = '••••••••';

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
  const insets = useSafeAreaInsets();
  const [credentials, setCredentials] = useState<Credential[] | null>(null);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');
  const [revealedId, setRevealedId] = useState<string | null>(null);
  const request = useRef<AbortController | null>(null);
  const passwords = useRef(new Map<string, string>());
  const active = useRef(false);

  const discardSecrets = useCallback(() => {
    const pending = request.current;
    request.current = null;
    pending?.abort();
    passwords.current.clear();
  }, []);

  const clearList = useCallback(() => {
    discardSecrets();
    setRevealedId(null);
    setCredentials(null);
    setStatus('');
    setError('');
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

  const query = search.trim().toLowerCase();
  const shown = (credentials ?? []).filter(item =>
    [item.projectName, item.url, item.identifier].some(field => field.toLowerCase().includes(query)),
  );
  const surface = { backgroundColor: colors.surface, borderColor: colors.border };
  const inset = { backgroundColor: colors.inset, borderColor: colors.border };
  const text = { color: colors.text };
  const muted = { color: colors.muted };

  return (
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
          <View style={styles.heading}>
            <Text accessibilityRole="header" style={[typography.hero, { color: colors.heading }]}>Passwords</Text>
            {credentials && (
              <Text accessibilityLabel={`${credentials.length} saved credentials`}
                style={[styles.count, inset, text]}>{credentials.length}</Text>
            )}
          </View>
          <TextInput accessibilityLabel="Search credentials" placeholder="Search credentials"
            placeholderTextColor={colors.muted} value={search} onChangeText={setSearch}
            autoCorrect={false} style={[styles.search, surface, text]} />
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
          <View style={[styles.card, surface, { backgroundColor: `${colors.surface}CC` }]}>
            <View>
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
            <View style={[styles.inset, appearance === 'light' ? lightInnerCard : inset, !!item.url && styles.accountAfterWebsite]}>
              <View style={[styles.fieldHeader, { borderBottomColor: colors.border }]}>
                <Text style={[styles.fieldLabel, muted]}>ACCOUNT ID</Text>
                <VaultAction label="Copy ID" colors={colors} copyIcon onPress={() => void copyCredential(item, 'identifier')} />
              </View>
              <Text selectable style={[styles.credentialText, text]}>{item.identifier}</Text>
            </View>
            <View style={[styles.inset, appearance === 'light' ? lightInnerCard : inset]}>
              <View style={[styles.fieldHeader, { borderBottomColor: colors.border }]}>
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
  );
}

function VaultAction({ label, hint, colors, onPress, copyIcon }: {
  label: string; hint?: string; colors: LibraryColors; onPress: () => void; copyIcon?: boolean;
}) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityHint={hint} onPress={onPress}
      style={({ pressed }) => [styles.action, pressed && styles.pressed]}>
      {copyIcon
        ? <View style={[styles.actionIcon, { backgroundColor: colors.actionSurface }]}>
            <SymbolView name={{ ios: 'doc.on.doc', android: 'content_copy', web: 'content_copy' }}
              tintColor={colors.accent} size={16} />
          </View>
        : <Text style={[styles.actionLabel, { color: colors.accent, backgroundColor: colors.actionSurface }]}>{label}</Text>}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  content: { width: '100%', maxWidth: 720, alignSelf: 'center', gap: spacing.compact },
  group: { gap: spacing.sm },
  heading: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  count: { paddingHorizontal: spacing.sm, paddingVertical: spacing.xs, borderRadius: radius.badge, fontSize: 12, fontWeight: '600', overflow: 'hidden' },
  search: { minHeight: size.target, paddingHorizontal: spacing.compact, paddingVertical: spacing.sm, borderWidth: 1, borderRadius: radius.badge, fontSize: 16 },
  emptyCard: { alignItems: 'center', padding: spacing.lg, borderRadius: radius.tile, borderWidth: StyleSheet.hairlineWidth },
  card: { padding: spacing.compact, gap: spacing.sm, borderRadius: radius.tile, borderWidth: StyleSheet.hairlineWidth },
  websiteLink: { minHeight: 44, alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: spacing.xs, maxWidth: '100%' },
  websiteText: { flexShrink: 1, fontSize: 12, lineHeight: 17 },
  accountAfterWebsite: { marginTop: -spacing.xs },
  inset: { paddingHorizontal: 14, paddingBottom: 5, gap: spacing.xs, borderWidth: StyleSheet.hairlineWidth, borderRadius: 14 },
  credentialText: { fontSize: 14, lineHeight: 18 },
  fieldHeader: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: StyleSheet.hairlineWidth },
  fieldLabel: { fontSize: 11, lineHeight: 16, fontWeight: '600', letterSpacing: 1 },
  fieldActions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm },
  action: { minHeight: 44, minWidth: 44, alignSelf: 'flex-start', alignItems: 'center', justifyContent: 'center' },
  actionLabel: { paddingHorizontal: spacing.sm, paddingVertical: spacing.xs, borderRadius: radius.badge, overflow: 'hidden', fontSize: 13, lineHeight: 18, fontWeight: '600' },
  actionIcon: { width: 30, height: 30, borderRadius: radius.badge, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.7 },
});
