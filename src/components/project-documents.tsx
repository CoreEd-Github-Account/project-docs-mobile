import { useCallback, useEffect, useMemo, useState } from 'react';
import * as Clipboard from 'expo-clipboard';
import * as DocumentPicker from 'expo-document-picker';
import * as Sharing from 'expo-sharing';
import { Directory, File, Paths } from 'expo-file-system';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Linking, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { GildedButton } from '@/components/gilded-button';
import type { Project } from '@/lib/projects';
import { createProjectFolder, createProjectTextDocument, deleteProjectDocument, deleteProjectDocumentFolder, loadProjectDocuments, updateProjectDocument, uploadProjectDocument, type ProjectDocument, type ProjectDocumentFolder, type ProjectDocumentType } from '@/lib/project-tools';
import { dashboard, type LibraryColors } from '@/theme/colors';

type ProjectDocumentsProps = { project: Project; token: string; userId: string; colors: LibraryColors; canEdit: boolean; canDelete: boolean };
const { spacing, radius, size, typography } = dashboard;
const maxDocumentSize = 25 * 1024 * 1024;
const documentFilters: { id: 'all' | ProjectDocumentType; label: string }[] = [
  { id: 'all', label: 'All' }, { id: 'markdown', label: 'Markdown' }, { id: 'text', label: 'Text' },
  { id: 'image', label: 'Images' }, { id: 'file', label: 'Files' },
];

export function ProjectDocuments({ project, token, userId, colors, canEdit, canDelete }: ProjectDocumentsProps) {
  const [documents, setDocuments] = useState<ProjectDocument[]>([]);
  const [folders, setFolders] = useState<ProjectDocumentFolder[]>([]);
  const [activeFolder, setActiveFolder] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | ProjectDocumentType>('all');
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const [folderName, setFolderName] = useState('');
  const [showFolderInput, setShowFolderInput] = useState(false);
  const [editing, setEditing] = useState<ProjectDocument | 'new' | null>(null);
  const [preview, setPreview] = useState<ProjectDocument | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const result = await loadProjectDocuments(token, project.id);
      setDocuments(result.documents);
      setFolders(result.folders);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not load project documents.');
    } finally { setLoading(false); }
  }, [project.id, token]);
  useEffect(() => {
    const timer = setTimeout(() => { void refresh(); }, 0);
    return () => clearTimeout(timer);
  }, [refresh]);

  const folderDocuments = useMemo(() => activeFolder
    ? documents.filter(document => document.folderId === activeFolder)
    : documents.filter(document => !document.folderId), [activeFolder, documents]);
  const visibleDocuments = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return folderDocuments.filter(document => {
      const matchesType = typeFilter === 'all' || document.fileType === typeFilter;
      const matchesSearch = !query || [document.name, document.content, document.description, document.fileExtension]
        .some(value => value?.toLowerCase().includes(query));
      return matchesType && matchesSearch;
    });
  }, [folderDocuments, searchQuery, typeFilter]);
  const activeFolderName = folders.find(folder => folder.id === activeFolder)?.name;
  const cardStyle = { backgroundColor: `${colors.surface}CC`, borderColor: `${colors.border}80` };

  const addFolder = async () => {
    if (!folderName.trim() || !canEdit) return;
    try {
      const folder = await createProjectFolder(token, project.id, folderName.trim());
      setFolders(previous => [...previous, folder]);
      setActiveFolder(folder.id);
      setFolderName('');
      setShowFolderInput(false);
      setFeedback('Folder created.');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not create folder.'); }
  };

  const deleteFolder = (folder: ProjectDocumentFolder) => {
    if (!canDelete) return;
    Alert.alert('Delete folder?', `Documents in “${folder.name}” will move to the project root.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => {
        void deleteProjectDocumentFolder(token, project.id, folder.id).then(() => {
          setFolders(previous => previous.filter(item => item.id !== folder.id));
          setDocuments(previous => previous.map(item => item.folderId === folder.id ? { ...item, folderId: null } : item));
          if (activeFolder === folder.id) setActiveFolder(null);
        }).catch(cause => setError(cause instanceof Error ? cause.message : 'Could not delete folder.'));
      } },
    ]);
  };

  const upload = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({ type: '*/*', multiple: true, copyToCacheDirectory: true });
      if (result.canceled) return;
      setUploading(true);
      setError('');
      for (const asset of result.assets) {
        if (asset.size !== undefined && asset.size > maxDocumentSize) throw new Error(`${asset.name} is larger than the 25 MB upload limit.`);
        const document = await uploadProjectDocument(token, project.id, {
          uri: asset.uri, name: asset.name, mimeType: asset.mimeType, size: asset.size,
        }, activeFolder);
        setDocuments(previous => [document, ...previous]);
      }
      setFeedback('Upload complete.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not upload document.');
    } finally { setUploading(false); }
  };

  const saveTextDocument = async (data: { id?: string; name: string; content: string; description: string }) => {
    if (!data.name.trim()) throw new Error('File name is required.');
    if (data.id) {
      const updated = await updateProjectDocument(token, { id: data.id, projectId: project.id, name: data.name.trim(), content: data.content, description: data.description, folderId: activeFolder });
      setDocuments(previous => previous.map(document => document.id === updated.id ? updated : document));
    } else {
      const created = await createProjectTextDocument(token, { projectId: project.id, name: data.name.trim(), content: data.content, description: data.description, folderId: activeFolder });
      setDocuments(previous => [created, ...previous]);
    }
    setEditing(null);
  };

  const moveDocument = async (document: ProjectDocument, targetFolderId: string | null) => {
    if (!canEdit) return;
    try {
      const updated = await updateProjectDocument(token, { id: document.id, projectId: project.id, folderId: targetFolderId });
      setDocuments(previous => previous.map(item => item.id === updated.id ? updated : item));
      setFeedback('Document moved.');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not move document.'); }
  };

  const chooseMoveFolder = (document: ProjectDocument) => {
    if (activeFolder) {
      void moveDocument(document, null);
      return;
    }
    const destinations = folders.filter(folder => folder.id !== document.folderId);
    if (destinations.length === 1) {
      void moveDocument(document, destinations[0].id);
      return;
    }
    if (destinations.length > 1) {
      Alert.alert('Move document to folder', document.name, [
        ...destinations.map(folder => ({ text: folder.name, onPress: () => void moveDocument(document, folder.id) })),
        { text: 'Cancel', style: 'cancel' },
      ]);
    }
  };

  const removeDocument = (document: ProjectDocument) => {
    const allowed = canDelete || (project.currentUserPermission === 'edit_no_delete' && document.userId === userId);
    if (!allowed) return;
    Alert.alert('Delete document?', `Delete “${document.name}”?`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => {
        void deleteProjectDocument(token, project.id, document.id).then(() => setDocuments(previous => previous.filter(item => item.id !== document.id)))
          .catch(cause => setError(cause instanceof Error ? cause.message : 'Could not delete document.'));
      } },
    ]);
  };

  const openDocument = async (document: ProjectDocument) => {
    if ((document.fileType === 'text' || document.fileType === 'markdown') && document.content !== undefined) {
      setPreview(document);
      return;
    }
    if (!document.fileUrl) { setError('This document does not have an available file URL.'); return; }
    try { await Linking.openURL(document.fileUrl); } catch { setError('Could not open this document.'); }
  };

  const copyDocumentContent = async (document: ProjectDocument) => {
    if (document.content === undefined) return;
    try {
      await Clipboard.setStringAsync(document.content);
      setFeedback('Content copied.');
    } catch { setError('Could not copy document content.'); }
  };

  const downloadDocument = async (document: ProjectDocument) => {
    if (Platform.OS === 'web') {
      if (document.fileUrl) { void Linking.openURL(document.fileUrl); return; }
      setError('File download is available in the mobile app.');
      return;
    }
    try {
      const safeName = document.name.replace(/[\\/:*?"<>|]/g, '_') || 'project-document';
      let file: File;
      if (document.content !== undefined && !document.fileUrl) {
        file = new File(Paths.cache, safeName);
        await file.write(document.content);
      } else if (document.fileUrl) {
        const folder = new Directory(Paths.cache, 'project-documents');
        folder.create({ idempotent: true, intermediates: true });
        file = await File.downloadFileAsync(document.fileUrl, new File(folder, safeName));
      } else {
        throw new Error('This document has no downloadable file.');
      }
      if (await File.canPreview(file)) await File.preview(file, { title: document.name, mimeType: document.mimeType || undefined });
      else if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(file.uri, { dialogTitle: document.name, mimeType: document.mimeType || undefined });
      else throw new Error('No app is available to open this file.');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not open or share this file.'); }
  };

  return (
    <View style={[styles.card, cardStyle]}>
      <View style={styles.header}>
        <View style={styles.flex}>
          <Text style={[typography.tile, { color: colors.cardText }]}>{activeFolderName || 'Documents'}</Text>
          <Text style={[typography.subtitle, { color: colors.muted }]}>{visibleDocuments.length} shown · {folderDocuments.length} in folder</Text>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel="Refresh documents" onPress={() => void refresh()} style={styles.iconButton}>
          <Text style={[styles.buttonText, { color: colors.accent }]}>↻</Text>
        </Pressable>
      </View>
      <View style={styles.actions}>
        {activeFolder && <Pressable accessibilityRole="button" onPress={() => setActiveFolder(null)} hitSlop={{ top: 3, bottom: 3 }}
          style={[styles.action, styles.compactAction, { backgroundColor: colors.inset, borderColor: colors.border }]}>
          <Text style={[styles.buttonText, { color: colors.text }]}>Project root</Text>
        </Pressable>}
        {canEdit && <Pressable accessibilityRole="button" onPress={() => setShowFolderInput(value => !value)} hitSlop={{ top: 3, bottom: 3 }}
          style={[styles.action, styles.compactAction, { backgroundColor: colors.inset, borderColor: colors.border }]}>
          <Text style={[styles.buttonText, { color: colors.text }]}>+ Folder</Text>
        </Pressable>}
        {canEdit && <GildedButton label="Upload" size="compact" loading={uploading}
          icon={{ ios: 'arrow.up', android: 'upload', web: 'upload' }} onPress={() => void upload()} />}
        {canEdit && <Pressable accessibilityRole="button" onPress={() => setEditing('new')} hitSlop={{ top: 3, bottom: 3 }}
          style={[styles.action, styles.compactAction, { backgroundColor: colors.inset, borderColor: colors.border }]}>
          <Text style={[styles.buttonText, { color: colors.text }]}>+ Text file</Text>
        </Pressable>}
      </View>
      {showFolderInput && <View style={styles.header}>
        <TextInput accessibilityLabel="New folder name" value={folderName} onChangeText={setFolderName} onSubmitEditing={() => void addFolder()}
          placeholder="Folder name" placeholderTextColor={colors.muted} style={[styles.input, styles.compactInput, styles.flex, { backgroundColor: colors.inset, borderColor: colors.border, color: colors.text }]} />
        <GildedButton label="Create" size="compact" icon={{ ios: 'plus', android: 'add', web: 'add' }}
          onPress={() => void addFolder()} />
      </View>}
      <TextInput accessibilityLabel="Search project documents" value={searchQuery} onChangeText={setSearchQuery}
        placeholder="Search names and contents" placeholderTextColor={colors.muted}
        style={[styles.input, { backgroundColor: colors.inset, borderColor: colors.border, color: colors.text }]} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.folderList}>
        {documentFilters.map(filter => <Pressable key={filter.id} accessibilityRole="button"
          accessibilityState={{ selected: typeFilter === filter.id }} onPress={() => setTypeFilter(filter.id)}
          style={[styles.folderChip, { backgroundColor: typeFilter === filter.id ? `${colors.accent}18` : colors.inset,
            borderColor: typeFilter === filter.id ? colors.accent : colors.border }]}>
          <Text style={[styles.buttonText, { color: typeFilter === filter.id ? colors.accent : colors.muted }]}>{filter.label}</Text>
        </Pressable>)}
      </ScrollView>
      {!!folders.length && <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.folderList}>
        <Pressable accessibilityRole="button" accessibilityState={{ selected: !activeFolder }} onPress={() => setActiveFolder(null)}
          style={[styles.folderChip, { backgroundColor: !activeFolder ? `${colors.accent}18` : colors.inset, borderColor: !activeFolder ? colors.accent : colors.border }]}>
          <Text style={[styles.buttonText, { color: !activeFolder ? colors.accent : colors.muted }]}>Root</Text>
        </Pressable>
        {folders.map(folder => <View key={folder.id} style={styles.folderAction}>
          <Pressable accessibilityRole="button" accessibilityState={{ selected: activeFolder === folder.id }} onPress={() => setActiveFolder(folder.id)}
            style={[styles.folderChip, { backgroundColor: activeFolder === folder.id ? `${colors.accent}18` : colors.inset, borderColor: activeFolder === folder.id ? colors.accent : colors.border }]}>
            <Text numberOfLines={1} style={[styles.buttonText, { color: activeFolder === folder.id ? colors.accent : colors.text }]}>{folder.name}</Text>
          </Pressable>
          {canDelete && <Pressable accessibilityRole="button" accessibilityLabel={`Delete ${folder.name}`} onPress={() => deleteFolder(folder)} style={styles.folderDelete}>
            <Text style={[styles.buttonText, { color: colors.accent }]}>×</Text>
          </Pressable>}
        </View>)}
      </ScrollView>}
      {!!error && <Text accessibilityRole="alert" style={[typography.subtitle, { color: colors.accent }]}>{error}</Text>}
      {!!feedback && <Text accessibilityLiveRegion="polite" style={[typography.subtitle, { color: colors.accent }]}>{feedback}</Text>}
      {loading ? <ActivityIndicator accessibilityLabel="Loading documents" color={colors.accent} /> : visibleDocuments.length === 0
        ? <View style={[styles.empty, { backgroundColor: colors.inset, borderColor: colors.border }]}><Text style={[typography.subtitle, { color: colors.muted }]}>No documents in this folder.</Text></View>
        : visibleDocuments.map(document => <View key={document.id} style={[styles.document, { backgroundColor: colors.inset, borderColor: colors.border }]}>
          <View style={styles.header}>
            <Pressable accessibilityRole="button" onPress={() => void openDocument(document)} style={styles.flex}>
              <Text numberOfLines={1} style={[typography.tile, { color: colors.cardText }]}>{document.name}</Text>
              <Text style={[styles.meta, { color: colors.muted }]}>{document.fileType.toUpperCase()} · {Math.max(1, Math.round(document.fileSize / 1024))} KB</Text>
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel={`Open ${document.name}`} onPress={() => void openDocument(document)} style={styles.iconButton}>
              <Text style={[styles.buttonText, { color: colors.accent }]}>↗</Text>
            </Pressable>
          </View>
          <View style={styles.actions}>
            <Pressable accessibilityRole="button" onPress={() => void downloadDocument(document)} style={[styles.action, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <Text style={[styles.buttonText, { color: colors.text }]}>Open / Download</Text>
            </Pressable>
            {canEdit && document.fileType === 'text' && <Pressable accessibilityRole="button" onPress={() => setEditing(document)} style={[styles.action, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <Text style={[styles.buttonText, { color: colors.text }]}>Edit</Text>
            </Pressable>}
            {document.content !== undefined && <Pressable accessibilityRole="button" onPress={() => void copyDocumentContent(document)} style={[styles.action, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <Text style={[styles.buttonText, { color: colors.text }]}>Copy content</Text>
            </Pressable>}
            {canEdit && (!!activeFolder || folders.some(folder => folder.id !== document.folderId)) && <Pressable accessibilityRole="button" onPress={() => chooseMoveFolder(document)} style={[styles.action, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <Text style={[styles.buttonText, { color: colors.text }]}>{activeFolder ? 'Move to root' : 'Move to folder'}</Text>
            </Pressable>}
            {(canDelete || (project.currentUserPermission === 'edit_no_delete' && document.userId === userId)) && <Pressable accessibilityRole="button" onPress={() => removeDocument(document)} style={[styles.action, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <Text style={[styles.buttonText, { color: colors.accent }]}>Delete</Text>
            </Pressable>}
          </View>
        </View>)}
      {editing && <DocumentForm key={editing === 'new' ? 'new' : editing.id} visible={true}
        document={editing === 'new' ? undefined : editing} colors={colors} onCancel={() => setEditing(null)} onSave={saveTextDocument} />}
      {preview && <TextPreview document={preview} colors={colors} onClose={() => setPreview(null)} />}
    </View>
  );
}

function DocumentForm({ visible, document, colors, onCancel, onSave }: {
  visible: boolean; document?: ProjectDocument; colors: LibraryColors; onCancel: () => void;
  onSave: (value: { id?: string; name: string; content: string; description: string }) => Promise<void>;
}) {
  const [name, setName] = useState(document?.name || '');
  const [content, setContent] = useState(document?.content || '');
  const [description, setDescription] = useState(document?.description || '');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const save = async () => {
    setSaving(true); setError('');
    try { await onSave({ id: document?.id, name, content, description }); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not save text file.'); }
    finally { setSaving(false); }
  };
  return <Modal visible={visible} transparent animationType="slide" onRequestClose={onCancel} statusBarTranslucent>
    <View style={styles.modalBackdrop}><KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.modalKeyboard}>
      <View style={[styles.modalSheet, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <View style={[styles.header, styles.modalHeader, { borderBottomColor: colors.border }]}>
          <Text accessibilityRole="header" style={[typography.tile, { color: colors.cardText }]}>{document ? 'Edit Text File' : 'New Text File'}</Text>
          <Pressable accessibilityRole="button" onPress={onCancel} style={styles.iconButton}><Text style={[styles.buttonText, { color: colors.muted }]}>×</Text></Pressable>
        </View>
        <ScrollView contentContainerStyle={styles.form} keyboardShouldPersistTaps="handled">
          <TextInput accessibilityLabel="File name" value={name} onChangeText={setName} placeholder="File name" placeholderTextColor={colors.muted}
            style={[styles.input, { backgroundColor: colors.inset, borderColor: colors.border, color: colors.text }]} />
          <TextInput accessibilityLabel="Description" value={description} onChangeText={setDescription} placeholder="Optional description" placeholderTextColor={colors.muted}
            style={[styles.input, { backgroundColor: colors.inset, borderColor: colors.border, color: colors.text }]} />
          <TextInput accessibilityLabel="Text file content" value={content} onChangeText={setContent} multiline textAlignVertical="top" placeholder="Write file content…" placeholderTextColor={colors.muted}
            style={[styles.input, styles.textContent, { backgroundColor: colors.inset, borderColor: colors.border, color: colors.text }]} />
          {!!error && <Text accessibilityRole="alert" style={[typography.subtitle, { color: colors.accent }]}>{error}</Text>}
        </ScrollView>
        <View style={[styles.header, styles.footer, { borderTopColor: colors.border }]}>
          <Pressable accessibilityRole="button" disabled={saving} onPress={onCancel} hitSlop={{ top: 3, bottom: 3 }}
            style={[styles.action, styles.compactAction, { backgroundColor: colors.inset, borderColor: colors.border }]}>
            <Text style={[styles.buttonText, { color: colors.text }]}>Cancel</Text>
          </Pressable>
          <GildedButton label="Save file" size="compact" loading={saving} disabled={!name.trim()}
            onPress={() => void save()} icon={{ ios: 'checkmark', android: 'check', web: 'check' }} />
        </View>
      </View>
    </KeyboardAvoidingView></View>
  </Modal>;
}

function TextPreview({ document, colors, onClose }: { document: ProjectDocument; colors: LibraryColors; onClose: () => void }) {
  return <Modal visible transparent animationType="fade" onRequestClose={onClose}>
    <View style={[styles.modalBackdrop, { justifyContent: 'center', padding: spacing.md }]}>
      <View style={[styles.previewSheet, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <View style={styles.header}><Text accessibilityRole="header" numberOfLines={1} style={[typography.tile, styles.flex, { color: colors.cardText }]}>{document.name}</Text>
          <Pressable accessibilityRole="button" onPress={onClose} style={styles.iconButton}><Text style={[styles.buttonText, { color: colors.muted }]}>×</Text></Pressable></View>
        <ScrollView><Text selectable style={[typography.subtitle, { color: colors.text }]}>{document.content || 'This file is empty.'}</Text></ScrollView>
      </View>
    </View>
  </Modal>;
}

const styles = StyleSheet.create({
  card: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.tile, padding: spacing.compact, gap: spacing.sm },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  flex: { flex: 1, minWidth: 0 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.xs },
  action: { minHeight: size.target, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.sm, borderWidth: 1, borderRadius: radius.badge },
  compactAction: { minHeight: 38, paddingHorizontal: 10, borderCurve: 'continuous' },
  buttonText: { fontSize: 12, fontWeight: '600' },
  iconButton: { width: size.target, height: size.target, alignItems: 'center', justifyContent: 'center' },
  folderList: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  folderAction: { flexDirection: 'row', alignItems: 'center' },
  folderChip: { minHeight: 36, maxWidth: 160, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.sm, borderWidth: 1, borderRadius: radius.badge },
  folderDelete: { width: 30, height: size.target, alignItems: 'center', justifyContent: 'center' },
  input: { minHeight: size.target, paddingHorizontal: spacing.sm, paddingVertical: spacing.xs, borderWidth: 1, borderRadius: radius.badge, fontSize: 14 },
  compactInput: { minHeight: 38, borderCurve: 'continuous' },
  document: { padding: spacing.sm, borderWidth: 1, borderRadius: radius.badge, gap: spacing.sm },
  meta: { fontSize: 11, lineHeight: 16 },
  empty: { minHeight: 80, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderRadius: radius.badge },
  modalBackdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: '#0000008C' },
  modalKeyboard: { width: '100%', maxHeight: '96%' },
  modalSheet: { width: '100%', maxWidth: 720, alignSelf: 'center', maxHeight: '100%', borderTopLeftRadius: 24, borderTopRightRadius: 24, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  modalHeader: { paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderBottomWidth: StyleSheet.hairlineWidth },
  form: { padding: spacing.md, gap: spacing.sm },
  textContent: { minHeight: 200, textAlignVertical: 'top' },
  footer: { justifyContent: 'flex-end', padding: spacing.sm, borderTopWidth: StyleSheet.hairlineWidth },
  previewSheet: { maxHeight: '80%', minHeight: 220, width: '100%', alignSelf: 'center', padding: spacing.md, gap: spacing.sm, borderWidth: 1, borderRadius: radius.tile },
});
