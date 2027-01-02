import { useCallback, useEffect, useRef, useState } from 'react';
import * as Clipboard from 'expo-clipboard';
import * as Sharing from 'expo-sharing';
import { File, Paths } from 'expo-file-system';
import { ActivityIndicator, Alert, Linking, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { GildedButton } from '@/components/gilded-button';
import type { Project } from '@/lib/projects';
import { clearBulkOpener, loadBulkOpener, saveBulkOpener } from '@/lib/project-tools';
import { dashboard, type LibraryColors } from '@/theme/colors';

type ProjectBulkOpenerProps = { project: Project; token: string; colors: LibraryColors; canEdit: boolean; canDelete: boolean };
const { spacing, radius, size, typography } = dashboard;

export function ProjectBulkOpener({ project, token, colors, canEdit, canDelete }: ProjectBulkOpenerProps) {
  const [content, setContent] = useState('');
  const [savedContent, setSavedContent] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const request = useRef(0);
  const savingRef = useRef(false);

  const refresh = useCallback(async () => {
    request.current += 1;
    const activeRequest = request.current;
    setLoading(true);
    setError('');
    try {
      const result = await loadBulkOpener(token, project.id);
      if (request.current === activeRequest) {
        setContent(result);
        setSavedContent(result);
      }
    } catch (cause) {
      if (request.current === activeRequest) setError(cause instanceof Error ? cause.message : 'Could not load Bulk Opener content.');
    } finally {
      if (request.current === activeRequest) setLoading(false);
    }
  }, [project.id, token]);

  useEffect(() => {
    const timer = setTimeout(() => { void refresh(); }, 0);
    return () => { clearTimeout(timer); request.current += 1; };
  }, [refresh]);

  const save = useCallback(async (value: string) => {
    if (!canEdit || savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    setError('');
    try {
      await saveBulkOpener(token, project.id, value);
      setSavedContent(value);
      setFeedback('Saved');
      setTimeout(() => setFeedback(''), 1600);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save Bulk Opener content.');
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }, [canEdit, project.id, token]);

  useEffect(() => {
    if (!canEdit || loading || content === savedContent) return;
    const timeout = setTimeout(() => { void save(content); }, 900);
    return () => clearTimeout(timeout);
  }, [canEdit, content, loading, save, savedContent]);

  const copy = async () => {
    try {
      await Clipboard.setStringAsync(content);
      setFeedback('Content copied.');
      setTimeout(() => setFeedback(''), 1600);
    } catch { setError('Could not copy the content.'); }
  };

  const download = async () => {
    if (Platform.OS === 'web') {
      setError('File download is available in the mobile app.');
      return;
    }
    try {
      const safeName = project.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'project';
      const file = new File(Paths.cache, `${safeName}-bulk-opener.txt`);
      await file.write(content);
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(file.uri, { dialogTitle: 'Share Bulk Opener text', mimeType: 'text/plain' });
      } else {
        await Linking.openURL(file.uri);
      }
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not share the text file.'); }
  };

  const openAll = async () => {
    const urls = Array.from(content.matchAll(/https?:\/\/[^\s<>'"`]+/gi), match => match[0].replace(/[.,;:!?]+$/, ''));
    const safe = urls.filter(url => { try { const parsed = new URL(url); return Boolean(parsed.hostname) && !parsed.username && !parsed.password; } catch { return false; } });
    if (!safe.length) { setFeedback('No valid URLs found.'); return; }
    let opened = 0;
    for (const url of Array.from(new Set(safe))) {
      try { await Linking.openURL(url); opened += 1; } catch { /* Continue to the next saved URL. */ }
    }
    setFeedback(`${opened} of ${new Set(safe).size} links opened.`);
    setTimeout(() => setFeedback(''), 2400);
  };

  const clear = () => {
    if (!canDelete) return;
    Alert.alert('Clear Bulk Opener?', 'This will remove the saved URL list from this project.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Clear', style: 'destructive', onPress: () => {
        void clearBulkOpener(token, project.id).then(() => { setContent(''); setSavedContent(''); setFeedback('Content cleared.'); })
          .catch(cause => setError(cause instanceof Error ? cause.message : 'Could not clear the content.'));
      } },
    ]);
  };

  const cardStyle = { backgroundColor: `${colors.surface}CC`, borderColor: `${colors.border}80` };
  return (
    <View style={[styles.card, cardStyle]}>
      <View style={styles.header}>
        <View style={styles.flex}>
          <Text style={[typography.tile, { color: colors.cardText }]}>Bulk Opener</Text>
          <Text style={[typography.subtitle, { color: colors.muted }]}>{saving ? 'Saving…' : content === savedContent ? 'Saved' : 'Unsaved changes'}</Text>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel="Refresh Bulk Opener" onPress={() => void refresh()} style={styles.iconButton}>
          <Text style={[styles.buttonText, { color: colors.accent }]}>↻</Text>
        </Pressable>
      </View>
      <View style={styles.actions}>
        <Pressable accessibilityRole="button" onPress={() => void copy()} hitSlop={{ top: 3, bottom: 3 }} style={[styles.action, { backgroundColor: colors.inset, borderColor: colors.border }]}>
          <Text style={[styles.buttonText, { color: colors.text }]}>Copy</Text>
        </Pressable>
        <Pressable accessibilityRole="button" onPress={() => void download()} hitSlop={{ top: 3, bottom: 3 }} style={[styles.action, { backgroundColor: colors.inset, borderColor: colors.border }]}>
          <Text style={[styles.buttonText, { color: colors.text }]}>Download</Text>
        </Pressable>
        <Pressable accessibilityRole="button" onPress={() => void openAll()} hitSlop={{ top: 3, bottom: 3 }} style={[styles.action, { backgroundColor: colors.inset, borderColor: colors.border }]}>
          <Text style={[styles.buttonText, { color: colors.text }]}>Open URLs</Text>
        </Pressable>
        {canEdit && <GildedButton label="Save" size="compact" icon={{ ios: 'checkmark', android: 'check', web: 'check' }}
          onPress={() => void save(content)} />}
        {canDelete && <Pressable accessibilityRole="button" onPress={clear} hitSlop={{ top: 3, bottom: 3 }} style={[styles.action, { backgroundColor: colors.inset, borderColor: colors.border }]}>
          <Text style={[styles.buttonText, { color: colors.accent }]}>Clear</Text>
        </Pressable>}
      </View>
      {loading ? <ActivityIndicator accessibilityLabel="Loading Bulk Opener" color={colors.accent} /> : <TextInput accessibilityLabel="Bulk Opener URL list" value={content}
        onChangeText={setContent} editable={canEdit} multiline textAlignVertical="top" autoCapitalize="none" autoCorrect={false}
        placeholder="Paste one or more URLs here…" placeholderTextColor={colors.muted}
        style={[styles.editor, { color: colors.text, backgroundColor: colors.inset, borderColor: colors.border, opacity: canEdit ? 1 : 0.82 }]} />}
      {!!feedback && <Text accessibilityLiveRegion="polite" style={[typography.subtitle, { color: colors.accent }]}>{feedback}</Text>}
      {!!error && <Text accessibilityRole="alert" style={[typography.subtitle, { color: colors.accent }]}>{error}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.tile, padding: spacing.compact, gap: spacing.sm },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  flex: { flex: 1, minWidth: 0 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.xs },
  action: { minHeight: 38, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10, borderWidth: 1, borderRadius: radius.badge, borderCurve: 'continuous' },
  iconButton: { width: size.target, height: size.target, alignItems: 'center', justifyContent: 'center' },
  buttonText: { fontSize: 12, fontWeight: '600' },
  editor: { minHeight: 300, borderWidth: 1, borderRadius: radius.badge, padding: spacing.sm, fontSize: 14, lineHeight: 21 },
});
