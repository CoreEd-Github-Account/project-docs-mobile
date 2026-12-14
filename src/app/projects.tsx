import { useCallback, useEffect, useRef, useState } from 'react';
import * as Clipboard from 'expo-clipboard';
import * as Sharing from 'expo-sharing';
import { File, Paths } from 'expo-file-system';
import { Redirect, router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { ActivityIndicator, Alert, BackHandler, FlatList, Linking, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import type { StyleProp, TextStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CategoryFilters } from '@/components/category-filters';
import { InnerBackButton } from '@/components/inner-back-button';
import { ProjectBuilder } from '@/components/project-builder';
import { ProjectBulkOpener } from '@/components/project-bulk-opener';
import { ProjectCollaboration } from '@/components/project-collaboration';
import { ProjectDocuments } from '@/components/project-documents';
import { ProjectForm, type ProjectDraft } from '@/components/project-form';
import { ProjectTasks } from '@/components/project-tasks';
import { canDeleteProject, canEditProject, canViewProject, getProjectPreview, isProjectOwner, loadProjects, removeProject, saveProject, type Project, type ProjectViewTab } from '@/lib/projects';
import { createProjectShare } from '@/lib/project-tools';
import { useAppearance } from '@/providers/appearance-provider';
import { useAuth } from '@/providers/auth-provider';
import { dashboard, libraryPalettes } from '@/theme/colors';
import { getProjectPreviewCardSurfaces } from '@/theme/project-preview-card';

const { spacing, radius, size, typography } = dashboard;
const detailViews: { id: ProjectViewTab; label: string }[] = [
  { id: 'builder', label: 'Builder' },
  { id: 'preview', label: 'Preview' },
  { id: 'bulk_opener', label: 'Bulk Opener' },
  { id: 'documents', label: 'Documents' },
  { id: 'tasks', label: 'Tasks' },
];
function createProjectDraft(draft: ProjectDraft, userId: string): Project {
  const suffix = Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
  return {
    id: 'project-' + suffix,
    name: draft.name.trim(),
    createdAt: Date.now(),
    userId,
    sections: [],
    tasks: '',
    taskFolders: draft.taskFolders ?? [],
    statusStages: draft.statusStages ?? [],
  };
}

function getPreviewFileSuffix() {
  return Date.now().toString(36);
}

export default function Projects() {
  const { session } = useAuth();
  if (!session) return <Redirect href="/login" />;
  return <ProjectLibrary key={session.user.id} token={session.token} userId={session.user.id} />;
}

function ProjectLibrary({ token, userId }: { token: string; userId: string }) {
  const { appearance } = useAppearance();
  const colors = libraryPalettes[appearance];
  const insets = useSafeAreaInsets();
  const [library, setLibrary] = useState<Project[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedView, setSelectedView] = useState<ProjectViewTab | null>(null);
  const [feedback, setFeedback] = useState('');
  const [formVisible, setFormVisible] = useState(false);
  const [formProject, setFormProject] = useState<Project | null>(null);
  const [showAccess, setShowAccess] = useState(false);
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
    const timer = setTimeout(() => { void refresh(); }, 0);
    return () => {
      clearTimeout(timer);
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
    setShowAccess(false);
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
  const glass = { ...surface, backgroundColor: colors.surface + 'CC' };
  const inset = { backgroundColor: colors.inset, borderColor: colors.border };
  const previewCardSurfaces = getProjectPreviewCardSurfaces(colors, appearance);
  const title = { color: colors.heading };
  const text = { color: colors.text };
  const muted = { color: colors.muted };
  const linkColor = colors.accent;
  const bodyInsets = {
    paddingTop: insets.top + spacing.compact,
    paddingBottom: insets.bottom + spacing.lg,
    paddingLeft: insets.left + spacing.md,
    paddingRight: insets.right + spacing.md,
  };

  const openCreate = () => {
    setFormProject(null);
    setFormVisible(true);
  };

  const openEdit = (project: Project) => {
    setFormProject(project);
    setFormVisible(true);
  };

  const saveForm = async (draft: ProjectDraft) => {
    const payload = formProject
      ? { ...formProject, name: draft.name.trim(), taskFolders: draft.taskFolders ?? [], statusStages: draft.statusStages ?? [] }
      : createProjectDraft(draft, userId);
    const response = await saveProject(token, payload);
    const saved = formProject ? response : {
      ...response,
      isOwner: true,
      currentUserPermission: 'owner' as const,
      allowedViews: detailViews.map(view => view.id),
    };
    setLibrary(previous => {
      const current = previous ?? [];
      return current.some(project => project.id === saved.id)
        ? current.map(project => project.id === saved.id ? saved : project)
        : [saved, ...current];
    });
    setFormVisible(false);
    setFormProject(null);
    setSelectedId(saved.id);
    setSelectedView(formProject ? (canViewProject(saved, 'builder') ? 'builder' : 'preview') : 'builder');
    setShowAccess(false);
  };

  const saveBuilder = async (project: Project) => {
    const saved = await saveProject(token, project);
    setLibrary(previous => (previous ?? []).map(item => item.id === saved.id ? saved : item));
    return saved;
  };

  const deleteProject = (project: Project) => {
    if (!canDeleteProject(project)) return;
    Alert.alert('Delete project?', 'This will permanently delete this project and its saved content.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => {
        void removeProject(token, project.id).then(() => {
          setLibrary(previous => (previous ?? []).filter(item => item.id !== project.id));
          if (selectedId === project.id) closeDetail();
        }).catch(cause => {
          const message = cause instanceof Error ? cause.message : 'Could not delete this project.';
          setError(message);
          setFeedback(message);
        });
      } },
    ]);
  };

  const shareProject = async (project: Project) => {
    setFeedback('');
    try {
      const content = getProjectPreview(project);
      const shared = await createProjectShare(token, { projectId: project.id, projectName: project.name, content });
      await Clipboard.setStringAsync(shared.url);
      setFeedback('Share link copied to clipboard.');
    } catch (cause) {
      setFeedback(cause instanceof Error ? cause.message : 'Could not create the share link.');
    }
  };

  if (activeProject) {
    const canEdit = canEditProject(activeProject);
    const canDelete = canDeleteProject(activeProject);
    const canManageAccess = isProjectOwner(activeProject) || activeProject.currentUserPermission === 'full';
    const views = detailViews.filter(view =>
      canViewProject(activeProject, view.id) && (view.id !== 'builder' || canEdit),
    );
    const view = views.find(item => item.id === selectedView)?.id ?? views[0]?.id;
    const preview = view === 'preview' ? getProjectPreview(activeProject) : '';
    const openLink = (url: string) => {
      setFeedback('');
      void Linking.openURL(url).catch(() => setFeedback('Could not open the link.'));
    };
    const copyLink = async (url: string) => {
      try {
        const copied = await Clipboard.setStringAsync(url);
        setFeedback(copied ? 'Link copied.' : 'Could not copy the link.');
      } catch {
        setFeedback('Could not copy the link.');
      }
    };
    const linkActions = { linkColor, onOpenLink: openLink, onCopyLink: copyLink };
    const copyPreview = async () => {
      if (!preview) return;
      try {
        const copied = await Clipboard.setStringAsync(preview);
        setFeedback(copied ? 'Preview copied.' : 'Could not copy the preview.');
      } catch {
        setFeedback('Could not copy the preview.');
      }
    };
    const exportPreview = async () => {
      if (!preview) return;
      if (Platform.OS === 'web') {
        setFeedback('Text export is available in the mobile app.');
        return;
      }
      try {
        const filename = activeProject.name.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'project';
        const file = new File(Paths.cache, filename + '-preview-' + getPreviewFileSuffix() + '.txt');
        await file.write(preview);
        if (await Sharing.isAvailableAsync()) {
          await Sharing.shareAsync(file.uri, { dialogTitle: 'Export project preview', mimeType: 'text/plain' });
        } else {
          await Linking.openURL(file.uri);
        }
        setFeedback('Project preview is ready to export.');
      } catch (cause) {
        setFeedback(cause instanceof Error ? cause.message : 'Could not export the project preview.');
      }
    };

    return (
      <ScrollView key={activeProject.id} contentContainerStyle={[styles.content, bodyInsets]} keyboardShouldPersistTaps="handled">
        <InnerBackButton label="Back to Projects" appearance={appearance} onPress={closeDetail} />
        <View style={styles.detailHeading}>
          <View style={styles.title}>
            <Text accessibilityRole="header" style={[typography.hero, styles.projectTitle, title]}>{activeProject.name}</Text>
            <Text style={[styles.badge, inset, muted]}>{isProjectOwner(activeProject) ? 'Owned project' : 'Shared project'}</Text>
          </View>
          <View style={styles.detailActions}>
            {canEdit && canViewProject(activeProject, 'builder') && <Pressable accessibilityRole="button" accessibilityLabel="Edit project" onPress={() => openEdit(activeProject)} style={styles.iconAction}>
              <SymbolView name={{ ios: 'pencil', android: 'edit', web: 'edit' }} size={18} tintColor={colors.accent} />
            </Pressable>}
            {canViewProject(activeProject, 'preview') && <Pressable accessibilityRole="button" accessibilityLabel="Create share link"
              onPress={() => void shareProject(activeProject)} style={styles.iconAction}>
              <SymbolView name={{ ios: 'square.and.arrow.up', android: 'share', web: 'share' }} size={18} tintColor={colors.accent} />
            </Pressable>}
            {canManageAccess && <Pressable accessibilityRole="button" accessibilityLabel="Manage project access"
              onPress={() => setShowAccess(value => !value)} style={styles.iconAction}>
              <SymbolView name={{ ios: 'person.2', android: 'group', web: 'group' }} size={18} tintColor={colors.accent} />
            </Pressable>}
            {canDelete && <Pressable accessibilityRole="button" accessibilityLabel="Delete project" onPress={() => deleteProject(activeProject)} style={styles.iconAction}>
              <SymbolView name={{ ios: 'trash', android: 'delete', web: 'delete' }} size={18} tintColor={colors.accent} />
            </Pressable>}
          </View>
        </View>

        {views.length > 0 ? (
          <View style={styles.actionRow}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.filters}>
              <CategoryFilters appearance={appearance} options={views} selected={view ?? null}
                onSelect={next => { setSelectedView(next as ProjectViewTab); setFeedback(''); }} />
            </ScrollView>
            {view === 'preview' && <Pressable accessibilityRole="button" accessibilityLabel="Copy project preview"
              onPress={() => void copyPreview()} style={styles.iconAction}>
              <View style={[styles.iconSurface, { backgroundColor: colors.actionSurface }]}>
                <SymbolView name={{ ios: 'doc.on.doc', android: 'content_copy', web: 'content_copy' }}
                  size={17} tintColor={colors.accent} />
              </View>
            </Pressable>}
            {view === 'preview' && <Pressable accessibilityRole="button" accessibilityLabel="Export project preview"
              onPress={() => void exportPreview()} style={styles.iconAction}>
              <View style={[styles.iconSurface, { backgroundColor: colors.actionSurface }]}>
                <SymbolView name={{ ios: 'arrow.down.doc', android: 'download', web: 'download' }}
                  size={17} tintColor={colors.accent} />
              </View>
            </Pressable>}
          </View>
        ) : (
          <View style={[styles.card, glass]}>
            <Text style={[typography.subtitle, muted]}>No project modules are available to your account.</Text>
          </View>
        )}

        {!!feedback && <Text accessibilityLiveRegion="polite" style={[typography.subtitle, muted]}>{feedback}</Text>}

        {view === 'builder' && <ProjectBuilder project={activeProject} colors={colors} onSave={saveBuilder} canDelete={canDelete} />}
        {view === 'preview' && (
          <View style={[styles.card, previewCardSurfaces.outer]}>
            <View style={[styles.inset, previewCardSurfaces.inner]}>
              {activeProject.sections.length ? activeProject.sections.map((section, index) => (
                <View key={section.id || index} style={[styles.previewSection, index > 0 && {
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
        {view === 'bulk_opener' && <ProjectBulkOpener project={activeProject} token={token} colors={colors}
          canEdit={canEdit} canDelete={canDelete} />}
        {view === 'documents' && <ProjectDocuments project={activeProject} token={token} userId={userId}
          colors={colors} canEdit={canEdit} canDelete={canDelete} />}
        {view === 'tasks' && <ProjectTasks project={activeProject} token={token} colors={colors}
          canEdit={canEdit} canDelete={canDelete} onProjectSaved={saveBuilder} />}

        {showAccess && canManageAccess && <ProjectCollaboration project={activeProject} token={token}
          colors={colors} canManage={canManageAccess} />}
      </ScrollView>
    );
  }

  return (
    <>
      <FlatList
        data={visible}
        keyExtractor={item => item.id}
        refreshing={loading && library !== null}
        onRefresh={() => void refresh()}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[styles.content, styles.projectList, bodyInsets]}
        ListHeaderComponent={
          <View style={styles.group}>
            <InnerBackButton label="Back to Home" appearance={appearance}
              onPress={() => router.canGoBack() ? router.back() : router.replace('/welcome')} />
            <View style={styles.listHeading}>
              <View style={styles.title}>
                <Text accessibilityRole="header" style={[typography.hero, title]}>Projects</Text>
                {library && <Text accessibilityLabel={library.length + ' projects'} style={[styles.badge, inset, muted]}>
                  {library.length}
                </Text>}
              </View>
              <Pressable accessibilityRole="button" onPress={openCreate}
                style={({ pressed }) => [styles.newButton, { backgroundColor: colors.accent, opacity: pressed ? 0.76 : 1 }]}>
                <SymbolView name={{ ios: 'plus', android: 'add', web: 'add' }} size={18} tintColor="#fff" />
                <Text style={styles.newButtonText}>New Project</Text>
              </Pressable>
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
          <View style={[styles.card, styles.projectRow, glass]}>
            <Pressable accessibilityRole="button" accessibilityLabel={'Open ' + item.name}
              onPress={() => { setSelectedId(item.id); setSelectedView(null); setFeedback(''); setShowAccess(false); }}
              style={({ pressed }) => [styles.projectOpen, pressed && styles.pressed]}>
              <View style={[styles.iconSurface, { backgroundColor: colors.actionSurface }]}>
                <SymbolView name={{ ios: 'folder', android: 'folder', web: 'folder' }} size={18} tintColor={colors.accent} />
              </View>
              <View style={styles.title}>
                <Text numberOfLines={2} style={[typography.tile, { color: colors.cardText }]}>{item.name}</Text>
                <Text style={[styles.accessBadge, inset, muted]}>{isProjectOwner(item) ? 'Owned' : 'Shared'}</Text>
              </View>
              <SymbolView name={{ ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' }} size={17} tintColor={colors.muted} />
            </Pressable>
            {canEditProject(item) && canViewProject(item, 'builder') && <Pressable accessibilityRole="button" accessibilityLabel={'Edit ' + item.name}
              onPress={() => openEdit(item)} style={styles.listIconAction}>
              <SymbolView name={{ ios: 'pencil', android: 'edit', web: 'edit' }} size={17} tintColor={colors.accent} />
            </Pressable>}
            {canDeleteProject(item) && <Pressable accessibilityRole="button" accessibilityLabel={'Delete ' + item.name}
              onPress={() => deleteProject(item)} style={styles.listIconAction}>
              <SymbolView name={{ ios: 'trash', android: 'delete', web: 'delete' }} size={17} tintColor={colors.accent} />
            </Pressable>}
          </View>
        )}
      />
      {formVisible && <ProjectForm key={formProject?.id ?? 'new'} visible={true} colors={colors} project={formProject ?? undefined}
        onCancel={() => { setFormVisible(false); setFormProject(null); }}
        onSave={saveForm} />}
    </>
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
  for (const match of content.matchAll(/https?:\/\/[^\s<>"']+/gi)) {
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
  detailHeading: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm },
  listHeading: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  detailActions: { flexDirection: 'row', alignItems: 'center', marginLeft: 'auto' },
  filters: { flexGrow: 0, flexShrink: 1 },
  title: { flex: 1, minWidth: 0 },
  projectTitle: { flexShrink: 1 },
  badge: { alignSelf: 'flex-start', paddingHorizontal: spacing.sm, paddingVertical: spacing.xs, borderRadius: radius.badge,
    overflow: 'hidden', fontSize: 12, fontWeight: '600' },
  search: { minHeight: size.target, paddingHorizontal: spacing.compact, paddingVertical: spacing.sm,
    borderWidth: 1, borderRadius: radius.badge, fontSize: 16 },
  card: { borderRadius: radius.tile, borderWidth: StyleSheet.hairlineWidth, padding: spacing.compact, gap: spacing.sm },
  projectRow: { minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: spacing.xs, paddingVertical: 8 },
  projectOpen: { flex: 1, minWidth: 0, minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: spacing.compact },
  accessBadge: { alignSelf: 'flex-start', paddingHorizontal: spacing.xs, borderRadius: 5,
    overflow: 'hidden', fontSize: 10, lineHeight: 16, fontWeight: '500' },
  inset: { padding: 14, borderRadius: 14, borderWidth: StyleSheet.hairlineWidth },
  previewSection: { gap: spacing.xs },
  actionRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.xs },
  iconAction: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  listIconAction: { width: 40, height: 44, alignItems: 'center', justifyContent: 'center' },
  iconSurface: { width: 34, height: 34, borderRadius: radius.badge, alignItems: 'center', justifyContent: 'center' },
  newButton: { minHeight: size.target, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.xs,
    paddingHorizontal: spacing.md, borderRadius: radius.badge },
  newButtonText: { color: '#fff', fontSize: 13, fontWeight: '700' },
  retry: { alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center', paddingHorizontal: spacing.compact,
    borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.badge },
  pressed: { opacity: 0.76 },
});
