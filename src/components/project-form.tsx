import { useMemo, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Project, ProjectStatusStage, StageColor } from '@/lib/projects';
import { DEFAULT_STATUS_STAGES, FOLDER_PRESETS, QUICK_STAGE_SUGGESTIONS, STAGE_COLOR_VALUES, STAGE_COLORS, STAGE_PRESETS } from '@/lib/project-presets';
import { dashboard, type LibraryColors } from '@/theme/colors';

export type ProjectDraft = Pick<Project, 'name' | 'taskFolders' | 'statusStages'>;

type ProjectFormProps = {
  visible: boolean;
  colors: LibraryColors;
  project?: Project;
  onCancel: () => void;
  onSave: (draft: ProjectDraft) => Promise<void>;
};

const { spacing, radius, size, typography } = dashboard;

export function ProjectForm({ visible, colors, project, onCancel, onSave }: ProjectFormProps) {
  const insets = useSafeAreaInsets();
  const [name, setName] = useState(project?.name ?? '');
  const [folders, setFolders] = useState<string[]>(project?.taskFolders ?? []);
  const [folderInput, setFolderInput] = useState('');
  const [stages, setStages] = useState<ProjectStatusStage[]>(project?.statusStages?.length ? project.statusStages : DEFAULT_STATUS_STAGES);
  const [preset, setPreset] = useState(project ? 'custom' : 'standard');
  const [stageName, setStageName] = useState('');
  const [stageDescription, setStageDescription] = useState('');
  const [stageColor, setStageColor] = useState<StageColor>('blue');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const dynamicTitle = project ? 'Edit Project' : 'New Project';
  const selectedColors = useMemo(() => ({
    surface: colors.surface,
    inset: colors.inset,
    border: colors.border,
    text: colors.text,
    heading: colors.heading,
    muted: colors.muted,
    accent: colors.accent,
  }), [colors]);

  const addFolder = (value: string) => {
    const clean = value.trim();
    if (clean && !folders.some(folder => folder.toLowerCase() === clean.toLowerCase())) {
      setFolders(previous => [...previous, clean]);
    }
    setFolderInput('');
  };

  const addStage = (stage: ProjectStatusStage) => {
    const cleanName = stage.name || stage.label || stage.slug || stage.id;
    if (stages.some(current => (current.slug || current.name || current.label || '').toLowerCase() === (stage.slug || cleanName).toLowerCase())) return;
    setStages(previous => [...previous, stage]);
    setPreset('custom');
  };

  const addCustomStage = () => {
    const clean = stageName.trim();
    if (!clean) return;
    const slug = clean.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
    if (stages.some(stage => stage.slug === slug || (stage.name || stage.label || '').toLowerCase() === clean.toLowerCase())) {
      setError('A stage with this name already exists.');
      return;
    }
    addStage({
      id: `stage-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: clean,
      label: clean,
      slug,
      color: stageColor,
      description: stageDescription.trim() || undefined,
    });
    setStageName('');
    setStageDescription('');
    setError('');
  };

  const submit = async () => {
    const clean = name.trim();
    if (!clean) {
      setError('Project name is required.');
      return;
    }
    if (!stages.length) {
      setError('Keep at least one status stage.');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      await onSave({ name: clean, taskFolders: folders, statusStages: stages });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save the project. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const fieldStyle = [styles.input, { backgroundColor: selectedColors.inset, borderColor: selectedColors.border, color: selectedColors.text }];
  const panelStyle = [styles.panel, { backgroundColor: selectedColors.inset, borderColor: selectedColors.border }];

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onCancel} statusBarTranslucent>
      <View style={styles.backdrop}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.keyboard}>
          <View style={[styles.sheet, { backgroundColor: selectedColors.surface, borderColor: selectedColors.border, paddingBottom: Math.max(insets.bottom, spacing.md) }]}>
            <View style={[styles.header, { borderBottomColor: selectedColors.border }]}>
              <View style={styles.headerCopy}>
                <Text accessibilityRole="header" style={[typography.tile, { color: selectedColors.heading }]}>{dynamicTitle}</Text>
                <Text style={[typography.subtitle, { color: selectedColors.muted }]}>Project name, task folders, and workflow stages</Text>
              </View>
              <Pressable accessibilityRole="button" accessibilityLabel="Close project form" onPress={onCancel} style={styles.closeButton}>
                <Text style={[typography.tile, { color: selectedColors.muted }]}>×</Text>
              </Pressable>
            </View>

            <ScrollView contentContainerStyle={styles.form} keyboardShouldPersistTaps="handled">
              <View style={styles.group}>
                <Text style={[styles.label, { color: selectedColors.heading }]}>Project Name *</Text>
                <TextInput accessibilityLabel="Project name" autoCapitalize="sentences" returnKeyType="done" value={name}
                  onChangeText={setName} placeholder="e.g. E-Commerce Platform" placeholderTextColor={selectedColors.muted}
                  style={fieldStyle} maxLength={100} />
              </View>

              <View style={styles.group}>
                <View style={styles.rowBetween}>
                  <Text style={[styles.label, { color: selectedColors.heading }]}>Task Folders <Text style={{ color: selectedColors.muted, fontWeight: '400' }}>(Optional)</Text></Text>
                  <Text style={[styles.caption, { color: selectedColors.muted }]}>Separate tasks into folders</Text>
                </View>
                <View style={styles.chips}>
                  {FOLDER_PRESETS.map(item => {
                    const active = folders.includes(item);
                    return <Pressable key={item} accessibilityRole="button" accessibilityState={{ selected: active }}
                      onPress={() => setFolders(previous => active ? previous.filter(folder => folder !== item) : [...previous, item])}
                      style={[styles.chip, { borderColor: active ? selectedColors.accent : selectedColors.border, backgroundColor: active ? `${selectedColors.accent}18` : selectedColors.surface }]}>
                      <Text style={[styles.caption, { color: active ? selectedColors.accent : selectedColors.text }]}>{active ? '✓ ' : '+ '}{item}</Text>
                    </Pressable>;
                  })}
                </View>
                <View style={styles.row}>
                  <TextInput accessibilityLabel="Custom folder name" value={folderInput} onChangeText={setFolderInput}
                    onSubmitEditing={() => addFolder(folderInput)} returnKeyType="done" placeholder="Add custom folder name"
                    placeholderTextColor={selectedColors.muted} style={[fieldStyle, styles.flexInput]} />
                  <Pressable accessibilityRole="button" disabled={!folderInput.trim()} onPress={() => addFolder(folderInput)}
                    style={[styles.secondaryButton, { backgroundColor: selectedColors.surface, borderColor: selectedColors.border, opacity: folderInput.trim() ? 1 : 0.5 }]}>
                    <Text style={[styles.buttonText, { color: selectedColors.text }]}>Add</Text>
                  </Pressable>
                </View>
                {!!folders.length && <View style={styles.chips}>
                  {folders.map(folder => <Pressable key={folder} accessibilityRole="button" accessibilityLabel={`Remove ${folder} folder`}
                    onPress={() => setFolders(previous => previous.filter(item => item !== folder))}
                    style={[styles.selectedChip, { backgroundColor: selectedColors.surface, borderColor: selectedColors.border }]}>
                    <Text style={[styles.caption, { color: selectedColors.text }]}>{folder}  ×</Text>
                  </Pressable>)}
                </View>}
              </View>

              <View style={styles.group}>
                <View style={styles.rowBetween}>
                  <View style={styles.row}>
                    <Text style={[styles.label, { color: selectedColors.heading }]}>Status Stages *</Text>
                    <Text style={[styles.workflow, { color: selectedColors.accent, backgroundColor: `${selectedColors.accent}15` }]}>Dynamic workflow</Text>
                  </View>
                  <Text style={[styles.caption, { color: selectedColors.muted }]}>At least one</Text>
                </View>
                <View style={styles.presetGrid}>
                  {STAGE_PRESETS.map(item => <Pressable key={item.id} accessibilityRole="button" accessibilityState={{ selected: preset === item.id }}
                    onPress={() => { setPreset(item.id); setStages(item.stages.map(stage => ({ ...stage }))); }}
                    style={[styles.preset, { backgroundColor: preset === item.id ? `${selectedColors.accent}16` : selectedColors.surface, borderColor: preset === item.id ? selectedColors.accent : selectedColors.border }]}>
                    <Text style={[styles.buttonText, { color: preset === item.id ? selectedColors.accent : selectedColors.text }]}>{item.name}</Text>
                  </Pressable>)}
                </View>
                <Text style={[styles.caption, { color: selectedColors.muted }]}>Quick add stages</Text>
                <View style={styles.chips}>
                  {QUICK_STAGE_SUGGESTIONS.map(item => {
                    const slug = item.name.toLowerCase().replace(/[^a-z0-9]+/g, '_');
                    const active = stages.some(stage => stage.slug === slug || (stage.name || stage.label || '').toLowerCase() === item.name.toLowerCase());
                    return <Pressable key={item.name} accessibilityRole="button" accessibilityState={{ selected: active }} disabled={active}
                      onPress={() => addStage({ id: `stage-${slug}-${Date.now()}`, name: item.name, label: item.name, slug, color: item.color, description: item.description })}
                      style={[styles.chip, { borderColor: selectedColors.border, backgroundColor: selectedColors.surface, opacity: active ? 0.48 : 1 }]}>
                      <Text style={[styles.caption, { color: selectedColors.text }]}>{active ? '✓ ' : '+ '}{item.name}</Text>
                    </Pressable>;
                  })}
                </View>
                <View style={panelStyle}>
                  <Text style={[styles.caption, { color: selectedColors.muted }]}>Active stages ({stages.length})</Text>
                  <View style={styles.stageList}>
                    {stages.map((stage, index) => <View key={`${stage.id}-${index}`} style={[styles.stageRow, { backgroundColor: selectedColors.surface, borderColor: selectedColors.border }]}>
                      <View style={[styles.dot, { backgroundColor: STAGE_COLOR_VALUES[stage.color] ?? selectedColors.accent }]} />
                      <View style={styles.stageText}>
                        <Text style={[styles.buttonText, { color: selectedColors.text }]}>{stage.name || stage.label || stage.slug}</Text>
                        {!!stage.description && <Text style={[styles.caption, { color: selectedColors.muted }]}>{stage.description}</Text>}
                      </View>
                      <Pressable accessibilityRole="button" accessibilityLabel={`Remove ${stage.name || stage.label || 'stage'}`}
                        disabled={stages.length <= 1} onPress={() => { setPreset('custom'); setStages(previous => previous.filter((_, stageIndex) => stageIndex !== index)); }}
                        style={styles.removeButton}>
                        <Text style={{ color: selectedColors.accent, fontSize: 20, opacity: stages.length > 1 ? 1 : 0.4 }}>×</Text>
                      </Pressable>
                    </View>)}
                  </View>
                </View>
                <TextInput accessibilityLabel="Custom stage name" value={stageName} onChangeText={setStageName}
                  placeholder="Stage name" placeholderTextColor={selectedColors.muted} style={fieldStyle} maxLength={60} />
                <TextInput accessibilityLabel="Custom stage subtitle" value={stageDescription} onChangeText={setStageDescription}
                  placeholder="Optional subtitle" placeholderTextColor={selectedColors.muted} style={fieldStyle} maxLength={100} />
                <View style={styles.rowBetween}>
                  <View style={styles.chips}>
                    {STAGE_COLORS.map(color => <Pressable key={color} accessibilityRole="button" accessibilityLabel={`${color} stage color`}
                      accessibilityState={{ selected: stageColor === color }} onPress={() => setStageColor(color)}
                      style={[styles.colorChip, { backgroundColor: STAGE_COLOR_VALUES[color], borderColor: stageColor === color ? selectedColors.heading : 'transparent' }]} />)}
                  </View>
                  <Pressable accessibilityRole="button" disabled={!stageName.trim()} onPress={addCustomStage}
                    style={[styles.primaryButton, { backgroundColor: selectedColors.accent, opacity: stageName.trim() ? 1 : 0.5 }]}>
                    <Text style={styles.primaryText}>+ Add Stage</Text>
                  </Pressable>
                </View>
              </View>

              {!!error && <Text accessibilityRole="alert" style={[typography.subtitle, { color: colors.accent }]}>{error}</Text>}
            </ScrollView>

            <View style={[styles.footer, { borderTopColor: selectedColors.border }]}>
              <Pressable accessibilityRole="button" disabled={submitting} onPress={onCancel}
                style={[styles.secondaryButton, { backgroundColor: selectedColors.inset, borderColor: selectedColors.border }]}>
                <Text style={[styles.buttonText, { color: selectedColors.text }]}>Cancel</Text>
              </Pressable>
              <Pressable accessibilityRole="button" accessibilityState={{ disabled: submitting }} disabled={submitting} onPress={() => void submit()}
                style={[styles.primaryButton, { backgroundColor: selectedColors.accent }]}>
                {submitting ? <ActivityIndicator color="#fff" size="small" /> : <Text style={styles.primaryText}>{project ? 'Save Project' : 'Create Project'}</Text>}
              </Pressable>
            </View>
          </View>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: '#0000008C' },
  keyboard: { width: '100%', maxHeight: '95%' },
  sheet: { width: '100%', maxWidth: 720, alignSelf: 'center', borderTopLeftRadius: 24, borderTopRightRadius: 24,
    borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden', flexShrink: 1 },
  header: { paddingHorizontal: spacing.md, paddingVertical: spacing.md, flexDirection: 'row', alignItems: 'center', gap: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth },
  headerCopy: { flex: 1, gap: 3 },
  closeButton: { width: size.target, height: size.target, alignItems: 'center', justifyContent: 'center' },
  form: { padding: spacing.md, gap: spacing.lg },
  group: { gap: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.sm, flexWrap: 'wrap' },
  label: { fontSize: 13, fontWeight: '700' },
  caption: { fontSize: 11, lineHeight: 16 },
  input: { minHeight: size.target, paddingHorizontal: spacing.compact, paddingVertical: spacing.sm, borderWidth: 1,
    borderRadius: radius.badge, fontSize: 15 },
  flexInput: { flex: 1, minWidth: 160 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.xs },
  chip: { minHeight: 34, justifyContent: 'center', paddingHorizontal: spacing.sm, borderWidth: 1, borderRadius: radius.badge },
  selectedChip: { minHeight: 34, justifyContent: 'center', paddingHorizontal: spacing.sm, borderWidth: 1, borderRadius: radius.badge },
  secondaryButton: { minHeight: size.target, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.md,
    borderWidth: 1, borderRadius: radius.badge },
  primaryButton: { minHeight: size.target, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.md,
    borderRadius: radius.badge },
  buttonText: { fontSize: 13, fontWeight: '600' },
  primaryText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  workflow: { fontSize: 10, fontWeight: '700', paddingHorizontal: 8, paddingVertical: 4, overflow: 'hidden', borderRadius: 20 },
  presetGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  preset: { minHeight: size.target, minWidth: '47%', flexGrow: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.sm,
    borderWidth: 1, borderRadius: radius.badge },
  panel: { padding: spacing.sm, gap: spacing.sm, borderWidth: 1, borderRadius: radius.badge },
  stageList: { gap: spacing.xs },
  stageRow: { minHeight: size.target, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingLeft: spacing.sm,
    borderWidth: 1, borderRadius: radius.badge },
  dot: { width: 9, height: 9, borderRadius: 9 },
  stageText: { flex: 1, gap: 2 },
  removeButton: { width: size.target, height: size.target, alignItems: 'center', justifyContent: 'center' },
  colorChip: { width: 24, height: 24, borderRadius: 12, borderWidth: 2 },
  footer: { paddingHorizontal: spacing.md, paddingTop: spacing.sm, borderTopWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row', justifyContent: 'flex-end', gap: spacing.sm },
});
