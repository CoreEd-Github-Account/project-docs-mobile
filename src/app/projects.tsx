import { useCallback, useEffect, useRef, useState } from 'react';
import * as Clipboard from 'expo-clipboard';
import { Redirect, router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { ActivityIndicator, BackHandler, FlatList, Linking, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import type { StyleProp, TextStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CategoryFilters } from '@/components/category-filters';
import { InnerBackButton } from '@/components/inner-back-button';
import { canViewProject, getProjectPreview, getProjectTasks, getProjectTaskStatus, isProjectOwner, loadProjects, type Project } from '@/lib/projects';
import { useAppearance } from '@/providers/appearance-provider';
import { useAuth } from '@/providers/auth-provider';
import { brand, dashboard, libraryPalettes, lightColors } from '@/theme/colors';
import { getProjectPreviewCardSurfaces } from '@/theme/project-preview-card';

const { spacing, radius, size, typography } = dashboard;
const detailViews = [
  { id: 'preview', label: 'Preview' },
  { id: 'tasks', label: 'Tasks' },
] as const;
const taskStatusColors = {
  dark: {
    completed: { backgroundColor: '#2B3324', color: '#B3C992' },
    inprogress: { backgroundColor: '#2B2318', color: '#F4CA82' },
    pending: { backgroundColor: '#301923', color: '#DDA1A9' },
    todo: { backgroundColor: '#29262A', color: '#BDB6BB' },
  },
  light: {
    completed: { backgroundColor: lightColors.oliveWash, color: brand.olive },
    inprogress: { backgroundColor: lightColors.warningSurface, color: lightColors.warning },
    pending: { backgroundColor: lightColors.dangerSurface, color: lightColors.danger },
    todo: { backgroundColor: lightColors.neutralBadge, color: lightColors.muted },
  },
} as const;

export default function Projects() {
  const { session } = useAuth();
  if (!session) return <Redirect href="/login" />;
  return <ProjectLibrary key={session.user.id} token={session.token} />;
}

function ProjectLibrary({ token }: { token: string }) {
  const { appearance } = useAppearance();
  const colors = libraryPalettes[appearance];
  const insets = useSafeAreaInsets();
  const [library, setLibrary] = useState<Project[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedView, setSelectedView] = useState<string | null>(null);
  const [feedback, setFeedback] = useState('');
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
      const result = await loadProjects(token, controller.signal);
      if (request.current === controller) setLibrary(result);
    } catch (cause) {
      if (request.current === controller) {
        setError(cause instanceof Error && !(cause instanceof TypeError) && !(cause instanceof SyntaxError)
          ? cause.message : 'Could not load projects. Check your connection and try again.');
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

  const activeProject = library?.find(project => project.id === selectedId);
  const closeDetail = useCallback(() => {
    setSelectedId(null);
    setSelectedView(null);
    setFeedback('');
  }, []);

  useEffect(() => {
    if (!activeProject) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      closeDetail();
      return true;
    });
    return () => subscription.remove();
  }, [activeProject, closeDetail]);

  const query = search.trim().toLowerCase();
  const visible = (library ?? []).filter(project => project.name.toLowerCase().includes(query));
  const surface = { backgroundColor: colors.surface, borderColor: colors.border };
  const searchSurface = { backgroundColor: colors.surface, borderColor: colors.searchBorder };
  const glass = { ...surface, backgroundColor: `${colors.surface}CC` };
  const inset = { backgroundColor: colors.inset, borderColor: colors.border };
  const previewCardSurfaces = getProjectPreviewCardSurfaces(colors, appearance);
  const title = { color: colors.heading };
  const text = { color: colors.text };
  const muted = { color: colors.muted };
  const linkColor = colors.accent;
  const folderColor = appearance === 'dark' ? '#F4CA82' : lightColors.warning;
  const bodyInsets = {
    paddingTop: insets.top + spacing.compact, paddingBottom: insets.bottom + spacing.lg,
    paddingLeft: insets.left + spacing.md, paddingRight: insets.right + spacing.md,
  };

  if (activeProject) {
    const views = detailViews.filter(view => canViewProject(activeProject, view.id));
    const view = views.find(item => item.id === selectedView)?.id ?? views[0]?.id;
    const preview = view === 'preview' ? getProjectPreview(activeProject) : '';
    const tasks = view === 'tasks' ? getProjectTasks(activeProject) : undefined;

    function openLink(url: string) {
      setFeedback('');
      void Linking.openURL(url).catch(() => setFeedback('Could not open the link.'));
    }

    async function copyLink(url: string) {
      try {
        const copied = await Clipboard.setStringAsync(url);
        setFeedback(copied ? 'Link copied.' : 'Could not copy the link.');
      } catch {
        setFeedback('Could not copy the link.');
      }
    }

    const linkActions = { linkColor, onOpenLink: openLink, onCopyLink: copyLink };

    async function copyPreview() {
      if (!preview) return;
      try {
        const copied = await Clipboard.setStringAsync(preview);
        setFeedback(copied ? 'Preview copied.' : 'Could not copy the preview.');
      } catch {
        setFeedback('Could not copy the preview.');
      }
    }

    return (
      <ScrollView key={activeProject.id} contentContainerStyle={[styles.content, bodyInsets]}>
        <InnerBackButton label="Back to Projects" appearance={appearance} onPress={closeDetail} />
        <View style={styles.heading}>
          <Text accessibilityRole="header" style={[typography.hero, styles.title, title]}>{activeProject.name}</Text>
          <Text style={[styles.badge, inset, muted]}>Read only</Text>
        </View>
        {views.length > 0 ? (
          <View style={styles.actionRow}>
            <View style={styles.title}>
              <CategoryFilters appearance={appearance} options={views} selected={view ?? null}
                onSelect={next => { setSelectedView(next); setFeedback(''); }} />
            </View>
            {view === 'preview' && (
              <Pressable accessibilityRole="button" accessibilityLabel="Copy project preview"
                onPress={() => void copyPreview()} style={styles.iconAction}>
                <View style={[styles.iconSurface, { backgroundColor: colors.actionSurface }]}>
                  <SymbolView name={{ ios: 'doc.on.doc', android: 'content_copy', web: 'content_copy' }}
                    size={17} tintColor={colors.accent} />
                </View>
              </Pressable>
            )}
          </View>
        ) : (
          <View style={[styles.card, glass]}>
            <Text style={[typography.subtitle, muted]}>Preview and Tasks are unavailable for this project.</Text>
          </View>
        )}
        {!!feedback && <Text accessibilityLiveRegion="polite" style={[typography.subtitle, muted]}>{feedback}</Text>}
        {view === 'preview' && (
          <View style={[styles.card, previewCardSurfaces.outer]}>
            <View style={[styles.inset, previewCardSurfaces.inner]}>
              {activeProject.sections.length ? activeProject.sections.map((section, index) => (
                <View key={index} style={[styles.previewSection, index > 0 && {
                  borderTopWidth: StyleSheet.hairlineWidth,
                  borderTopColor: colors.border,
                  marginTop: spacing.sm,
                  paddingTop: spacing.sm,
                }]}>
                  {!!section.heading.trim() && <ProjectText content={section.heading.trim()}
                    style={[typography.tile, { color: colors.cardText }]} {...linkActions} />}
                  {!!section.content.trim() && <ProjectText content={section.content.trim()}
                    style={[typography.subtitle, text]} {...linkActions} />}
                </View>
              )) : <Text style={[typography.subtitle, muted]}>No preview sections saved yet.</Text>}
            </View>
          </View>
        )}
        {tasks?.cards.map((task, index) => {
          const status = getProjectTaskStatus(activeProject, task.stage);
          const statusStyle = status.tone === 'neutral'
            ? { backgroundColor: colors.inset, color: colors.muted }
            : taskStatusColors[appearance][status.tone];

          async function copyTask() {
            const folder = task.folder.trim();
            const notes = task.notes.filter(note => note.trim());
            const content = [
              task.title,
              status.name && `Status: ${status.name}`,
              folder && `Folder: ${folder}`,
              task.description,
              notes.length > 0 && `Comments & Notes:\n${notes.join('\n\n')}`,
            ].filter(section => section && section.trim()).join('\n\n');

            try {
              const copied = await Clipboard.setStringAsync(content);
              setFeedback(copied ? 'Task copied.' : 'Could not copy the task.');
            } catch {
              setFeedback('Could not copy the task.');
            }
          }

          return (
            <View key={index} style={[styles.card, styles.taskCard, glass]}>
              <View style={styles.heading}>
                <ProjectText content={task.title} style={[typography.tile, styles.title, { color: colors.cardText }]}
                  {...linkActions} />
                <View style={styles.taskHeaderActions}>
                  <Text style={[styles.badge, statusStyle]}>{status.name}</Text>
                  <Pressable accessibilityRole="button" accessibilityLabel={`Copy task: ${task.title}`}
                    onPress={() => void copyTask()} style={styles.iconAction}>
                    <View style={[styles.iconSurface, { backgroundColor: colors.actionSurface }]}>
                      <SymbolView name={{ ios: 'doc.on.doc', android: 'content_copy', web: 'content_copy' }}
                        size={17} tintColor={colors.accent} />
                    </View>
                  </Pressable>
                </View>
              </View>
              {!!task.folder.trim() && (
                <View style={[styles.taskFolderBadge, {
                  backgroundColor: `${folderColor}18`, borderColor: `${folderColor}38`,
                }]} accessible accessibilityLabel={`Folder: ${task.folder.trim()}`}>
                  <Text style={[styles.taskCategory, { color: folderColor }]}>{task.folder.trim()}</Text>
                </View>
              )}
              {!!task.description && <ProjectText content={task.description} style={[typography.subtitle, text]}
                {...linkActions} />}
              {task.notes.length > 0 && (
                <View style={[styles.taskNotes, { borderTopColor: colors.border }]}>
                  <Text style={[styles.taskNotesLabel, muted]}>Comments &amp; Notes</Text>
                  {task.notes.map((note, noteIndex) => (
                    <ProjectText key={noteIndex} content={note} style={[typography.subtitle, text]}
                      {...linkActions} />
                  ))}
                </View>
              )}
            </View>
          );
        })}
        {!!tasks?.text && (
          <View style={[styles.card, glass]}>
            <ProjectText content={tasks.text} style={[typography.subtitle, text]}
              {...linkActions} />
          </View>
        )}
        {tasks && !tasks.cards.length && !tasks.text && <Text style={[typography.subtitle, muted]}>No tasks saved yet.</Text>}
      </ScrollView>
    );
  }

  return (
    <FlatList
      data={visible}
      keyExtractor={item => item.id}
      refreshing={loading && library !== null}
      onRefresh={refresh}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={[styles.content, styles.projectList, bodyInsets]}
      ListHeaderComponent={
        <View style={styles.group}>
          <InnerBackButton label="Back to Home" appearance={appearance}
            onPress={() => router.canGoBack() ? router.back() : router.replace('/welcome')} />
          <View style={styles.heading}>
            <Text accessibilityRole="header" style={[typography.hero, title]}>Projects</Text>
            {library && <Text accessibilityLabel={`${library.length} projects`} style={[styles.badge, inset, muted]}>
              {library.length}
            </Text>}
          </View>
          <TextInput accessibilityLabel="Search projects" placeholder="Search projects" placeholderTextColor={colors.muted}
            value={search} onChangeText={setSearch} autoCorrect={false} style={[styles.search, searchSurface, text]} />
          {!!error && (
            <View style={styles.group}>
              <Text accessibilityRole="alert" style={[typography.subtitle, text]}>{error}</Text>
              <Pressable accessibilityRole="button" onPress={() => void refresh()} style={[styles.retry, surface]}>
                <Text style={[typography.subtitle, text]}>Try again</Text>
              </Pressable>
            </View>
          )}
        </View>
      }
      ListEmptyComponent={loading && !library
        ? <ActivityIndicator accessibilityLabel="Loading projects" color={colors.accent} />
        : library && !error
          ? <View style={[styles.card, glass]}><Text style={[typography.subtitle, muted]}>
              {library.length ? 'No matching projects.' : 'No projects saved yet.'}
            </Text></View>
          : undefined}
      renderItem={({ item }) => (
        <Pressable accessibilityRole="button" accessibilityLabel={`Open ${item.name}`}
          onPress={() => { setSelectedId(item.id); setSelectedView(null); setFeedback(''); }}
          style={({ pressed }) => [styles.card, styles.projectRow, glass, pressed && styles.pressed]}>
          <View style={[styles.iconSurface, { backgroundColor: colors.actionSurface }]}>
            <SymbolView name={{ ios: 'folder', android: 'folder', web: 'folder' }} size={18} tintColor={colors.accent} />
          </View>
          <View style={styles.title}>
            <Text style={[typography.tile, { color: colors.cardText }]}>{item.name}</Text>
            <Text style={[styles.accessBadge, inset, muted]}>{isProjectOwner(item) ? 'Owned' : 'Shared'}</Text>
          </View>
          <SymbolView name={{ ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' }} size={17} tintColor={colors.muted} />
        </Pressable>
      )}
    />
  );
}

function ProjectText({ content, style, linkColor, onOpenLink, onCopyLink }: {
  content: string;
  style: StyleProp<TextStyle>;
  linkColor: string;
  onOpenLink: (url: string) => void;
  onCopyLink: (url: string) => Promise<void>;
}) {
  const segments: (string | { url: string; offset: number })[] = [];
  let cursor = 0;
  for (const match of content.matchAll(/https?:\/\/[^\s<>"'`]+/gi)) {
    const offset = match.index;
    let url = match[0].replace(/[.,;:!?]+$/, '');
    for (const [opening, closing] of [['(', ')'], ['[', ']'], ['{', '}']]) {
      const count = (char: string) => url.split(char).length - 1;
      while (url.endsWith(closing) && count(closing) > count(opening)) url = url.slice(0, -1);
    }
    try {
      const parsed = new URL(url);
      if (!parsed.hostname || parsed.username || parsed.password) continue;
    } catch {
      continue;
    }
    segments.push(content.slice(cursor, offset), { url, offset });
    cursor = offset + url.length;
  }
  segments.push(content.slice(cursor));

  return (
    <Text selectable={Platform.OS === 'web' || segments.length === 1} style={style}>
      {segments.map(segment => typeof segment === 'string' ? segment : (
        <Text key={segment.offset} accessibilityRole="link"
          accessibilityHint={Platform.OS === 'web' ? undefined : 'Press and hold to copy the link.'}
          style={{ color: linkColor }} onLongPress={() => void onCopyLink(segment.url)}
          onPress={() => onOpenLink(segment.url)}>{segment.url}</Text>
      ))}
    </Text>
  );
}

const styles = StyleSheet.create({
  content: { width: '100%', maxWidth: 720, alignSelf: 'center', gap: spacing.compact },
  projectList: { gap: 10 },
  group: { gap: spacing.sm },
  heading: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm },
  taskHeaderActions: { flexDirection: 'row', alignItems: 'center' },
  title: { flex: 1, minWidth: 0 },
  badge: { paddingHorizontal: spacing.sm, paddingVertical: spacing.xs, borderRadius: radius.badge,
    overflow: 'hidden', fontSize: 12, fontWeight: '600' },
  search: { minHeight: size.target, paddingHorizontal: spacing.compact, paddingVertical: spacing.sm,
    borderWidth: 1, borderRadius: radius.badge, fontSize: 16 },
  card: { borderRadius: radius.tile, borderWidth: StyleSheet.hairlineWidth, padding: spacing.compact, gap: spacing.sm },
  taskCard: { paddingVertical: 10, gap: 6 },
  taskFolderBadge: { alignSelf: 'flex-start', maxWidth: '100%', paddingHorizontal: 6, paddingVertical: 2,
    borderWidth: StyleSheet.hairlineWidth, borderRadius: 6 },
  taskCategory: { fontSize: 11, lineHeight: 16, fontWeight: '500' },
  taskNotes: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 6, gap: spacing.xs },
  taskNotesLabel: { fontSize: 12, lineHeight: 17, fontWeight: '600' },
  projectRow: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: spacing.compact, paddingVertical: 10 },
  accessBadge: { alignSelf: 'flex-start', paddingHorizontal: spacing.xs, borderRadius: 5,
    overflow: 'hidden', fontSize: 10, lineHeight: 16, fontWeight: '500' },
  inset: { padding: 14, borderRadius: 14, borderWidth: StyleSheet.hairlineWidth },
  previewSection: { gap: spacing.xs },
  actionRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  iconAction: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  iconSurface: { width: 34, height: 34, borderRadius: radius.badge, alignItems: 'center', justifyContent: 'center' },
  retry: { alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center', paddingHorizontal: spacing.compact,
    borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.badge },
  pressed: { opacity: 0.76 },
});
