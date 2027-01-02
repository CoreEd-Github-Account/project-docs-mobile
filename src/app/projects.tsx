import { useCallback, useEffect, useRef, useState } from 'react';
import * as Clipboard from 'expo-clipboard';
import * as Sharing from 'expo-sharing';
import { File, Paths } from 'expo-file-system';
import { Redirect, router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { AccessibilityInfo, Alert, Animated, BackHandler, FlatList, Linking, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import type { StyleProp, TextStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CardMaterialLayers, getCardMaterial } from '@/components/card-material';
import { GildedButton } from '@/components/gilded-button';
import { InnerBackButton } from '@/components/inner-back-button';
import { MIN_TOUCH, PRESSED_SCALE, ripple } from '@/components/press-feedback';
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
import { brand, dashboard, darkMaterial, libraryPalettes, palettes } from '@/theme/colors';
import { getProjectPreviewCardSurfaces } from '@/theme/project-preview-card';

const { spacing, radius, size, typography } = dashboard;
const detailViews: { id: ProjectViewTab; label: string }[] = [
  { id: 'builder', label: 'Builder' },
  { id: 'preview', label: 'Preview' },
  { id: 'bulk_opener', label: 'Bulk Opener' },
  { id: 'documents', label: 'Documents' },
  { id: 'tasks', label: 'Tasks' },
];
const detailViewIcons = {
  builder: { ios: 'cube.box', android: 'view_in_ar', web: 'view_in_ar' },
  preview: { ios: 'play', android: 'play_arrow', web: 'play_arrow' },
  bulk_opener: { ios: 'square.3.layers.3d', android: 'layers', web: 'layers' },
  documents: { ios: 'doc.text', android: 'description', web: 'description' },
  tasks: { ios: 'checkmark.circle', android: 'task_alt', web: 'task_alt' },
} as const;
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
  const [searchFocused, setSearchFocused] = useState(false);
  const [reduceMotion, setReduceMotion] = useState(false);
  const request = useRef<AbortController | null>(null);

  useEffect(() => {
    let active = true;
    void AccessibilityInfo.isReduceMotionEnabled().then(value => { if (active) setReduceMotion(value); }).catch(() => {});
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', value => { if (active) setReduceMotion(value); });
    return () => { active = false; subscription.remove(); };
  }, []);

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
  const light = appearance === 'light';
  const errorColor = light ? palettes.light.error : palettes.dark.error;
  const cardMaterial = getCardMaterial(light, 'tile');
  const searchFieldSurface = light
    ? {
        backgroundColor: '#FFFDF8',
        borderColor: searchFocused ? colors.accent : '#D6C8B4',
        boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.8), 0 3px 10px rgba(90,68,44,0.08)',
      }
    : {
        backgroundColor: colors.inset,
        borderColor: searchFocused ? colors.accent : colors.searchBorder,
      };
  const glass = { ...surface, backgroundColor: colors.surface + 'CC' };
  const listCard = light
    ? {
        backgroundColor: '#FFFDF8E6',
        borderColor: '#D8CBB6',
        boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.9), 0 4px 14px rgba(90,68,44,0.08)',
      }
    : { ...glass, borderColor: `${darkMaterial.brushedGold}38` };
  const cardSurface = light
    ? {
        ...cardMaterial.style,
        backgroundColor: '#FFFDF8E6',
        borderColor: '#D8CBB6',
        boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.9), 0 5px 16px rgba(90,68,44,0.10)',
      }
    : cardMaterial.style;
  const folderTileSurface = light
    ? {
        backgroundColor: '#ECEFDF',
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: `${brand.olive}33`,
        boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.75)',
      }
    : { backgroundColor: colors.actionSurface };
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
      <>
      <ScrollView key={`detail-${activeProject.id}`} contentContainerStyle={[styles.content, bodyInsets]} keyboardShouldPersistTaps="handled">
        <InnerBackButton label="Back to Projects" appearance={appearance} onPress={closeDetail} />
        <View style={styles.projectDetailStack}>
          <View style={styles.projectHeader}>
            <View style={styles.projectTitleBlock}>
              <Text accessibilityRole="header" numberOfLines={1} ellipsizeMode="tail"
                style={[typography.hero, styles.projectTitle, title]}>{activeProject.name}</Text>
              <Text style={[styles.badge, inset, muted]}>{isProjectOwner(activeProject) ? 'Owned project' : 'Shared project'}</Text>
            </View>
            <View style={styles.projectActionRow}>
              <View style={styles.detailActions}>
                {canEdit && canViewProject(activeProject, 'builder') && <Pressable accessibilityRole="button" accessibilityLabel="Edit project" onPress={() => openEdit(activeProject)}
                  android_ripple={ripple(colors.accent, 0.30)}
                  style={({ pressed }) => [styles.iconAction, pressed && { backgroundColor: colors.feedback, transform: [{ scale: PRESSED_SCALE }] }]}>
                  <SymbolView name={{ ios: 'pencil', android: 'edit', web: 'edit' }} size={18} tintColor={colors.accent} />
                </Pressable>}
                {canManageAccess && <Pressable accessibilityRole="button" accessibilityLabel="Manage project access"
                  onPress={() => setShowAccess(value => !value)}
                  android_ripple={ripple(colors.accent, 0.30)}
                  style={({ pressed }) => [styles.iconAction, pressed && { backgroundColor: colors.feedback, transform: [{ scale: PRESSED_SCALE }] }]}>
                  <SymbolView name={{ ios: 'person.2', android: 'group', web: 'group' }} size={18} tintColor={colors.accent} />
                </Pressable>}
              </View>
              <View style={styles.previewActions}>
                {view === 'preview' && <Pressable accessibilityRole="button" accessibilityLabel="Copy project preview"
                  onPress={() => void copyPreview()}
                  android_ripple={ripple(colors.accent, 0.30)}
                  style={({ pressed }) => [styles.iconAction, pressed && { backgroundColor: colors.feedback, transform: [{ scale: PRESSED_SCALE }] }]}>
                  <View style={[styles.iconSurface, { backgroundColor: colors.actionSurface }]}>
                    <SymbolView name={{ ios: 'doc.on.doc', android: 'content_copy', web: 'content_copy' }}
                      size={17} tintColor={colors.accent} />
                  </View>
                </Pressable>}
                {canViewProject(activeProject, 'preview') && <Pressable accessibilityRole="button" accessibilityLabel="Create share link"
                  onPress={() => void shareProject(activeProject)}
                  android_ripple={ripple(colors.accent, 0.30)}
                  style={({ pressed }) => [styles.iconAction, pressed && { backgroundColor: colors.feedback, transform: [{ scale: PRESSED_SCALE }] }]}>
                  <View style={[styles.iconSurface, { backgroundColor: colors.actionSurface }]}>
                    <SymbolView name={{ ios: 'square.and.arrow.up', android: 'share', web: 'share' }}
                      size={17} tintColor={colors.accent} />
                  </View>
                </Pressable>}
                {view === 'preview' && <Pressable accessibilityRole="button" accessibilityLabel="Export project preview"
                  onPress={() => void exportPreview()}
                  android_ripple={ripple(colors.accent, 0.30)}
                  style={({ pressed }) => [styles.iconAction, pressed && { backgroundColor: colors.feedback, transform: [{ scale: PRESSED_SCALE }] }]}>
                  <View style={[styles.iconSurface, { backgroundColor: colors.actionSurface }]}>
                    <SymbolView name={{ ios: 'arrow.down.doc', android: 'download', web: 'download' }}
                      size={17} tintColor={colors.accent} />
                  </View>
                </Pressable>}
              </View>
              {canDelete && <Pressable accessibilityRole="button" accessibilityLabel="Delete project" onPress={() => deleteProject(activeProject)}
                android_ripple={ripple(colors.accent, 0.30)}
                style={({ pressed }) => [styles.iconAction, pressed && { backgroundColor: colors.feedback, transform: [{ scale: PRESSED_SCALE }] }]}>
                <SymbolView name={{ ios: 'trash', android: 'delete', web: 'delete' }} size={18} tintColor={colors.accent} />
              </Pressable>}
            </View>
          </View>

          {views.length > 0 ? (
            <View style={[styles.moduleRail, { backgroundColor: colors.surface + 'CC', borderColor: `${colors.border}80` }]}>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.moduleTabRow}>
                {views.map(item => {
                  const selected = view === item.id;
                  const tabColor = selected ? colors.filterText : colors.filterInactive;
                  return <Pressable key={item.id} accessibilityRole="button" accessibilityState={{ selected }}
                    accessibilityLabel={item.label} onPress={() => { setSelectedView(item.id); setFeedback(''); }}
                    style={({ pressed }) => [styles.moduleTab, selected && { backgroundColor: colors.filterSelected }, pressed && styles.pressed]}>
                    <SymbolView name={detailViewIcons[item.id]} size={19} tintColor={tabColor} />
                    <Text numberOfLines={2} style={[styles.moduleTabLabel, { color: tabColor }]}>{item.label}</Text>
                    <View style={[styles.moduleTabIndicator, { backgroundColor: selected ? `${darkMaterial.brushedGold}BB` : 'transparent' }]} />
                  </Pressable>;
                })}
              </ScrollView>
            </View>
          ) : (
            <View style={[styles.card, glass]}>
              <Text style={[typography.subtitle, muted]}>No project modules are available to your account.</Text>
            </View>
          )}
        </View>

        {!!feedback && <Text accessibilityLiveRegion="polite" style={[typography.subtitle, muted]}>{feedback}</Text>}

        {view === 'builder' && <ProjectBuilder project={activeProject} colors={colors} appearance={appearance}
          onSave={saveBuilder} canDelete={canDelete} />}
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
        {view === 'tasks' && <ProjectTasks project={activeProject} token={token} colors={colors} appearance={appearance}
          canEdit={canEdit} canDelete={canDelete} onProjectSaved={saveBuilder} />}

        {showAccess && canManageAccess && <ProjectCollaboration project={activeProject} token={token}
          colors={colors} canManage={canManageAccess} />}
      </ScrollView>
      {formVisible && <ProjectForm key={formProject?.id ?? 'new'} visible={true} colors={colors} project={formProject ?? undefined}
        onCancel={() => { setFormVisible(false); setFormProject(null); }}
        onSave={saveForm} />}
      </>
    );
  }

  return (
    <>
      <FlatList
        data={visible}
        keyExtractor={item => item.id}
        refreshControl={<RefreshControl refreshing={loading && library !== null} onRefresh={() => void refresh()}
          tintColor={colors.accent} colors={[colors.accent]} progressBackgroundColor={colors.surface} />}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[styles.content, styles.projectList, bodyInsets]}
        ListHeaderComponent={
          <View style={styles.group}>
            <InnerBackButton label="Back to Home" appearance={appearance}
              onPress={() => router.canGoBack() ? router.back() : router.replace('/welcome')} />
            <View style={styles.listHeading}>
              <View style={styles.headingGroup}>
                <Text accessibilityRole="header" style={[typography.hero, title]}>Projects</Text>
                {library && <Text accessibilityLabel={`${library.length} ${library.length === 1 ? 'Project' : 'Projects'}`}
                  style={[styles.countPill, {
                    backgroundColor: light ? colors.actionSurface : `${colors.accent}1A`,
                    borderColor: `${colors.accent}40`,
                    color: colors.accent,
                  }]}>
                  {library.length} {library.length === 1 ? 'Project' : 'Projects'}
                </Text>}
              </View>
              <GildedButton label="New Project" size="compact" onPress={openCreate}
                icon={{ ios: 'plus', android: 'add', web: 'add' }} />
            </View>
            <View style={[styles.searchField, searchFieldSurface]}>
              <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                <SymbolView name={{ ios: 'magnifyingglass', android: 'search', web: 'search' }} tintColor={colors.muted} size={18} />
              </View>
              <TextInput accessibilityLabel="Search projects" accessibilityHint="Filters projects by name"
                placeholder="Search projects" placeholderTextColor={colors.muted}
                value={search} onChangeText={setSearch}
                onFocus={() => setSearchFocused(true)} onBlur={() => setSearchFocused(false)}
                autoCorrect={false} returnKeyType="search" style={[styles.searchInput, text]} />
              {!!search && (
                <Pressable accessibilityRole="button" accessibilityLabel="Clear project search" hitSlop={4}
                  onPress={() => setSearch('')}
                  style={({ pressed }) => [styles.searchClear, pressed && { backgroundColor: colors.oliveBadge }]}>
                  <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                    <SymbolView name={{ ios: 'xmark.circle.fill', android: 'cancel', web: 'cancel' }} tintColor={colors.muted} size={18} />
                  </View>
                </Pressable>
              )}
            </View>
            {!!error && (
              <View style={[styles.feedbackCard, { backgroundColor: colors.surface, borderColor: `${errorColor}55` }]}>
                <View style={styles.feedbackRow}>
                  <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                    <SymbolView name={{ ios: 'exclamationmark.triangle', android: 'warning', web: 'warning' }} size={17} tintColor={errorColor} />
                  </View>
                  <Text accessibilityRole="alert" style={[typography.subtitle, text, styles.feedbackMessage]}>{error}</Text>
                </View>
                <Pressable accessibilityRole="button" onPress={() => void refresh()}
                  android_ripple={ripple(errorColor, 0.26)}
                  style={({ pressed }) => [styles.retry, { borderColor: `${errorColor}88` }, pressed && styles.pressedSoft]}>
                  <Text style={[typography.subtitle, { color: errorColor, fontWeight: '600' }]}>Try again</Text>
                </Pressable>
              </View>
            )}
          </View>
        }
        ListEmptyComponent={loading && !library
          ? <ProjectListSkeleton reduceMotion={reduceMotion}
              cardStyle={listCard}
              blockStyle={{ backgroundColor: colors.muted + '33' }} />
          : library && !error
            ? (library.length
              ? <View style={[styles.emptyCard, listCard]}>
                  <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
                    style={[styles.emptyIconSurface, { backgroundColor: colors.actionSurface }]}>
                    <SymbolView name={{ ios: 'magnifyingglass', android: 'search', web: 'search' }} size={20} tintColor={colors.accent} />
                  </View>
                  <Text style={[styles.emptyTitle, { color: colors.cardText }]}>No matching projects</Text>
                  <Text style={[styles.emptyText, muted]}>
                    {search.trim() ? `No projects match “${search.trim()}”. Try a different name.` : 'No projects match your search.'}
                  </Text>
                  <Pressable accessibilityRole="button" onPress={() => setSearch('')}
                    android_ripple={ripple(colors.accent, 0.30)}
                    style={({ pressed }) => [styles.emptyAction, { backgroundColor: colors.actionSurface, borderColor: colors.border }, pressed && styles.pressedSoft]}>
                    <Text style={[styles.emptyActionText, { color: colors.accent }]}>Clear search</Text>
                  </Pressable>
                </View>
              : <View style={[styles.emptyCard, listCard]}>
                  <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
                    style={[styles.emptyIconSurface, { backgroundColor: colors.actionSurface }]}>
                    <SymbolView name={{ ios: 'folder.badge.plus', android: 'create_new_folder', web: 'create_new_folder' }} size={20} tintColor={colors.accent} />
                  </View>
                  <Text style={[styles.emptyTitle, { color: colors.cardText }]}>No projects yet</Text>
                  <Text style={[styles.emptyText, muted]}>Create your first project to get started.</Text>
                  <GildedButton label="New Project" size="compact" onPress={openCreate}
                    icon={{ ios: 'plus', android: 'add', web: 'add' }} />
                </View>)
            : undefined}
        renderItem={({ item }) => {
          const editable = canEditProject(item) && canViewProject(item, 'builder');
          const deletable = canDeleteProject(item);
          return (
            <View style={[styles.projectCard, cardSurface]}>
              <CardMaterialLayers light={light} nativeGlass={cardMaterial.nativeGlass} radius={radius.tile} variant="tile" />
              <Pressable accessibilityRole="button" accessibilityLabel={'Open ' + item.name}
                onPress={() => { setSelectedId(item.id); setSelectedView(null); setFeedback(''); setShowAccess(false); }}
                style={({ pressed }) => [styles.projectOpen, { paddingRight: editable || deletable ? 4 : 16 },
                  pressed && { backgroundColor: colors.feedback }]}>
                <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
                  style={[styles.folderTile, folderTileSurface]}>
                  <SymbolView name={{ ios: 'folder', android: 'folder', web: 'folder' }} size={18} tintColor={colors.accent} />
                </View>
                <View style={styles.projectCopy}>
                  <Text style={[typography.tile, styles.projectName, { color: colors.cardText }]}>{item.name}</Text>
                  <Text style={[styles.accessBadge,
                    light ? { backgroundColor: '#F5EFE4', borderColor: '#D9CCB8' } : { backgroundColor: colors.inset, borderColor: colors.border },
                    muted]}>
                    {isProjectOwner(item) ? 'Owned' : 'Shared'}
                  </Text>
                </View>
                <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                  <SymbolView name={{ ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' }} size={15} tintColor={colors.muted} />
                </View>
              </Pressable>
              {(editable || deletable) && (
                <View style={styles.cardActions}>
                  {editable && (
                    <Pressable accessibilityRole="button" accessibilityLabel={'Edit ' + item.name} onPress={() => openEdit(item)}
                      android_ripple={ripple(colors.accent, 0.30)}
                      style={({ pressed }) => [styles.cardIconAction, pressed && { backgroundColor: colors.oliveBadge }]}>
                      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                        <SymbolView name={{ ios: 'pencil', android: 'edit', web: 'edit' }} size={17} tintColor={colors.accent} />
                      </View>
                    </Pressable>
                  )}
                  {editable && deletable && <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
                    style={[styles.actionDivider, { backgroundColor: `${colors.border}55` }]} />}
                  {deletable && (
                    <Pressable accessibilityRole="button" accessibilityLabel={'Delete ' + item.name} onPress={() => deleteProject(item)}
                      android_ripple={ripple(errorColor, 0.26)}
                      style={({ pressed }) => [styles.cardIconAction, pressed && { backgroundColor: errorColor + '1A' }]}>
                      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                        <SymbolView name={{ ios: 'trash', android: 'delete', web: 'delete' }} size={17} tintColor={colors.accent} />
                      </View>
                    </Pressable>
                  )}
                </View>
              )}
            </View>
          );
        }}
      />
      {formVisible && <ProjectForm key={formProject?.id ?? 'new'} visible={true} colors={colors} project={formProject ?? undefined}
        onCancel={() => { setFormVisible(false); setFormProject(null); }}
        onSave={saveForm} />}
    </>
  );
}

function ProjectListSkeleton({ reduceMotion, cardStyle, blockStyle }: {
  reduceMotion: boolean;
  cardStyle: { backgroundColor: string; borderColor: string };
  blockStyle: { backgroundColor: string };
}) {
  const [opacity] = useState(() => new Animated.Value(0.55));

  useEffect(() => {
    if (reduceMotion) { opacity.setValue(0.8); return; }
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(opacity, { toValue: 0.95, duration: 800, useNativeDriver: true }),
      Animated.timing(opacity, { toValue: 0.55, duration: 800, useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [opacity, reduceMotion]);

  return (
    <View accessible accessibilityRole="progressbar" accessibilityLabel="Loading projects" style={styles.skeletonList}>
      {[0, 1, 2].map(index => (
        <Animated.View key={index} accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
          style={[styles.skeletonCard, cardStyle, { opacity }]}>
          <View style={[styles.skeletonIcon, blockStyle]} />
          <View style={styles.skeletonLines}>
            <View style={[styles.skeletonBar, styles.skeletonBarWide, blockStyle]} />
            <View style={[styles.skeletonBar, styles.skeletonBarNarrow, blockStyle]} />
          </View>
        </Animated.View>
      ))}
    </View>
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
  projectList: { gap: 12 },
  group: { gap: spacing.compact },
  projectDetailStack: { gap: spacing.xs },
  projectHeader: { gap: 0 },
  projectTitleBlock: { minWidth: 0, gap: spacing.xs },
  listHeading: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  headingGroup: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm, flexShrink: 1, minWidth: 0 },
  countPill: { paddingHorizontal: 10, paddingVertical: 3, borderRadius: 999, borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden', fontSize: 12, fontWeight: '600' },
  projectActionRow: { width: '100%', flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'flex-end',
    columnGap: spacing.sm, rowGap: spacing.xs },
  detailActions: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  projectTitle: { flexShrink: 1 },
  moduleRail: { borderWidth: 1, borderRadius: radius.projects, overflow: 'hidden' },
  moduleTabRow: { flexGrow: 1, flexDirection: 'row', alignItems: 'stretch' },
  moduleTab: { flexGrow: 1, flexBasis: 0, minWidth: 68, minHeight: 59, alignItems: 'center', justifyContent: 'center', gap: 2,
    paddingHorizontal: 2, paddingVertical: spacing.xs, borderRadius: radius.menu },
  moduleTabLabel: { fontSize: 11, lineHeight: 14, fontWeight: '600', textAlign: 'center' },
  moduleTabIndicator: { position: 'absolute', bottom: 0, width: 36, height: 3, borderRadius: 2 },
  badge: { alignSelf: 'flex-start', paddingHorizontal: spacing.sm, paddingVertical: spacing.xs, borderRadius: radius.badge,
    overflow: 'hidden', fontSize: 12, fontWeight: '600' },
  searchField: { minHeight: size.target, flexDirection: 'row', alignItems: 'center', gap: spacing.sm,
    paddingHorizontal: spacing.compact, borderWidth: 1, borderRadius: radius.badge, borderCurve: 'continuous' },
  searchInput: { flex: 1, minWidth: 0, paddingVertical: spacing.sm, fontSize: 16 },
  searchClear: { width: 40, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: radius.badge, marginRight: -8 },
  card: { borderRadius: radius.tile, borderWidth: StyleSheet.hairlineWidth, padding: spacing.compact, gap: spacing.sm },
  projectCard: { minHeight: 68, flexDirection: 'row', alignItems: 'center',
    borderRadius: radius.tile, borderCurve: 'continuous' },
  projectOpen: { flex: 1, minWidth: 0, minHeight: 48, flexDirection: 'row', alignItems: 'center',
    gap: 8, paddingLeft: 10, paddingVertical: 10 },
  cardActions: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingRight: 10 },
  folderTile: { width: 38, height: 38, borderRadius: radius.badge, borderCurve: 'continuous',
    alignItems: 'center', justifyContent: 'center' },
  projectCopy: { flex: 1, flexShrink: 1, minWidth: 0, gap: 2 },
  projectName: { flexShrink: 1, alignSelf: 'stretch' },
  accessBadge: { alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden', fontSize: 11, fontWeight: '600' },
  cardIconAction: { width: MIN_TOUCH, height: MIN_TOUCH, alignItems: 'center', justifyContent: 'center', borderRadius: radius.badge, overflow: 'hidden' },
  inset: { padding: 14, borderRadius: 14, borderWidth: StyleSheet.hairlineWidth },
  previewSection: { gap: spacing.xs },
  previewActions: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  iconAction: { width: MIN_TOUCH, height: MIN_TOUCH, alignItems: 'center', justifyContent: 'center', borderRadius: radius.badge, overflow: 'hidden' },
  actionDivider: { width: StyleSheet.hairlineWidth, height: 16 },
  feedbackCard: { gap: spacing.sm, padding: spacing.compact, borderRadius: radius.badge, borderWidth: StyleSheet.hairlineWidth },
  feedbackRow: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  feedbackMessage: { flex: 1, minWidth: 0 },
  emptyCard: { alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.lg, paddingHorizontal: spacing.md,
    borderRadius: radius.tile, borderWidth: StyleSheet.hairlineWidth },
  emptyIconSurface: { width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  emptyTitle: { fontSize: 16, fontWeight: '600', textAlign: 'center' },
  emptyText: { fontSize: 14, lineHeight: 20, textAlign: 'center' },
  emptyAction: { minHeight: MIN_TOUCH, justifyContent: 'center', alignItems: 'center', paddingHorizontal: spacing.md,
    borderRadius: radius.badge, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  emptyActionText: { fontSize: 13, fontWeight: '600' },
  skeletonList: { gap: 12 },
  skeletonCard: { minHeight: 68, flexDirection: 'row', alignItems: 'center', gap: spacing.compact, paddingVertical: 10,
    paddingHorizontal: spacing.compact, borderRadius: radius.tile, borderCurve: 'continuous', borderWidth: StyleSheet.hairlineWidth },
  skeletonIcon: { width: 38, height: 38, borderRadius: radius.badge },
  skeletonLines: { flex: 1, minWidth: 0, gap: 8 },
  skeletonBar: { height: 10, borderRadius: 5 },
  skeletonBarWide: { width: '62%' },
  skeletonBarNarrow: { width: '34%' },
  iconSurface: { width: 34, height: 34, borderRadius: radius.badge, alignItems: 'center', justifyContent: 'center' },
  retry: { alignSelf: 'flex-start', minHeight: MIN_TOUCH, justifyContent: 'center', paddingHorizontal: spacing.compact,
    borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.badge, overflow: 'hidden' },
  pressed: { opacity: 0.76 },
  pressedSoft: { opacity: 0.8 },
});
