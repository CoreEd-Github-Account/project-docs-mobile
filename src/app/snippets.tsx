import { useCallback, useEffect, useRef, useState, type ComponentProps } from 'react';
import * as Clipboard from 'expo-clipboard';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import {
  AccessibilityInfo, ActivityIndicator, FlatList, Keyboard, KeyboardAvoidingView, Modal,
  Platform, Pressable, ScrollView, Share, StyleSheet, Text, TextInput, View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AuthBackground } from '@/components/auth-background';
import { CategoryFilters } from '@/components/category-filters';
import { FormFooterAction } from '@/components/form-footer-action';
import { InnerBackButton } from '@/components/inner-back-button';
import { loadSnippetLibrary, snippetShareUrl, type Snippet } from '@/lib/snippets';
import { useAppearance } from '@/providers/appearance-provider';
import { useAuth } from '@/providers/auth-provider';
import { brand, dashboard, libraryPalettes, lightInnerCard, palettes, type LibraryColors } from '@/theme/colors';

type Library = Awaited<ReturnType<typeof loadSnippetLibrary>>;
type NewSnippetDraft = { title: string; description: string; content: string; category: string | null };
type NewCategory = { name: string; icon?: string };
type CategoryInfo = NewCategory & { id?: string };
type CategoryDeleteTarget = { id: string; name: string };
const { spacing, radius, size, typography } = dashboard;
const normalize = (value: string) => value.trim().toLowerCase();
const apiUrl = process.env.EXPO_PUBLIC_API_URL?.trim().replace(/\/+$/, '') ?? '';
const newCategoryActionId = '__new_category_action__';
const uncategorizedFilterId = '__uncategorized__';
const categoryIcons = ['🏷️', '📁', '💻', '⚡', '🔑', '📝', '🚀', '💡', '🛠️', '🔗', '🔒', '🌐'] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isSnippetResponse(value: unknown): value is Snippet {
  return isRecord(value) && typeof value.id === 'string' && typeof value.title === 'string' &&
    typeof value.content === 'string' && typeof value.category === 'string' &&
    (value.description === undefined || typeof value.description === 'string');
}

async function postNewSnippet(token: string, draft: NewSnippetDraft, signal: AbortSignal, id?: string): Promise<Snippet> {
  if (!/^https:\/\/[^\s]+$/i.test(apiUrl)) throw new Error('Snippets are not connected yet.');

  const response = await fetch(`${apiUrl}/api/snippets`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    credentials: 'omit',
    redirect: 'error',
    signal,
    body: JSON.stringify({
      ...(id ? { id } : {}),
      title: draft.title,
      description: draft.description,
      content: draft.content,
      category: draft.category ?? 'general',
    }),
  });

  let data: unknown;
  try {
    data = await response.json();
  } catch {
    throw new Error('The server returned an unexpected response. Please try again.');
  }

  if (!response.ok) {
    if (response.status === 401) throw new Error('Your session has expired. Sign in again to save a snippet.');
    if (response.status === 400 && isRecord(data) && typeof data.error === 'string') throw new Error(data.error);
    if (response.status >= 500) throw new Error('Could not save the snippet right now. Please try again later.');
    throw new Error('Could not save the snippet. Please try again.');
  }

  if (!isRecord(data) || data.success !== true || !isSnippetResponse(data.item)) {
    throw new Error('The server returned an unexpected snippet. Please try again.');
  }
  return data.item;
}

function isNewCategory(value: unknown): value is NewCategory {
  return isRecord(value) && typeof value.name === 'string' &&
    (value.icon === undefined || typeof value.icon === 'string');
}

async function postNewCategory(token: string, name: string, icon: string, signal: AbortSignal): Promise<NewCategory> {
  if (!/^https:\/\/[^\s]+$/i.test(apiUrl)) throw new Error('Categories are not connected yet.');

  const response = await fetch(`${apiUrl}/api/snippets/categories`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    credentials: 'omit',
    redirect: 'error',
    signal,
    body: JSON.stringify({ name, icon, color: 'rose' }),
  });

  let data: unknown;
  try {
    data = await response.json();
  } catch {
    throw new Error('The server returned an unexpected response. Please try again.');
  }

  if (!response.ok) {
    if (response.status === 401) throw new Error('Your session has expired. Sign in again to create a category.');
    if (response.status === 400 && isRecord(data) && typeof data.error === 'string') throw new Error(data.error);
    if (response.status >= 500) throw new Error('Could not create the category right now. Please try again later.');
    throw new Error('Could not create the category. Please try again.');
  }

  if (!isRecord(data) || data.success !== true || !isNewCategory(data.category)) {
    throw new Error('The server returned an unexpected category. Please try again.');
  }
  return data.category;
}

async function deleteSnippetRequest(token: string, id: string, signal: AbortSignal): Promise<void> {
  if (!/^https:\/\/[^\s]+$/i.test(apiUrl)) throw new Error('Snippets are not connected yet.');

  const response = await fetch(`${apiUrl}/api/snippets?id=${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
    credentials: 'omit',
    redirect: 'error',
    signal,
  });

  let data: unknown;
  try {
    data = await response.json();
  } catch {
    throw new Error('The server returned an unexpected response. Please try again.');
  }

  if (!response.ok) {
    if (response.status === 401) throw new Error('Your session has expired. Sign in again to delete a snippet.');
    if (response.status === 400 && isRecord(data) && typeof data.error === 'string') throw new Error(data.error);
    if (response.status >= 500) throw new Error('Could not delete the snippet right now. Please try again later.');
    throw new Error('Could not delete the snippet. Please try again.');
  }

  if (!isRecord(data) || data.success !== true) {
    throw new Error('The server returned an unexpected response. Please try again.');
  }
}

async function deleteCategoryRequest(token: string, id: string, signal: AbortSignal): Promise<void> {
  if (!/^https:\/\/[^\s]+$/i.test(apiUrl)) throw new Error('Categories are not connected yet.');

  const response = await fetch(`${apiUrl}/api/snippets/categories?id=${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
    credentials: 'omit',
    redirect: 'error',
    signal,
  });

  let data: unknown;
  try {
    data = await response.json();
  } catch {
    throw new Error('The server returned an unexpected response. Please try again.');
  }

  if (!response.ok) {
    if (response.status === 401) throw new Error('Your session has expired. Sign in again to delete a category.');
    if (response.status === 400 && isRecord(data) && typeof data.error === 'string') throw new Error(data.error);
    if (response.status >= 500) throw new Error('Could not delete the category right now. Please try again later.');
    throw new Error('Could not delete the category. Please try again.');
  }

  if (!isRecord(data) || data.success !== true) {
    throw new Error('The server returned an unexpected response. Please try again.');
  }
}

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
  const secondaryTextOverride = appearance === 'light' ? '#625B50' : undefined;
  const secondaryTextColor = secondaryTextOverride ?? colors.muted;
  const errorColor = palettes[appearance].error;
  const insets = useSafeAreaInsets();
  const [library, setLibrary] = useState<Library | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<string | null>(null);
  const [selected, setSelected] = useState<Snippet | null>(null);
  const [shareStatus, setShareStatus] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [editingSnippet, setEditingSnippet] = useState<Snippet | null>(null);
  const [newSnippet, setNewSnippet] = useState<NewSnippetDraft>({ title: '', description: '', content: '', category: 'general' });
  const [createError, setCreateError] = useState('');
  const [savingSnippet, setSavingSnippet] = useState(false);
  const [newCategoryOpen, setNewCategoryOpen] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [newCategoryIcon, setNewCategoryIcon] = useState<string>(categoryIcons[0]);
  const [newCategoryError, setNewCategoryError] = useState('');
  const [savingCategory, setSavingCategory] = useState(false);
  const [categoryFromSnippet, setCategoryFromSnippet] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Snippet | null>(null);
  const [deleteError, setDeleteError] = useState('');
  const [deletingSnippet, setDeletingSnippet] = useState(false);
  const [categoryDeleteTarget, setCategoryDeleteTarget] = useState<CategoryDeleteTarget | null>(null);
  const [categoryDeleteError, setCategoryDeleteError] = useState('');
  const [deletingCategory, setDeletingCategory] = useState(false);
  const request = useRef<AbortController | null>(null);
  const saveRequest = useRef<AbortController | null>(null);
  const categoryRequest = useRef<AbortController | null>(null);
  const deleteRequest = useRef<AbortController | null>(null);
  const deleteCategoryRequestRef = useRef<AbortController | null>(null);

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
      const saveController = saveRequest.current;
      saveRequest.current = null;
      saveController?.abort();
      const categoryController = categoryRequest.current;
      categoryRequest.current = null;
      categoryController?.abort();
      const deleteController = deleteRequest.current;
      deleteRequest.current = null;
      deleteController?.abort();
      const deleteCategoryController = deleteCategoryRequestRef.current;
      deleteCategoryRequestRef.current = null;
      deleteCategoryController?.abort();
    };
  }, [refresh]);

  useEffect(() => {
    if (!linkedId || loading || error || !library) return;
    const snippet = library.snippets.find(item => item.id === linkedId);
    setSelected(snippet ?? null);
    setShareStatus(snippet ? '' : 'This snippet is unavailable to your account.');
    router.setParams({ snippetId: '' });
  }, [linkedId, loading, error, library]);

  useEffect(() => {
    if (shareStatus !== 'Category created.') return;
    const timeout = setTimeout(() => {
      setShareStatus(current => current === 'Category created.' ? '' : current);
    }, 1000);
    return () => clearTimeout(timeout);
  }, [shareStatus]);

  const categories = new Map<string, CategoryInfo>();
  for (const item of library?.categories ?? []) {
    const itemWithId = item as typeof item & { id?: unknown };
    categories.set(normalize(item.name), {
      ...item,
      id: typeof itemWithId.id === 'string' ? itemWithId.id : undefined,
    });
  }
  for (const item of library?.snippets ?? []) {
    const key = normalize(item.category);
    if (key && !categories.has(key)) categories.set(key, { name: item.category });
  }
  const activeCategory = category === uncategorizedFilterId
    ? uncategorizedFilterId
    : category && categories.has(category) ? category : null;
  const activeCategoryInfo = activeCategory ? categories.get(activeCategory) : undefined;
  const uncategorizedCount = (library?.snippets ?? []).filter(item => !item.category.trim()).length;
  const createCategoryOptions = [
    ...(!categories.has('general') ? [{ id: 'general', label: 'General' }] : []),
    ...[...categories.values()].map(item => ({
      id: item.name,
      label: item.icon ? `${item.icon} ${item.name}` : item.name,
    })),
    { id: newCategoryActionId, label: '+ New' },
  ];
  const query = normalize(search);
  const visible = (library?.snippets ?? []).filter(item =>
    (!activeCategory || (activeCategory === uncategorizedFilterId
      ? !item.category.trim()
      : normalize(item.category) === activeCategory)) &&
    (!query || [item.title, item.description, item.content, item.category].some(value => value?.toLowerCase().includes(query))),
  );

  const closeDetail = () => setSelected(null);

  function openCreate() {
    setEditingSnippet(null);
    setNewSnippet({ title: '', description: '', content: '', category: 'general' });
    setCreateError('');
    setCreateOpen(true);
  }

  function openEdit(item: Snippet) {
    setEditingSnippet(item);
    setNewSnippet({
      title: item.title,
      description: item.description ?? '',
      content: item.content,
      category: item.category || 'general',
    });
    setCreateError('');
    setCreateOpen(true);
  }

  function closeCreate() {
    if (savingSnippet) return;
    setCreateOpen(false);
    setEditingSnippet(null);
    setCreateError('');
  }

  function openNewCategory(fromSnippet: boolean) {
    if (fromSnippet && savingSnippet) return;
    setNewCategoryName('');
    setNewCategoryIcon(categoryIcons[0]);
    setNewCategoryError('');
    setCategoryFromSnippet(fromSnippet);
    if (fromSnippet) setCreateOpen(false);
    setNewCategoryOpen(true);
  }

  function closeNewCategory() {
    if (savingCategory) return;
    setNewCategoryOpen(false);
    setNewCategoryError('');
    if (categoryFromSnippet) setCreateOpen(true);
  }

  function openDelete(item: Snippet) {
    setDeleteError('');
    setDeleteTarget(item);
  }

  function closeDelete() {
    if (deletingSnippet) return;
    setDeleteTarget(null);
    setDeleteError('');
  }

  function openDeleteCategory(id: string) {
    const target = [...categories.values()].find(item => item.id === id);
    if (!target) return;
    setCategoryDeleteError('');
    setCategoryDeleteTarget({ id, name: target.name });
  }

  function closeDeleteCategory() {
    if (deletingCategory) return;
    setCategoryDeleteTarget(null);
    setCategoryDeleteError('');
  }

  async function saveSnippet() {
    if (savingSnippet) return;
    const title = newSnippet.title.trim();
    const content = newSnippet.content.trim();
    if (!title || !content) {
      setCreateError('Enter a title and content for this snippet.');
      return;
    }

    Keyboard.dismiss();
    const controller = new AbortController();
    saveRequest.current = controller;
    const timeout = setTimeout(() => controller.abort(), 15000);
    setSavingSnippet(true);
    setCreateError('');

    try {
      const item = await postNewSnippet(token, {
        title,
        description: newSnippet.description.trim(),
        content,
        category: newSnippet.category,
      }, controller.signal, editingSnippet?.id);
      if (saveRequest.current !== controller) return;

      const wasEditing = editingSnippet !== null;
      setLibrary(current => {
        const snippets = current?.snippets ?? [];
        const alreadyPresent = snippets.some(snippet => snippet.id === item.id);
        return {
          snippets: wasEditing && alreadyPresent
            ? snippets.map(snippet => snippet.id === item.id ? item : snippet)
            : [item, ...snippets.filter(snippet => snippet.id !== item.id)],
          categories: current?.categories ?? [],
        };
      });
      setCreateOpen(false);
      setEditingSnippet(null);
      setNewSnippet({ title: '', description: '', content: '', category: 'general' });
      setShareStatus(wasEditing ? 'Snippet updated.' : 'Snippet saved.');
      void refresh();
    } catch (cause) {
      if (saveRequest.current !== controller) return;
      if (controller.signal.aborted) {
        setCreateError('Saving timed out. Please try again.');
      } else if (cause instanceof TypeError) {
        setCreateError('Cannot reach the server. Check your connection and try again.');
      } else {
        setCreateError(cause instanceof Error ? cause.message : 'Could not save the snippet. Please try again.');
      }
    } finally {
      clearTimeout(timeout);
      if (saveRequest.current === controller) {
        saveRequest.current = null;
        setSavingSnippet(false);
      }
    }
  }

  async function saveNewCategory() {
    if (savingCategory) return;
    const name = newCategoryName.trim();
    if (!name) {
      setNewCategoryError('Enter a category name.');
      return;
    }

    Keyboard.dismiss();
    const controller = new AbortController();
    categoryRequest.current = controller;
    const timeout = setTimeout(() => controller.abort(), 15000);
    setSavingCategory(true);
    setNewCategoryError('');

    try {
      const created = await postNewCategory(token, name, newCategoryIcon, controller.signal);
      if (categoryRequest.current !== controller) return;

      setLibrary(current => {
        const existing = current?.categories ?? [];
        const alreadyPresent = existing.some(item => normalize(item.name) === normalize(created.name));
        return {
          snippets: current?.snippets ?? [],
          categories: alreadyPresent ? existing : [...existing, created],
        };
      });
      if (categoryFromSnippet) {
        setNewSnippet(current => ({ ...current, category: created.name }));
        setCreateOpen(true);
      }
      setNewCategoryOpen(false);
      setNewCategoryName('');
      setShareStatus('Category created.');
      void refresh();
    } catch (cause) {
      if (categoryRequest.current !== controller) return;
      if (controller.signal.aborted) {
        setNewCategoryError('Creating the category timed out. Please try again.');
      } else if (cause instanceof TypeError) {
        setNewCategoryError('Cannot reach the server. Check your connection and try again.');
      } else {
        setNewCategoryError(cause instanceof Error ? cause.message : 'Could not create the category. Please try again.');
      }
    } finally {
      clearTimeout(timeout);
      if (categoryRequest.current === controller) {
        categoryRequest.current = null;
        setSavingCategory(false);
      }
    }
  }

  async function deleteSnippet() {
    if (!deleteTarget || deletingSnippet) return;
    const target = deleteTarget;
    const controller = new AbortController();
    deleteRequest.current = controller;
    const timeout = setTimeout(() => controller.abort(), 15000);
    setDeletingSnippet(true);
    setDeleteError('');

    try {
      await deleteSnippetRequest(token, target.id, controller.signal);
      if (deleteRequest.current !== controller) return;

      setLibrary(current => current
        ? { ...current, snippets: current.snippets.filter(snippet => snippet.id !== target.id) }
        : current);
      setDeleteTarget(null);
      setShareStatus('Snippet deleted.');
      void refresh();
    } catch (cause) {
      if (deleteRequest.current !== controller) return;
      if (controller.signal.aborted) {
        setDeleteError('Deleting timed out. Please try again.');
      } else if (cause instanceof TypeError) {
        setDeleteError('Cannot reach the server. Check your connection and try again.');
      } else {
        setDeleteError(cause instanceof Error ? cause.message : 'Could not delete the snippet. Please try again.');
      }
    } finally {
      clearTimeout(timeout);
      if (deleteRequest.current === controller) {
        deleteRequest.current = null;
        setDeletingSnippet(false);
      }
    }
  }

  async function deleteCategory() {
    if (!categoryDeleteTarget || deletingCategory) return;
    const target = categoryDeleteTarget;
    const movedCount = (library?.snippets ?? []).filter(item => normalize(item.category) === normalize(target.name)).length;
    const controller = new AbortController();
    deleteCategoryRequestRef.current = controller;
    const timeout = setTimeout(() => controller.abort(), 15000);
    setDeletingCategory(true);
    setCategoryDeleteError('');

    try {
      await deleteCategoryRequest(token, target.id, controller.signal);
      if (deleteCategoryRequestRef.current !== controller) return;

      setLibrary(current => current ? {
        ...current,
        categories: current.categories.filter(item => {
          const itemId = (item as typeof item & { id?: unknown }).id;
          return typeof itemId === 'string'
            ? itemId !== target.id
            : normalize(item.name) !== normalize(target.name);
        }),
        snippets: current.snippets.map(item => normalize(item.category) === normalize(target.name)
          ? { ...item, category: '' }
          : item),
      } : current);
      if (normalize(category ?? '') === normalize(target.name)) {
        setCategory(movedCount > 0 ? uncategorizedFilterId : null);
      }
      setCategoryDeleteTarget(null);
      setShareStatus('Category deleted. Its snippets were moved to Uncategorized.');
      // Keep the empty category values from the delete response; the current GET API
      // presents empty database categories as "general" when the library is reloaded.
    } catch (cause) {
      if (deleteCategoryRequestRef.current !== controller) return;
      if (controller.signal.aborted) {
        setCategoryDeleteError('Deleting timed out. The library will be refreshed; check the category before retrying.');
      } else if (cause instanceof TypeError) {
        setCategoryDeleteError('Cannot confirm the result because the server could not be reached. Refresh the library and check the category.');
      } else {
        setCategoryDeleteError(cause instanceof Error ? cause.message : 'Could not delete the category. Please try again.');
      }
      void refresh();
    } finally {
      clearTimeout(timeout);
      if (deleteCategoryRequestRef.current === controller) {
        deleteCategoryRequestRef.current = null;
        setDeletingCategory(false);
      }
    }
  }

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
  const searchSurface = { backgroundColor: colors.surface, borderColor: colors.searchBorder };
  const glassSurface = { ...surface, backgroundColor: `${colors.surface}CC` };
  const codeSurface = { backgroundColor: colors.inset };
  const categoryAccent = appearance === 'light' ? brand.olive : colors.accent;
  const categorySurface = colors.oliveBadge;
  const categoryBadgeText = appearance === 'light' ? colors.accent : categoryAccent;
  const cardText = { color: colors.cardText };
  const text = { color: colors.text };
  const muted = { color: secondaryTextColor };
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
              <Text accessibilityRole="header" style={[typography.hero, { color: colors.heading }]}>Snippets</Text>
              <CardIconAction
                colors={colors}
                accentColor="#BBA583"
                accentSurfaceColor="rgba(187, 165, 131, 0.16)"
                label="Create a new snippet"
                hint="Opens the new snippet form."
                name={{ ios: 'plus', android: 'add', web: 'add' }}
                onPress={openCreate}
              />
            </View>
            <View style={[styles.searchContainer, searchSurface]}>
              <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                <SymbolView name={{ ios: 'magnifyingglass', android: 'search', web: 'search' }}
                  tintColor={colors.muted} size={18} />
              </View>
              <TextInput
                accessibilityLabel="Search snippets"
                placeholder="Search snippets"
                placeholderTextColor={secondaryTextColor}
                value={search}
                onChangeText={setSearch}
                autoCorrect={false}
                style={[styles.searchInput, text]}
              />
              {!!search && (
                <Pressable accessibilityRole="button" accessibilityLabel="Clear snippet search"
                  onPress={() => setSearch('')} style={({ pressed }) => [styles.searchClear, pressed && { backgroundColor: colors.menu }]}>
                  <SymbolView name={{ ios: 'xmark.circle.fill', android: 'cancel', web: 'cancel' }}
                    tintColor={colors.muted} size={18} />
                </Pressable>
              )}
            </View>
            <View style={styles.categoryBar}>
              <View style={styles.categoryScroller}>
                <CategoryFilters appearance={appearance} selected={activeCategory} onSelect={setCategory}
                  options={[
                    { id: null, label: 'All' },
                    ...[...categories].map(([id, item]) => ({
                      id, label: item.icon ? `${item.icon} ${item.name}` : item.name,
                    })),
                    ...(uncategorizedCount > 0 ? [{ id: uncategorizedFilterId, label: 'Uncategorized', count: uncategorizedCount }] : []),
                  ]} countNoun="snippet" />
              </View>
              <View style={[styles.categoryActionRow, !activeCategoryInfo?.id && styles.categoryActionRowEnd]}>
                {activeCategoryInfo?.id && (
                  <Action label="Delete Category" colors={colors} destructiveColor={errorColor}
                    labelColor={appearance === 'light' ? brand.deepBurgundy : errorColor}
                    plain onPress={() => openDeleteCategory(activeCategoryInfo.id!)} />
                )}
                <Action label="+ New Category" colors={colors}
                  labelColor={appearance === 'light' ? '#625B50' : '#BBA583'} plain
                  onPress={() => openNewCategory(false)} />
              </View>
            </View>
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
            <View style={styles.cardBody}>
              <Pressable accessibilityRole="button" accessibilityLabel={`View ${item.title}`}
                accessibilityHint={item.description || undefined} onPress={() => setSelected(item)}
                style={({ pressed }) => [styles.cardHeadingPressable, pressed && { backgroundColor: colors.menu }]}>
              <View style={styles.cardHeading}>
                <View style={styles.cardTitleRow}>
                  <Text style={[typography.tile, styles.cardTitle, cardText]}>{item.title}</Text>
                  {!!item.category && (
                    <Text style={[styles.categoryBadge, { color: categoryBadgeText, backgroundColor: categorySurface }]}>
                      {item.category}
                    </Text>
                  )}
                </View>
                {!!item.description && (
                  <Text style={[typography.subtitle, styles.cardDescription, muted]}
                    numberOfLines={2} ellipsizeMode="tail">{item.description}</Text>
                )}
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
                <CardIconAction
                  colors={colors}
                  label={`Edit ${item.title}`}
                  hint="Opens this snippet in the edit form."
                  name={{ ios: 'pencil', android: 'edit', web: 'edit' }}
                  onPress={() => openEdit(item)}
                />
                <CardIconAction
                  colors={colors}
                  label={`Delete ${item.title}`}
                  hint="Asks you to confirm before deleting this snippet."
                  name={{ ios: 'trash', android: 'delete', web: 'delete' }}
                  onPress={() => openDelete(item)}
                />
              </View>
              <Pressable accessibilityRole="button" accessibilityLabel={`View content of ${item.title}`}
                onPress={() => setSelected(item)}
                style={({ pressed }) => [styles.codePreview, appearance === 'light' ? lightInnerCard : codeSurface,
                  pressed && { backgroundColor: colors.menu }]}>
                {appearance === 'light' && <View pointerEvents="none" accessible={false} style={styles.frostOutline} />}
                <Text numberOfLines={4} style={[styles.code, text]}>{item.content}</Text>
              </Pressable>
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
              <InnerBackButton label={editingSnippet ? 'Cancel snippet edit' : 'Cancel new snippet'}
                appearance={appearance} onPress={closeCreate} />
              <Text accessibilityRole="header" style={[typography.projects, { color: colors.heading }]}>
                {editingSnippet ? 'Edit Snippet' : 'New Snippet'}
              </Text>
              <View style={[styles.form, surface]}>
                <View style={styles.formField}>
                  <Text style={[styles.formLabel, muted]}>Title <Text style={{ color: errorColor }}>*</Text></Text>
                  <TextInput
                    accessibilityLabel="Snippet title"
                    placeholder="Snippet title"
                    placeholderTextColor={secondaryTextColor}
                    value={newSnippet.title}
                    onChangeText={title => setNewSnippet(current => ({ ...current, title }))}
                    editable={!savingSnippet}
                    autoCapitalize="sentences"
                    style={[styles.formInput, surface, text]}
                  />
                </View>
                <View style={styles.formField}>
                  <Text style={[styles.formLabel, muted]}>Category</Text>
                  <CategoryFilters
                    appearance={appearance}
                    selected={newSnippet.category}
                    onSelect={category => category === newCategoryActionId
                      ? openNewCategory(true)
                      : setNewSnippet(current => ({ ...current, category }))}
                    options={createCategoryOptions}
                  />
                </View>
                <View style={styles.formField}>
                  <Text style={[styles.formLabel, muted]}>Description (optional)</Text>
                  <TextInput
                    accessibilityLabel="Snippet description, optional"
                    placeholder="Add a short description"
                    placeholderTextColor={secondaryTextColor}
                    value={newSnippet.description}
                    onChangeText={description => setNewSnippet(current => ({ ...current, description }))}
                    editable={!savingSnippet}
                    style={[styles.formInput, surface, text]}
                  />
                </View>
                <View style={styles.formField}>
                  <Text style={[styles.formLabel, muted]}>Text / Content <Text style={{ color: errorColor }}>*</Text></Text>
                  <TextInput
                    accessibilityLabel="Snippet content"
                    placeholder="Enter snippet content"
                    placeholderTextColor={secondaryTextColor}
                    value={newSnippet.content}
                    onChangeText={content => setNewSnippet(current => ({ ...current, content }))}
                    editable={!savingSnippet}
                    multiline
                    textAlignVertical="top"
                    style={[styles.formInput, styles.formContentInput, surface, text]}
                  />
                </View>
                {!!createError && (
                  <Text selectable accessibilityRole="alert" accessibilityLiveRegion="polite"
                    style={[typography.subtitle, { color: errorColor }]}>{createError}</Text>
                )}
                <View style={styles.formActions}>
                  <FormFooterAction label="Cancel" colors={colors} onPress={closeCreate} disabled={savingSnippet} />
                  <FormFooterAction label={savingSnippet ? 'Saving…' : editingSnippet ? 'Update Snippet' : 'Save Snippet'} colors={colors}
                    onPress={() => void saveSnippet()} disabled={savingSnippet} />
                </View>
              </View>
            </ScrollView>
          </KeyboardAvoidingView>
        </AuthBackground>
      </Modal>
      <Modal visible={newCategoryOpen} onRequestClose={closeNewCategory} animationType="none">
        <AuthBackground>
          <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
            <ScrollView
              accessibilityViewIsModal
              onAccessibilityEscape={closeNewCategory}
              contentInsetAdjustmentBehavior="automatic"
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={[styles.content, bodyInsets]}
            >
              <InnerBackButton label="Cancel new category" appearance={appearance} onPress={closeNewCategory} />
              <Text accessibilityRole="header" style={[typography.projects, { color: colors.heading }]}>New Category</Text>
              <View style={[styles.form, surface]}>
                <View style={styles.formField}>
                  <Text style={[styles.formLabel, muted]}>Category name <Text style={{ color: errorColor }}>*</Text></Text>
                  <TextInput
                    accessibilityLabel="Category name"
                    placeholder="Category name"
                    placeholderTextColor={secondaryTextColor}
                    value={newCategoryName}
                    onChangeText={setNewCategoryName}
                    editable={!savingCategory}
                    autoCapitalize="words"
                    returnKeyType="done"
                    onSubmitEditing={() => void saveNewCategory()}
                    style={[styles.formInput, surface, text]}
                  />
                </View>
                <View style={styles.formField}>
                  <Text style={[styles.formLabel, muted]}>Pick an Icon</Text>
                  <View style={styles.categoryIconGrid}>
                    {categoryIcons.map(icon => {
                      const selectedIcon = newCategoryIcon === icon;
                      return (
                        <Pressable
                          key={icon}
                          accessibilityRole="button"
                          accessibilityLabel={`Select ${icon} icon`}
                          accessibilityState={{ selected: selectedIcon, disabled: savingCategory }}
                          disabled={savingCategory}
                          onPress={() => setNewCategoryIcon(icon)}
                          style={({ pressed }) => [
                            styles.categoryIconChoice,
                            {
                              borderColor: selectedIcon ? colors.accent : colors.border,
                              backgroundColor: pressed ? colors.menu : selectedIcon ? colors.actionSurface : colors.surface,
                            },
                            savingCategory && styles.actionDisabled,
                          ]}
                        >
                          <Text style={styles.categoryIconText}>{icon}</Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
                {!!newCategoryError && (
                  <Text selectable accessibilityRole="alert" accessibilityLiveRegion="polite"
                    style={[typography.subtitle, { color: errorColor }]}>{newCategoryError}</Text>
                )}
                <View style={styles.formActions}>
                  <FormFooterAction label="Cancel" colors={colors} onPress={closeNewCategory} disabled={savingCategory} />
                  <FormFooterAction label={savingCategory ? 'Saving…' : 'Save category'} colors={colors}
                    onPress={() => void saveNewCategory()} disabled={savingCategory} />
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
              <InnerBackButton label="Cancel snippet deletion" appearance={appearance} onPress={closeDelete} />
              <Text accessibilityRole="header" style={[typography.projects, { color: colors.heading }]}>Delete Snippet?</Text>
              <View style={[styles.form, surface]}>
                <Text style={[typography.subtitle, text]}>
                  Delete “{deleteTarget.title}”? This action cannot be undone.
                </Text>
                {!!deleteError && (
                  <Text selectable accessibilityRole="alert" accessibilityLiveRegion="polite"
                    style={[typography.subtitle, { color: errorColor }]}>{deleteError}</Text>
                )}
                <View style={styles.formActions}>
                  <FormFooterAction label="Cancel" colors={colors} onPress={closeDelete} disabled={deletingSnippet} />
                  <FormFooterAction label={deletingSnippet ? 'Deleting…' : 'Delete Snippet'} colors={colors}
                    onPress={() => void deleteSnippet()} disabled={deletingSnippet} labelColor={errorColor} />
                </View>
              </View>
            </ScrollView>
          </AuthBackground>
        </Modal>
      )}
      {categoryDeleteTarget && (
        <Modal visible onRequestClose={closeDeleteCategory} animationType="none">
          <AuthBackground>
            <ScrollView
              accessibilityViewIsModal
              onAccessibilityEscape={closeDeleteCategory}
              contentInsetAdjustmentBehavior="automatic"
              contentContainerStyle={[styles.content, bodyInsets]}
            >
              <InnerBackButton label="Cancel category deletion" appearance={appearance} onPress={closeDeleteCategory} />
              <Text accessibilityRole="header" style={[typography.projects, { color: colors.heading }]}>Delete Category?</Text>
              <View style={[styles.form, surface]}>
                <Text style={[typography.subtitle, text]}>
                  Delete “{categoryDeleteTarget.name}”? Its snippets will be kept and moved to Uncategorized.
                </Text>
                {!!categoryDeleteError && (
                  <Text selectable accessibilityRole="alert" accessibilityLiveRegion="polite"
                    style={[typography.subtitle, { color: errorColor }]}>{categoryDeleteError}</Text>
                )}
                <View style={styles.formActions}>
                  <FormFooterAction label="Cancel" colors={colors} onPress={closeDeleteCategory} disabled={deletingCategory} />
                  <FormFooterAction label={deletingCategory ? 'Deleting…' : 'Delete Category'} colors={colors}
                    onPress={() => void deleteCategory()} disabled={deletingCategory}
                    labelColor={appearance === 'light' ? brand.deepBurgundy : errorColor} />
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

function Action({ label, colors, onPress, disabled = false, destructiveColor, labelColor, plain = false }: {
  label: string; colors: LibraryColors; onPress: () => void; disabled?: boolean;
  destructiveColor?: string; labelColor?: string; plain?: boolean;
}) {
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ disabled }}
      disabled={disabled} onPress={onPress}
      style={({ pressed }) => [styles.action, disabled && styles.actionDisabled, {
        borderWidth: plain ? 0 : 1,
        borderColor: plain ? 'transparent' : destructiveColor ?? colors.border,
        backgroundColor: plain ? 'transparent' : pressed && !disabled ? colors.menu : colors.surface,
      }]}>
      <Text style={[styles.actionLabel, { color: labelColor ?? destructiveColor ?? colors.text }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { width: '100%', maxWidth: 720, alignSelf: 'center', gap: spacing.compact },
  group: { gap: spacing.sm },
  headingRow: { minHeight: size.target, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  searchContainer: { minHeight: size.target, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingLeft: spacing.compact, paddingRight: spacing.xs, borderWidth: 1, borderRadius: radius.badge },
  searchInput: { flex: 1, minWidth: 0, paddingVertical: spacing.sm, fontSize: 16 },
  searchClear: { width: size.target, height: size.target, alignItems: 'center', justifyContent: 'center', borderRadius: radius.badge },
  categoryBar: { gap: spacing.xs },
  categoryScroller: { width: '100%', minWidth: 0 },
  categoryActionRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  categoryActionRowEnd: { justifyContent: 'flex-end' },
  card: { padding: spacing.compact, borderRadius: radius.tile, borderWidth: StyleSheet.hairlineWidth, gap: spacing.xs },
  form: { padding: spacing.compact, borderRadius: radius.tile, borderWidth: StyleSheet.hairlineWidth, gap: spacing.md },
  formField: { gap: spacing.xs },
  formLabel: { fontSize: 12, lineHeight: 18, fontWeight: '600' },
  formInput: { minHeight: size.target, borderWidth: 1, borderRadius: radius.badge, paddingHorizontal: spacing.sm, paddingVertical: spacing.xs, fontSize: 15 },
  formContentInput: { minHeight: 150, paddingTop: spacing.sm },
  formActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: spacing.sm, flexWrap: 'wrap' },
  categoryIconGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  categoryIconChoice: { minWidth: size.target, minHeight: size.target, borderWidth: 1, borderRadius: radius.badge, alignItems: 'center', justifyContent: 'center' },
  categoryIconText: { fontSize: 18, lineHeight: 24 },
  category: { fontSize: 13, lineHeight: 18, fontWeight: '600' },
  snippetCard: { overflow: 'hidden', borderRadius: radius.tile, borderWidth: StyleSheet.hairlineWidth },
  cardBody: { padding: spacing.compact, gap: spacing.sm },
  cardHeadingPressable: { alignSelf: 'stretch', borderRadius: radius.badge },
  cardHeading: { gap: spacing.xs },
  cardTitleRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.xs },
  cardTitle: { flexShrink: 1 },
  cardDescription: { fontSize: 12, lineHeight: 21 },
  categoryBadge: { maxWidth: '100%', paddingHorizontal: spacing.sm, paddingVertical: spacing.xs, borderRadius: radius.badge, fontSize: 12, fontWeight: '600' },
  codePreview: { borderRadius: radius.badge, padding: spacing.compact },
  frostOutline: {
    ...StyleSheet.absoluteFill, borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.badge, borderColor: lightInnerCard.borderColor,
  },
  code: { fontFamily: Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' }), fontSize: 13, lineHeight: 20 },
  cardActions: { alignSelf: 'stretch', flexDirection: 'row', justifyContent: 'flex-end', gap: spacing.xs },
  cardAction: { width: size.target, height: size.target, alignItems: 'center', justifyContent: 'center', borderRadius: radius.badge },
  actionGlyph: { width: 34, height: 34, borderRadius: radius.badge, borderWidth: StyleSheet.hairlineWidth, alignItems: 'center', justifyContent: 'center' },
  action: { alignSelf: 'flex-start', minHeight: 44, minWidth: 44, paddingHorizontal: spacing.sm, paddingVertical: spacing.xs, justifyContent: 'center', alignItems: 'center', borderWidth: 1, borderRadius: radius.badge },
  actionLabel: { fontSize: 13, lineHeight: 18, fontWeight: '600' },
  actionDisabled: { opacity: 0.55 },
});
