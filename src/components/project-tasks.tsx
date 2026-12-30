import { useCallback, useEffect, useMemo, useState } from 'react';
import * as Clipboard from 'expo-clipboard';
import { SymbolView } from 'expo-symbols';
import * as DocumentPicker from 'expo-document-picker';
import { AudioModule, RecordingPresets, setAudioModeAsync, useAudioPlayer, useAudioRecorder, useAudioRecorderState } from 'expo-audio';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Linking, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import type { Project, ProjectStatusStage, ProjectTask, TaskAttachment, TaskChatMessage, TaskVoiceNote } from '@/lib/projects';
import { loadProjectTasks, removeProjectTask, saveProjectTask } from '@/lib/projects';
import { createTaskAttachmentFromUri, deleteTaskAttachment, loadTaskChat, sendTaskChatMessage, type PickedFile } from '@/lib/project-tools';
import { dashboard, type LibraryColors } from '@/theme/colors';
import { getProjectPreviewCardSurfaces } from '@/theme/project-preview-card';

type CommentReply = { id: string; text: string; createdAt: number; completed?: boolean };
type TaskComment = { id: string; text: string; createdAt: number; completed?: boolean; subComments: CommentReply[] };
type ProjectTasksProps = {
  project: Project;
  token: string;
  colors: LibraryColors;
  appearance: 'light' | 'dark';
  canEdit: boolean;
  canDelete: boolean;
  onProjectSaved: (project: Project) => Promise<Project>;
};

const { spacing, radius, size, typography } = dashboard;
const maxTaskAttachmentSize = 15 * 1024 * 1024;
const emptyStages: ProjectStatusStage[] = [
  { id: 'inprogress', slug: 'inprogress', name: 'In Progress', color: 'amber' },
  { id: 'completed', slug: 'completed', name: 'Completed', color: 'emerald' },
  { id: 'stopped', slug: 'stopped', name: 'Stopped', color: 'rose' },
];

function commentTimestamp() {
  return Date.now();
}

function makeCommentId(prefix: string) {
  return prefix + '-' + commentTimestamp() + '-' + Math.random().toString(36).slice(2, 6);
}

function makeTask(project: Project, task?: ProjectTask, stageOverride?: string): ProjectTask {
  const stage = project.statusStages?.[0];
  const id = task?.id || `task-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  return {
    id,
    projectId: project.id,
    title: task?.heading || task?.title || '',
    heading: task?.heading || task?.title || '',
    description: task?.description || '',
    stage: task?.stage || stageOverride || stage?.slug || stage?.id || 'inprogress',
    folder: task?.folder || '',
    comments: task?.comments || '',
    startDate: task?.startDate || '',
    endDate: task?.endDate || '',
    createdAt: task?.createdAt || Date.now(),
    attachments: task?.attachments || [],
    voiceNote: task?.voiceNote || null,
  };
}

function parseComments(raw: string): TaskComment[] {
  const text = raw.trim();
  if (!text) return [];
  try {
    const value: unknown = JSON.parse(text);
    if (Array.isArray(value)) {
      return value.flatMap((entry, index) => {
        if (!entry || typeof entry !== 'object') return [];
        const item = entry as Record<string, unknown>;
        const commentText = typeof item.text === 'string' ? item.text : typeof item.content === 'string' ? item.content : '';
        if (!commentText) return [];
        const replies = Array.isArray(item.subComments) ? item.subComments : Array.isArray(item.sub_comments) ? item.sub_comments : [];
        return [{
          id: typeof item.id === 'string' ? item.id : `comment-${index}`,
          text: commentText,
          createdAt: typeof item.createdAt === 'number' ? item.createdAt : 0,
          completed: item.completed === true,
          subComments: replies.flatMap((reply, replyIndex) => {
            if (!reply || typeof reply !== 'object') return [];
            const value = reply as Record<string, unknown>;
            return typeof value.text === 'string' ? [{
              id: typeof value.id === 'string' ? value.id : `reply-${index}-${replyIndex}`,
              text: value.text,
              createdAt: typeof value.createdAt === 'number' ? value.createdAt : 0,
              completed: value.completed === true,
            }] : [];
          }),
        }];
      });
    }
  } catch {
    // Older tasks can store a single plain-text note.
  }
  return [{ id: 'legacy-comment', text, createdAt: 0, subComments: [] }];
}

function stageLabel(stages: ProjectStatusStage[], value: string) {
  const normalized = value.trim().toLowerCase();
  const stage = stages.find(item => [item.slug, item.id, item.name, item.label].some(part => part?.toLowerCase() === normalized));
  return stage?.name || stage?.label || value || 'In Progress';
}

export function ProjectTasks({ project, token, colors, appearance, canEdit, canDelete, onProjectSaved }: ProjectTasksProps) {
  const [tasks, setTasks] = useState<ProjectTask[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const [query, setQuery] = useState('');
  const [folder, setFolder] = useState('');
  const [stageFilter, setStageFilter] = useState('all');
  const [manageFolders, setManageFolders] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [renamingFolder, setRenamingFolder] = useState('');
  const [renameFolderValue, setRenameFolderValue] = useState('');
  const [savingFolders, setSavingFolders] = useState(false);
  const [editing, setEditing] = useState<ProjectTask | null>(null);
  const [chatTask, setChatTask] = useState<ProjectTask | null>(null);
  const stages = project.statusStages?.length ? project.statusStages : emptyStages;

  const refresh = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const result = await loadProjectTasks(token, project);
      setTasks(result);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not load tasks. Please try again.');
    } finally {
      setLoading(false);
    }
  }, [project, token]);

  useEffect(() => {
    const timer = setTimeout(() => { void refresh(); }, 0);
    return () => clearTimeout(timer);
  }, [refresh]);

  const folders = useMemo(() => Array.from(new Set([...(project.taskFolders || []), ...(tasks || []).map(task => task.folder).filter(Boolean)])), [project.taskFolders, tasks]);
  const visibleTasks = useMemo(() => (tasks || []).filter(task => {
    const matchesFolder = !folder || task.folder === folder;
    const selectedStage = stages.find(stage => (stage.slug || stage.id) === stageFilter);
    const matchesStage = stageFilter === 'all' || Boolean(selectedStage &&
      [selectedStage.slug, selectedStage.id, selectedStage.name, selectedStage.label]
        .some(value => value?.toLowerCase() === task.stage.toLowerCase()));
    const needle = query.trim().toLowerCase();
    const matchesSearch = !needle || [task.heading, task.title, task.description, task.folder, task.comments]
      .some(value => value?.toLowerCase().includes(needle));
    return matchesFolder && matchesStage && matchesSearch;
  }), [folder, query, stageFilter, stages, tasks]);

  const saveTask = async (draft: ProjectTask) => {
    const saved = await saveProjectTask(token, draft, draft.id.startsWith('task-') && !tasks?.some(item => item.id === draft.id) ? 'create' : 'edit');
    setTasks(previous => previous?.some(item => item.id === saved.id)
      ? previous.map(item => item.id === saved.id ? saved : item)
      : [saved, ...(previous || [])]);
    setEditing(null);
    void refresh();
  };

  const deleteTask = (task: ProjectTask) => {
    if (!canDelete) return;
    Alert.alert('Delete task?', `Delete “${task.heading || task.title}”?`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => {
        void removeProjectTask(token, task.id).then(() => setTasks(previous => (previous || []).filter(item => item.id !== task.id)))
          .catch(cause => setError(cause instanceof Error ? cause.message : 'Could not delete task.'));
      } },
    ]);
  };

  const clearAll = () => {
    if (!canDelete || !tasks?.length) return;
    Alert.alert('Clear all tasks?', 'This will delete every task in this project.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Clear all', style: 'destructive', onPress: () => {
        void Promise.all(tasks.map(task => removeProjectTask(token, task.id)))
          .then(() => setTasks([]))
          .catch(cause => { setError(cause instanceof Error ? cause.message : 'Could not clear all tasks.'); void refresh(); });
      } },
    ]);
  };

  const addTask = (stage?: string) => setEditing(makeTask(project, undefined, stage));

  const formatTask = (task: ProjectTask) => {
    const lines = [task.heading || task.title, 'Status: ' + stageLabel(stages, task.stage)];
    if (task.folder) lines.push('Folder: ' + task.folder);
    if (task.description) lines.push(task.description);
    const comments = parseComments(task.comments);
    if (comments.length) lines.push('Comments & Notes:\n' + comments.map(comment => comment.text).join('\n'));
    return lines.join('\n');
  };

  const copyTasks = async () => {
    if (!tasks?.length) return;
    const formatted = tasks.map(formatTask).join('\n\n');
    try {
      await Clipboard.setStringAsync(formatted);
      setFeedback('Tasks copied.');
      setTimeout(() => setFeedback(''), 1800);
    } catch { setError('Could not copy tasks.'); }
  };

  const copyTask = async (task: ProjectTask) => {
    try {
      await Clipboard.setStringAsync(formatTask(task));
      setFeedback('Task copied.');
      setTimeout(() => setFeedback(''), 1800);
    } catch { setError('Could not copy task.'); }
  };

  const saveFolderList = async (nextFolders: string[]) => {
    if (!canEdit || savingFolders) return false;
    setSavingFolders(true);
    setError('');
    try {
      await onProjectSaved({ ...project, taskFolders: nextFolders });
      return true;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save project folders.');
      return false;
    } finally { setSavingFolders(false); }
  };

  const createFolder = async () => {
    const clean = newFolderName.trim();
    if (!clean || folders.some(item => item.toLowerCase() === clean.toLowerCase())) return;
    if (await saveFolderList([...(project.taskFolders || []), clean])) {
      setNewFolderName('');
      setFolder(clean);
    }
  };

  const changeTasksFolder = async (folderName: string, nextFolder: string) => {
    const affected = (tasks || []).filter(task => task.folder.toLowerCase() === folderName.toLowerCase());
    const results = await Promise.allSettled(affected.map(task => saveProjectTask(token, { ...task, folder: nextFolder }, 'edit')));
    const savedById = new Map(results.flatMap(result => result.status === 'fulfilled' ? [[result.value.id, result.value] as const] : []));
    setTasks(previous => (previous || []).map(task => savedById.get(task.id) || task));
    if (results.some(result => result.status === 'rejected')) {
      setError('Folder saved, but some tasks could not be moved. Refresh and try again.');
    }
  };

  const renameProjectFolder = async (oldName: string) => {
    const clean = renameFolderValue.trim();
    if (!clean || clean.toLowerCase() === oldName.toLowerCase() ||
        (project.taskFolders || []).some(item => item.toLowerCase() === clean.toLowerCase())) return;
    const nextFolders = (project.taskFolders || []).map(item => item === oldName ? clean : item);
    if (!await saveFolderList(nextFolders)) return;
    await changeTasksFolder(oldName, clean);
    if (folder === oldName) setFolder(clean);
    setRenamingFolder('');
  };

  const deleteProjectFolder = (folderName: string) => {
    Alert.alert('Delete task folder?', 'Tasks in this folder will move to General (unassigned).', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => {
        void (async () => {
          const nextFolders = (project.taskFolders || []).filter(item => item !== folderName);
          if (!await saveFolderList(nextFolders)) return;
          await changeTasksFolder(folderName, '');
          if (folder === folderName) setFolder('');
        })();
      } },
    ]);
  };

  const cardSurfaces = getProjectPreviewCardSurfaces(colors, appearance);
  const cardStyle = cardSurfaces.outer;
  const insetStyle = { backgroundColor: colors.inset, borderColor: `${colors.border}80` };
  const taskActionInsetStyle = { backgroundColor: colors.inset, borderColor: cardSurfaces.inner.borderColor };
  const innerBorderOpacity = appearance === 'dark' ? '59' : '';

  return (
    <View style={styles.container}>
      <View style={[styles.panel, cardStyle]}>
        <View style={styles.header}>
          <View style={[styles.flex, styles.taskHeading]}>
            <Text style={[typography.tile, { color: colors.cardText }]}>Tasks</Text>
            <Text style={[typography.subtitle, { color: colors.muted }]}>{tasks?.length ?? '—'} saved</Text>
          </View>
          {(!!tasks?.length || canEdit) && <View style={styles.taskHeaderActions}>
            {!!tasks?.length && <View style={styles.taskActionsGroup}>
              <Pressable accessibilityRole="button" accessibilityLabel="Copy tasks" onPress={() => void copyTasks()}
                style={[styles.smallButton, styles.smallButtonInline]}>
                <SymbolView name={{ ios: 'doc.on.doc', android: 'content_copy', web: 'content_copy' }} size={16} tintColor={colors.accent} />
                <Text style={[styles.buttonText, { color: colors.accent }]}>Copy tasks</Text>
              </Pressable>
              {canDelete && <>
                <View style={[styles.taskActionDivider, { backgroundColor: colors.border }]} />
                <Pressable accessibilityRole="button" accessibilityLabel="Clear all tasks" onPress={clearAll}
                  style={[styles.smallButton, styles.smallButtonInline]}>
                  <SymbolView name={{ ios: 'trash', android: 'delete', web: 'delete' }} size={16} tintColor={colors.accent} />
                  <Text style={[styles.buttonText, { color: colors.accent }]}>Clear all</Text>
                </Pressable>
              </>}
            </View>}
            {canEdit && <Pressable accessibilityRole="button" onPress={() => addTask()} style={[styles.primaryButton, { backgroundColor: colors.accent }]}>
              <Text style={styles.primaryText}>+ Add Task</Text>
            </Pressable>}
          </View>}
        </View>
        <TextInput accessibilityLabel="Search tasks" value={query} onChangeText={setQuery} placeholder="Search tasks"
          placeholderTextColor={colors.muted} style={[styles.search, insetStyle, { color: colors.text }]} />
        {!!folders.length && <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterList}>
          <Pressable accessibilityRole="button" accessibilityState={{ selected: !folder }} onPress={() => setFolder('')}
            style={[styles.filter, { backgroundColor: !folder ? `${colors.accent}18` : colors.inset, borderColor: !folder ? colors.accent : colors.border }]}>
            <Text style={[styles.buttonText, { color: !folder ? colors.accent : colors.muted }]}>All folders</Text>
          </Pressable>
          {folders.map(item => <Pressable key={item} accessibilityRole="button" accessibilityState={{ selected: folder === item }} onPress={() => setFolder(item)}
            style={[styles.filter, { backgroundColor: folder === item ? `${colors.accent}18` : colors.inset, borderColor: folder === item ? colors.accent : colors.border }]}>
            <Text style={[styles.buttonText, { color: folder === item ? colors.accent : colors.muted }]}>{item}</Text>
          </Pressable>)}
        </ScrollView>}
        {canEdit && <Pressable accessibilityRole="button" onPress={() => setManageFolders(value => !value)} style={styles.smallButton}>
          <Text style={[styles.buttonText, { color: colors.accent }]}>{manageFolders ? 'Done with folders' : '+ Manage folders'}</Text>
        </Pressable>}
        {manageFolders && canEdit && <View style={[styles.subsection, { backgroundColor: colors.inset, borderColor: colors.border }]}>
          <View style={styles.header}>
            <TextInput accessibilityLabel="New task folder name" value={newFolderName} onChangeText={setNewFolderName}
              onSubmitEditing={() => void createFolder()} placeholder="New folder name" placeholderTextColor={colors.muted}
              style={[styles.search, styles.flex, insetStyle, { color: colors.text }]} />
            <Pressable accessibilityRole="button" disabled={savingFolders || !newFolderName.trim()} onPress={() => void createFolder()}
              style={[styles.secondaryButton, insetStyle]}><Text style={[styles.buttonText, { color: colors.accent }]}>Add folder</Text></Pressable>
          </View>
          {(project.taskFolders || []).map(item => <View key={item} style={styles.header}>
            {renamingFolder === item ? <>
              <TextInput accessibilityLabel={'Rename ' + item} value={renameFolderValue} onChangeText={setRenameFolderValue}
                style={[styles.search, styles.flex, insetStyle, { color: colors.text }]} />
              <Pressable accessibilityRole="button" disabled={savingFolders} onPress={() => void renameProjectFolder(item)}
                style={[styles.secondaryButton, insetStyle]}><Text style={[styles.buttonText, { color: colors.accent }]}>Save</Text></Pressable>
              <Pressable accessibilityRole="button" onPress={() => setRenamingFolder('')} style={styles.smallButton}>
                <Text style={[styles.buttonText, { color: colors.muted }]}>Cancel</Text>
              </Pressable>
            </> : <>
              <Text style={[typography.subtitle, styles.flex, { color: colors.text }]}>{item}</Text>
              <Pressable accessibilityRole="button" accessibilityLabel={'Rename ' + item} onPress={() => { setRenamingFolder(item); setRenameFolderValue(item); }}
                style={styles.smallButton}><Text style={[styles.buttonText, { color: colors.accent }]}>Rename</Text></Pressable>
              {canEdit && <Pressable accessibilityRole="button" accessibilityLabel={'Delete ' + item} onPress={() => deleteProjectFolder(item)}
                style={styles.smallButton}><Text style={[styles.buttonText, { color: colors.accent }]}>Delete</Text></Pressable>}
            </>}
          </View>)}
        </View>}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterList}>
          <Pressable accessibilityRole="button" accessibilityState={{ selected: stageFilter === 'all' }} onPress={() => setStageFilter('all')}
            style={[styles.filter, { backgroundColor: stageFilter === 'all' ? `${colors.accent}18` : colors.inset, borderColor: stageFilter === 'all' ? colors.accent : colors.border }]}>
            <Text style={[styles.buttonText, { color: stageFilter === 'all' ? colors.accent : colors.muted }]}>All stages</Text>
          </Pressable>
          {stages.map(stage => {
            const value = stage.slug || stage.id;
            const selected = stageFilter === value;
            return <Pressable key={stage.id} accessibilityRole="button" accessibilityState={{ selected }} onPress={() => setStageFilter(value)}
              style={[styles.filter, { backgroundColor: selected ? `${colors.filterText}18` : colors.inset, borderColor: selected ? colors.filterText : colors.border }]}>
              <Text style={[styles.buttonText, { color: selected ? colors.filterText : colors.muted }]}>{stage.name || stage.label || value}</Text>
            </Pressable>;
          })}
          {canEdit && stageFilter !== 'all' && <Pressable accessibilityRole="button" onPress={() => addTask(stageFilter)}
            style={[styles.filter, { backgroundColor: colors.accent, borderColor: colors.accent }]}>
            <Text style={styles.primaryText}>+ Add to {stageLabel(stages, stageFilter)}</Text>
          </Pressable>}
        </ScrollView>
        {!!feedback && <Text accessibilityLiveRegion="polite" style={[styles.meta, { color: colors.accent }]}>{feedback}</Text>}
        {!!error && <View style={styles.errorBox}><Text accessibilityRole="alert" style={[typography.subtitle, { color: colors.accent }]}>{error}</Text></View>}
        {loading && !tasks ? <ActivityIndicator accessibilityLabel="Loading tasks" color={colors.accent} /> : null}
        {!loading && tasks?.length === 0 && <View style={[styles.empty, insetStyle]}>
          <Text style={[typography.subtitle, { color: colors.muted }]}>No tasks saved yet.</Text>
          {canEdit && <Pressable accessibilityRole="button" onPress={() => addTask()} style={[styles.primaryButton, { backgroundColor: colors.accent }]}>
            <Text style={styles.primaryText}>Create first task</Text>
          </Pressable>}
        </View>}
        {visibleTasks.map(task => <TaskCard key={task.id} task={task} stages={stages} colors={colors}
          innerStyle={cardSurfaces.inner} innerBorderColor={cardSurfaces.inner.borderColor}
          innerBorderOpacity={innerBorderOpacity} insetStyle={taskActionInsetStyle}
          canEdit={canEdit} canDelete={canDelete} onCopy={() => void copyTask(task)} onEdit={() => setEditing(task)}
          onDelete={() => deleteTask(task)} onChat={() => setChatTask(task)} />)}
        {!loading && tasks?.length && !visibleTasks.length ? <Text style={[typography.subtitle, { color: colors.muted }]}>No matching tasks.</Text> : null}
      </View>
      <TaskForm key={editing?.id || 'closed'} visible={!!editing} project={project} task={editing} token={token}
        colors={colors} canEdit={canEdit} canDelete={canDelete} onCancel={() => setEditing(null)} onSave={saveTask} />
      {chatTask && <TaskChat key={chatTask.id} task={chatTask} project={project} token={token} colors={colors} canSend={canEdit} onClose={() => setChatTask(null)} />}
    </View>
  );
}

function TaskCard({ task, stages, colors, innerStyle, innerBorderColor, innerBorderOpacity, insetStyle, canEdit, canDelete, onCopy, onEdit, onDelete, onChat }: {
  task: ProjectTask; stages: ProjectStatusStage[]; colors: LibraryColors; innerStyle: object; innerBorderColor: string;
  innerBorderOpacity: string; insetStyle: object; canEdit: boolean; canDelete: boolean;
  onCopy: () => void; onEdit: () => void; onDelete: () => void; onChat: () => void;
}) {
  const comments = parseComments(task.comments);
  const title = task.heading || task.title || 'Untitled task';
  return (
    <View style={[styles.taskCard, innerStyle]}>
      <View style={styles.taskHeader}>
        <View style={styles.flex}>
          <Text selectable style={[typography.tile, { color: colors.cardText }]}>{title}</Text>
          <Text style={[styles.meta, { color: colors.muted }]}>{stageLabel(stages, task.stage)}</Text>
        </View>
        <View style={styles.taskActions}>
          <Pressable accessibilityRole="button" accessibilityLabel={`Copy task ${title}`}
            accessibilityHint="Copies this task's details to the clipboard." onPress={onCopy} style={styles.taskIconButton}>
            <SymbolView name={{ ios: 'doc.on.doc', android: 'content_copy', web: 'content_copy' }}
              size={17} tintColor={colors.accent} />
          </Pressable>
          {canEdit && <Pressable accessibilityRole="button" accessibilityLabel={`Edit task ${title}`} onPress={onEdit} style={styles.taskIconButton}>
            <SymbolView name={{ ios: 'pencil', android: 'edit', web: 'edit' }} size={17} tintColor={colors.accent} />
          </Pressable>}
          {canDelete && <Pressable accessibilityRole="button" accessibilityLabel={`Delete task ${title}`} onPress={onDelete} style={styles.taskIconButton}>
            <Text style={[styles.iconText, { color: colors.accent }]}>×</Text>
          </Pressable>}
        </View>
      </View>
      {!!task.description && <Text selectable style={[typography.subtitle, { color: colors.text }]}>{task.description}</Text>}
      <View style={styles.metaRow}>
        {!!task.folder && <Text style={[styles.badge, { color: colors.accent, backgroundColor: `${colors.accent}16`, borderColor: `${colors.accent}${innerBorderOpacity}` }]}>{task.folder}</Text>}
        {!!(task.startDate || task.endDate) && <Text style={[styles.meta, { color: colors.muted }]}>{task.startDate || '—'} → {task.endDate || '—'}</Text>}
      </View>
      {!!stages.length && <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterList}>
        {stages.map((stage, index) => {
          const slug = stage.slug || stage.id;
          const selected = slug.toLowerCase() === task.stage.toLowerCase();
          return <Text key={`${stage.id}-${index}`} style={[styles.stageBadge, { color: selected ? colors.filterText : colors.muted,
            borderColor: selected ? `${colors.filterText}${innerBorderOpacity}` : innerBorderColor,
            backgroundColor: selected ? `${colors.filterText}19` : colors.surface }]}>
            {stage.name || stage.label || stage.slug || stage.id}
          </Text>;
        })}
      </ScrollView>}
      {!!task.attachments.length && <View style={styles.metaRow}>
        {task.attachments.map(attachment => <Pressable key={attachment.fileId} accessibilityRole="link" onPress={() => void Linking.openURL(attachment.url)}
                style={[styles.attachment, { backgroundColor: colors.surface, borderColor: innerBorderColor }]}>
          <Text numberOfLines={1} style={[styles.meta, { color: colors.text }]}>{attachment.name}</Text>
        </Pressable>)}
      </View>}
      {!!task.voiceNote && <AudioNote note={task.voiceNote} colors={colors} borderColor={innerBorderColor} />}
      {!!comments.length && <View style={[styles.notes, { borderTopColor: innerBorderColor }]}>
        <Text style={[styles.meta, { color: colors.muted }]}>Comments &amp; Notes · {comments.length}</Text>
        {comments.slice(0, 3).map(comment => <Text key={comment.id} numberOfLines={2} style={[typography.subtitle, { color: colors.text }]}>{comment.text}</Text>)}
      </View>}
      <View style={styles.header}>
        <Pressable accessibilityRole="button" onPress={onChat} style={[styles.secondaryButton, insetStyle]}>
          <Text style={[styles.buttonText, { color: colors.accent }]}>Discussion</Text>
        </Pressable>
        {canEdit && <Pressable accessibilityRole="button" onPress={onEdit} style={[styles.secondaryButton, insetStyle]}>
          <Text style={[styles.buttonText, { color: colors.text }]}>Edit details</Text>
        </Pressable>}
      </View>
    </View>
  );
}

function AudioNote({ note, colors, borderColor }: { note: TaskVoiceNote; colors: LibraryColors; borderColor: string }) {
  const player = useAudioPlayer(note.url);
  const [playing, setPlaying] = useState(false);
  return <Pressable accessibilityRole="button" accessibilityLabel={`${playing ? 'Pause' : 'Play'} voice note ${note.name}`}
    onPress={() => { if (playing) { player.pause(); setPlaying(false); } else { player.play(); setPlaying(true); } }}
    style={[styles.secondaryButton, { backgroundColor: colors.surface, borderColor }]}>
    <Text style={[styles.buttonText, { color: colors.accent }]}>{playing ? 'Pause voice note' : `Play voice note · ${note.name}`}</Text>
  </Pressable>;
}

function TaskForm({ visible, project, task, token, colors, canEdit, canDelete, onCancel, onSave }: {
  visible: boolean; project: Project; task: ProjectTask | null; token: string; colors: LibraryColors; canEdit: boolean; canDelete: boolean;
  onCancel: () => void; onSave: (task: ProjectTask) => Promise<void>;
}) {
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const recorderState = useAudioRecorderState(recorder);
  const [draft, setDraft] = useState(() => makeTask(project, task || undefined));
  const [comments, setComments] = useState<TaskComment[]>(() => parseComments(task?.comments || ''));
  const [commentInput, setCommentInput] = useState('');
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const [newlyUploaded, setNewlyUploaded] = useState<string[]>([]);
  const [removedIds, setRemovedIds] = useState<string[]>([]);
  const stages = project.statusStages?.length ? project.statusStages : emptyStages;
  const updateDraft = (change: Partial<ProjectTask>) => setDraft(previous => ({ ...previous, ...change }));

  const addComment = () => {
    const text = commentInput.trim();
    if (!text) return;
    setComments(previous => [...previous, { id: makeCommentId('c'), text, createdAt: commentTimestamp(), completed: false, subComments: [] }]);
    setCommentInput('');
  };

  const addReply = (commentId: string) => {
    const text = (replyDrafts[commentId] || '').trim();
    if (!text) return;
    const reply = { id: makeCommentId('sc'), text, createdAt: commentTimestamp() };
    setComments(previous => previous.map(comment => comment.id === commentId ? { ...comment, subComments: [...comment.subComments, reply] } : comment));
    setReplyDrafts(previous => ({ ...previous, [commentId]: '' }));
  };

  const pickImages = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({ type: 'image/*', multiple: true, copyToCacheDirectory: true });
      if (result.canceled) return;
      setUploading(true);
      setError('');
      const added: TaskAttachment[] = [];
      for (const asset of result.assets) {
        if (asset.size !== undefined && asset.size > maxTaskAttachmentSize) {
          throw new Error(`${asset.name} is larger than the 15 MB attachment limit.`);
        }
        const file: PickedFile = { uri: asset.uri, name: asset.name, mimeType: asset.mimeType, size: asset.size };
        const uploaded = await createTaskAttachmentFromUri(token, project.id, draft.id, file.uri, file.name, file.mimeType || 'image/jpeg', file.size || undefined);
        added.push(uploaded);
      }
      setDraft(previous => ({ ...previous, attachments: [...previous.attachments, ...added] }));
      setNewlyUploaded(previous => [...previous, ...added.map(item => item.fileId)]);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not upload the image.');
    } finally {
      setUploading(false);
    }
  };

  const toggleRecording = async () => {
    if (recorderState.isRecording) {
      try {
        await recorder.stop();
        await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
        const uri = recorder.uri;
        if (!uri) throw new Error('Recording file was not created.');
        setUploading(true);
        const attachment = await createTaskAttachmentFromUri(token, project.id, draft.id, uri, `voice-note-${Date.now()}.m4a`, 'audio/m4a');
        const note: TaskVoiceNote = { fileId: attachment.fileId, name: attachment.name, url: attachment.url, size: attachment.size, duration: recorderState.durationMillis / 1000, createdAt: Date.now() };
        if (draft.voiceNote?.fileId) setRemovedIds(previous => [...previous, draft.voiceNote!.fileId]);
        setDraft(previous => ({ ...previous, voiceNote: note }));
        setNewlyUploaded(previous => [...previous, attachment.fileId]);
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : 'Could not save the voice note.');
      } finally {
        setUploading(false);
      }
      return;
    }
    try {
      setError('');
      const permission = await AudioModule.requestRecordingPermissionsAsync();
      if (!permission.granted) throw new Error('Microphone access is required to record a voice note.');
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      recorder.record();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not start recording.');
    }
  };

  const save = async () => {
    const heading = draft.heading?.trim() || draft.title.trim();
    if (!heading) { setError('Task heading is required.'); return; }
    const finalDraft: ProjectTask = {
      ...draft,
      title: heading,
      heading,
      comments: comments.length ? JSON.stringify(comments) : '',
      attachments: draft.attachments,
    };
    setSubmitting(true);
    setError('');
    try {
      await onSave(finalDraft);
      await Promise.all(removedIds.map(fileId => deleteTaskAttachment(token, project.id, fileId).catch(() => undefined)));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save the task. Please try again.');
      setSubmitting(false);
    }
  };

  const cancel = async () => {
    if (recorderState.isRecording) {
      await recorder.stop().catch(() => undefined);
      await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => undefined);
    }
    await Promise.all(newlyUploaded.map(fileId => deleteTaskAttachment(token, project.id, fileId).catch(() => undefined)));
    onCancel();
  };

  const colorsBox = { backgroundColor: colors.inset, borderColor: colors.border };
  const fieldStyle = [styles.search, colorsBox, { color: colors.text }];
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={() => void cancel()} statusBarTranslucent>
      <View style={styles.modalBackdrop}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.modalKeyboard}>
          <View style={[styles.modalSheet, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <View style={[styles.header, styles.modalHeader, { borderBottomColor: colors.border }]}>
              <Text accessibilityRole="header" style={[typography.tile, { color: colors.cardText }]}>{task ? 'Edit Task' : 'Add Task'}</Text>
              <Pressable accessibilityRole="button" onPress={() => void cancel()} style={styles.iconButton}><Text style={[styles.iconText, { color: colors.muted }]}>×</Text></Pressable>
            </View>
            <ScrollView contentContainerStyle={styles.form} keyboardShouldPersistTaps="handled">
              <Text style={[styles.label, { color: colors.muted }]}>Task Heading *</Text>
              <TextInput accessibilityLabel="Task heading" value={draft.heading || draft.title} onChangeText={value => updateDraft({ title: value, heading: value })}
                placeholder="Enter task heading" placeholderTextColor={colors.muted} style={fieldStyle} maxLength={180} />
              <Text style={[styles.label, { color: colors.muted }]}>Description</Text>
              <TextInput accessibilityLabel="Task description" value={draft.description} onChangeText={description => updateDraft({ description })}
                placeholder="Add task details" placeholderTextColor={colors.muted} multiline textAlignVertical="top" style={[fieldStyle, styles.multiline]} />
              <Text style={[styles.label, { color: colors.muted }]}>Status</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterList}>
                {stages.map((stage, index) => {
                  const value = stage.slug || stage.id;
                  const selected = draft.stage.toLowerCase() === value.toLowerCase();
                  return <Pressable key={`${stage.id}-${index}`} accessibilityRole="button" accessibilityState={{ selected }} onPress={() => updateDraft({ stage: value })}
                    style={[styles.filter, { backgroundColor: selected ? `${colors.filterText}20` : colors.inset, borderColor: selected ? colors.filterText : colors.border }]}>
                    <Text style={[styles.buttonText, { color: selected ? colors.filterText : colors.muted }]}>{stage.name || stage.label || value}</Text>
                  </Pressable>;
                })}
              </ScrollView>
              <Text style={[styles.label, { color: colors.muted }]}>Task Folder</Text>
              <TextInput accessibilityLabel="Task folder" value={draft.folder} onChangeText={folder => updateDraft({ folder })}
                placeholder="Optional folder" placeholderTextColor={colors.muted} style={fieldStyle} />
              {!!project.taskFolders?.length && <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterList}>
                {project.taskFolders.map(item => <Pressable key={item} accessibilityRole="button" onPress={() => updateDraft({ folder: draft.folder === item ? '' : item })}
                  style={[styles.filter, { backgroundColor: draft.folder === item ? `${colors.accent}18` : colors.inset, borderColor: draft.folder === item ? colors.accent : colors.border }]}>
                  <Text style={[styles.buttonText, { color: draft.folder === item ? colors.accent : colors.muted }]}>{item}</Text>
                </Pressable>)}
              </ScrollView>}
              <View style={styles.header}>
                <View style={styles.flex}>
                  <Text style={[styles.label, { color: colors.muted }]}>Start Date · YYYY-MM-DD</Text>
                  <TextInput accessibilityLabel="Task start date" value={draft.startDate} onChangeText={startDate => updateDraft({ startDate })}
                    placeholder="YYYY-MM-DD" placeholderTextColor={colors.muted} style={fieldStyle} />
                </View>
                <View style={styles.flex}>
                  <Text style={[styles.label, { color: colors.muted }]}>End Date · YYYY-MM-DD</Text>
                  <TextInput accessibilityLabel="Task end date" value={draft.endDate} onChangeText={endDate => updateDraft({ endDate })}
                    placeholder="YYYY-MM-DD" placeholderTextColor={colors.muted} style={fieldStyle} />
                </View>
              </View>

              <View style={styles.subsection}>
                <Text style={[styles.label, { color: colors.muted }]}>Comments &amp; Notes</Text>
                {!!comments.length && comments.map(comment => <View key={comment.id} style={[styles.comment, colorsBox]}>
                  <View style={styles.header}>
                    <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: comment.completed === true }} onPress={() => setComments(previous => previous.map(item => item.id === comment.id ? { ...item, completed: !item.completed } : item))}
                      style={[styles.check, { borderColor: colors.border, backgroundColor: comment.completed ? colors.accent : 'transparent' }]}>
                      {comment.completed && <Text style={styles.checkText}>✓</Text>}
                    </Pressable>
                    <Text selectable style={[typography.subtitle, styles.flex, { color: comment.completed ? colors.muted : colors.text, textDecorationLine: comment.completed ? 'line-through' : 'none' }]}>{comment.text}</Text>
                    {canDelete && <Pressable accessibilityRole="button" accessibilityLabel="Delete comment" onPress={() => setComments(previous => previous.filter(item => item.id !== comment.id))} style={styles.iconButton}>
                      <Text style={[styles.iconText, { color: colors.accent }]}>×</Text>
                    </Pressable>}
                  </View>
                  {comment.subComments.map(reply => <View key={reply.id} style={styles.replyRow}>
                    <Text selectable style={[typography.subtitle, styles.flex, { color: colors.muted }]}>↳ {reply.text}</Text>
                    {canDelete && <Pressable accessibilityRole="button" accessibilityLabel="Delete reply" onPress={() => setComments(previous => previous.map(item => item.id === comment.id ? { ...item, subComments: item.subComments.filter(sub => sub.id !== reply.id) } : item))} style={styles.smallButton}>
                      <Text style={[styles.buttonText, { color: colors.accent }]}>Remove</Text>
                    </Pressable>}
                  </View>)}
                  {canEdit && <View style={styles.header}>
                    <TextInput accessibilityLabel="Reply to comment" value={replyDrafts[comment.id] || ''} onChangeText={value => setReplyDrafts(previous => ({ ...previous, [comment.id]: value }))}
                      placeholder="Add a reply" placeholderTextColor={colors.muted} style={[fieldStyle, styles.flex]} />
                    <Pressable accessibilityRole="button" disabled={!(replyDrafts[comment.id] || '').trim()} onPress={() => addReply(comment.id)} style={[styles.secondaryButton, colorsBox]}>
                      <Text style={[styles.buttonText, { color: colors.accent }]}>Reply</Text>
                    </Pressable>
                  </View>}
                </View>)}
                {canEdit && <View style={styles.header}>
                  <TextInput accessibilityLabel="New comment" value={commentInput} onChangeText={setCommentInput}
                    placeholder="Write a comment or note" placeholderTextColor={colors.muted} style={[fieldStyle, styles.flex]} />
                  <Pressable accessibilityRole="button" disabled={!commentInput.trim()} onPress={addComment} style={[styles.secondaryButton, colorsBox]}>
                    <Text style={[styles.buttonText, { color: colors.accent }]}>+ Add</Text>
                  </Pressable>
                </View>}
              </View>

              <View style={styles.subsection}>
                <View style={styles.header}>
                  <Text style={[styles.label, styles.flex, { color: colors.muted }]}>Image Attachments</Text>
                  {canEdit && <Pressable accessibilityRole="button" disabled={uploading} onPress={() => void pickImages()} style={[styles.secondaryButton, colorsBox]}>
                    <Text style={[styles.buttonText, { color: colors.accent }]}>{uploading ? 'Uploading…' : '+ Add Images'}</Text>
                  </Pressable>}
                </View>
                {!!draft.attachments.length && draft.attachments.map(item => <View key={item.fileId} style={styles.header}>
                  <Text numberOfLines={1} style={[typography.subtitle, styles.flex, { color: colors.text }]}>{item.name}</Text>
                  {canEdit && <Pressable accessibilityRole="button" onPress={() => {
                    setDraft(previous => ({ ...previous, attachments: previous.attachments.filter(file => file.fileId !== item.fileId) }));
                    setRemovedIds(previous => [...previous, item.fileId]);
                    setNewlyUploaded(previous => previous.filter(fileId => fileId !== item.fileId));
                  }} style={styles.smallButton}><Text style={[styles.buttonText, { color: colors.accent }]}>Remove</Text></Pressable>}
                </View>)}
              </View>

              <View style={styles.subsection}>
                <View style={styles.header}>
                  <Text style={[styles.label, styles.flex, { color: colors.muted }]}>Voice Note</Text>
                  {canEdit && <Pressable accessibilityRole="button" disabled={uploading} onPress={() => void toggleRecording()} style={[styles.secondaryButton, colorsBox]}>
                    <Text style={[styles.buttonText, { color: recorderState.isRecording ? colors.accent : colors.text }]}>
                      {recorderState.isRecording ? `Stop · ${Math.round(recorderState.durationMillis / 1000)}s` : 'Record voice note'}
                    </Text>
                  </Pressable>}
                </View>
                {!!draft.voiceNote && <View style={styles.header}>
                  <Text numberOfLines={1} style={[typography.subtitle, styles.flex, { color: colors.text }]}>{draft.voiceNote.name}</Text>
                  {canEdit && <Pressable accessibilityRole="button" onPress={() => {
                    setRemovedIds(previous => [...previous, draft.voiceNote!.fileId]);
                    setNewlyUploaded(previous => previous.filter(fileId => fileId !== draft.voiceNote?.fileId));
                    updateDraft({ voiceNote: null });
                  }} style={styles.smallButton}><Text style={[styles.buttonText, { color: colors.accent }]}>Remove</Text></Pressable>}
                </View>}
              </View>
              {!!error && <Text accessibilityRole="alert" style={[typography.subtitle, { color: colors.accent }]}>{error}</Text>}
            </ScrollView>
            <View style={[styles.header, styles.footer, { borderTopColor: colors.border }]}>
              <Pressable accessibilityRole="button" onPress={() => void cancel()} disabled={submitting || uploading} style={[styles.secondaryButton, colorsBox]}>
                <Text style={[styles.buttonText, { color: colors.text }]}>Cancel</Text>
              </Pressable>
              {canEdit && <Pressable accessibilityRole="button" disabled={submitting || uploading} onPress={() => void save()}
                style={[styles.primaryButton, { backgroundColor: colors.accent, opacity: submitting || uploading ? 0.6 : 1 }]}>
                {submitting ? <ActivityIndicator color="#fff" size="small" /> : <Text style={styles.primaryText}>{task ? 'Save Changes' : 'Add Task'}</Text>}
              </Pressable>}
            </View>
          </View>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
}

function TaskChat({ task, project, token, colors, canSend, onClose }: {
  task: ProjectTask; project: Project; token: string; colors: LibraryColors; canSend: boolean; onClose: () => void;
}) {
  const [messages, setMessages] = useState<TaskChatMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const refresh = useCallback(async (signal?: AbortSignal) => {
    try {
      const result = await loadTaskChat(token, project.id, task.id, signal);
      setMessages(result);
      setError('');
    } catch (cause) {
      if (!(cause instanceof Error && cause.name === 'AbortError')) setError(cause instanceof Error ? cause.message : 'Could not load discussion.');
    } finally {
      setLoading(false);
    }
  }, [project.id, task.id, token]);

  useEffect(() => {
    const controller = new AbortController();
    let interval: ReturnType<typeof setInterval> | undefined;
    const timer = setTimeout(() => {
      void refresh(controller.signal);
      interval = setInterval(() => { void refresh(); }, 2500);
    }, 0);
    return () => { controller.abort(); clearTimeout(timer); if (interval) clearInterval(interval); };
  }, [refresh]);

  const send = async () => {
    if (!draft.trim() || sending || !canSend) return;
    setSending(true);
    setError('');
    try {
      const message = await sendTaskChatMessage(token, project.id, task.id, draft.trim());
      setMessages(previous => [...previous, message]);
      setDraft('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not send message.');
    } finally {
      setSending(false);
    }
  };

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.modalBackdrop}>
        <View style={[styles.modalSheet, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <View style={[styles.header, styles.modalHeader, { borderBottomColor: colors.border }]}>
            <View style={styles.flex}><Text accessibilityRole="header" style={[typography.tile, { color: colors.cardText }]}>Task Discussion</Text>
              <Text numberOfLines={1} style={[typography.subtitle, { color: colors.muted }]}>{task.heading || task.title}</Text></View>
            <Pressable accessibilityRole="button" onPress={onClose} style={styles.iconButton}><Text style={[styles.iconText, { color: colors.muted }]}>×</Text></Pressable>
          </View>
          <ScrollView contentContainerStyle={styles.chatList}>
            {loading && !messages.length && <ActivityIndicator accessibilityLabel="Loading discussion" color={colors.accent} />}
            {!loading && !messages.length && <Text style={[typography.subtitle, { color: colors.muted }]}>No messages yet.</Text>}
            {messages.map(message => <View key={message.id} style={[styles.message, { backgroundColor: colors.inset, borderColor: colors.border }]}>
              <View style={styles.header}><Text style={[styles.buttonText, { color: colors.accent }]}>{message.fullName || message.username}</Text>
                <Text style={[styles.meta, { color: colors.muted }]}>{new Date(message.createdAt).toLocaleString()}</Text></View>
              <Text selectable style={[typography.subtitle, { color: colors.text }]}>{message.message}</Text>
            </View>)}
            {!!error && <Text accessibilityRole="alert" style={[typography.subtitle, { color: colors.accent }]}>{error}</Text>}
          </ScrollView>
          {canSend && <View style={[styles.chatCompose, { borderTopColor: colors.border }]}>
            <TextInput accessibilityLabel="Message" value={draft} onChangeText={setDraft} placeholder="Write a message" placeholderTextColor={colors.muted}
              style={[styles.search, { backgroundColor: colors.inset, borderColor: colors.border, color: colors.text, flex: 1 }]} multiline />
            <Pressable accessibilityRole="button" disabled={!draft.trim() || sending} onPress={() => void send()} style={[styles.primaryButton, { backgroundColor: colors.accent, opacity: draft.trim() && !sending ? 1 : 0.55 }]}>
              <Text style={styles.primaryText}>{sending ? 'Sending…' : 'Send'}</Text>
            </Pressable>
          </View>}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { gap: spacing.sm },
  panel: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.tile, padding: spacing.compact, gap: spacing.sm },
  header: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm },
  flex: { flex: 1, minWidth: 0 },
  taskHeading: { minWidth: 72 },
  taskHeaderActions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'flex-end', gap: spacing.xs, marginLeft: 'auto' },
  taskActionsGroup: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  taskActionDivider: { width: StyleSheet.hairlineWidth, height: 24 },
  search: { minHeight: size.target, paddingHorizontal: spacing.compact, paddingVertical: spacing.sm, borderWidth: 1, borderRadius: radius.badge, fontSize: 14 },
  filterList: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, paddingVertical: 2 },
  filter: { minHeight: 36, justifyContent: 'center', paddingHorizontal: spacing.sm, borderWidth: 1, borderRadius: radius.badge },
  smallButton: { minHeight: size.target, paddingHorizontal: spacing.xs, alignItems: 'center', justifyContent: 'center' },
  smallButtonInline: { flexDirection: 'row', gap: spacing.xs },
  primaryButton: { minHeight: size.target, paddingHorizontal: spacing.md, alignItems: 'center', justifyContent: 'center', borderRadius: radius.badge },
  secondaryButton: { minHeight: size.target, paddingHorizontal: spacing.sm, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderRadius: radius.badge },
  taskHeader: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.xs },
  taskActions: { flexDirection: 'row', alignItems: 'flex-start', gap: 0 },
  taskIconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  buttonText: { fontSize: 12, fontWeight: '600' },
  primaryText: { color: '#fff', fontSize: 13, fontWeight: '700' },
  taskCard: { padding: spacing.sm, borderWidth: 1, borderRadius: radius.badge, gap: spacing.sm },
  meta: { fontSize: 11, lineHeight: 16 },
  metaRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.xs },
  badge: { borderWidth: 1, borderRadius: 20, paddingHorizontal: spacing.sm, paddingVertical: spacing.xs, overflow: 'hidden', fontSize: 11, fontWeight: '600' },
  stageBadge: { overflow: 'hidden', borderWidth: 1, borderRadius: 20, paddingHorizontal: spacing.sm, paddingVertical: spacing.xs, fontSize: 10, fontWeight: '600' },
  iconButton: { width: size.target, height: size.target, alignItems: 'center', justifyContent: 'center' },
  iconText: { fontSize: 20, fontWeight: '600' },
  attachment: { maxWidth: 190, paddingHorizontal: spacing.sm, paddingVertical: spacing.xs, borderWidth: 1, borderRadius: radius.badge },
  notes: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: spacing.sm, gap: spacing.xs },
  empty: { minHeight: 96, alignItems: 'center', justifyContent: 'center', gap: spacing.sm, borderWidth: 1, borderRadius: radius.badge },
  errorBox: { padding: spacing.sm, borderRadius: radius.badge, backgroundColor: '#B9465A16' },
  modalBackdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: '#0000008C' },
  modalKeyboard: { width: '100%', maxHeight: '96%' },
  modalSheet: { width: '100%', maxWidth: 720, alignSelf: 'center', maxHeight: '100%', borderTopLeftRadius: 24, borderTopRightRadius: 24, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  modalHeader: { paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderBottomWidth: StyleSheet.hairlineWidth },
  form: { padding: spacing.md, gap: spacing.sm },
  label: { fontSize: 11, fontWeight: '700' },
  multiline: { minHeight: 90, textAlignVertical: 'top' },
  subsection: { gap: spacing.sm },
  comment: { padding: spacing.sm, borderWidth: 1, borderRadius: radius.badge, gap: spacing.xs },
  check: { width: 22, height: 22, borderWidth: 1, borderRadius: 6, alignItems: 'center', justifyContent: 'center' },
  checkText: { color: '#fff', fontSize: 13, fontWeight: '800' },
  replyRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, paddingLeft: spacing.md },
  footer: { justifyContent: 'flex-end', paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderTopWidth: StyleSheet.hairlineWidth },
  chatList: { padding: spacing.md, gap: spacing.sm, flexGrow: 1 },
  message: { padding: spacing.sm, borderWidth: 1, borderRadius: radius.badge, gap: spacing.xs },
  chatCompose: { padding: spacing.sm, borderTopWidth: StyleSheet.hairlineWidth, flexDirection: 'row', alignItems: 'flex-end', gap: spacing.sm },
});
