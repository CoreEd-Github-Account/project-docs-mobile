import { useState } from 'react';
import * as Clipboard from 'expo-clipboard';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import type { Project } from '@/lib/projects';
import { dashboard, type LibraryColors } from '@/theme/colors';
import { getProjectPreviewCardSurfaces } from '@/theme/project-preview-card';

type ProjectBuilderProps = {
  project: Project;
  colors: LibraryColors;
  appearance: 'light' | 'dark';
  onSave: (project: Project) => Promise<Project>;
  canDelete: boolean;
};

const { spacing, radius, size, typography } = dashboard;
const standardHeadings = ['PORT', 'Live URL', 'Admin Credentials', 'Build Command'];

export function ProjectBuilder({ project, colors, appearance, onSave, canDelete }: ProjectBuilderProps) {
  const [draft, setDraft] = useState(project);
  const [newHeading, setNewHeading] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');

  const updateSection = (id: number, change: { heading?: string; content?: string }) => {
    setDraft(previous => ({
      ...previous,
      sections: previous.sections.map(section => section.id === id ? { ...section, ...change } : section),
    }));
  };

  const addSection = (heading: string) => {
    const clean = heading.trim();
    if (!clean) return false;
    setDraft(previous => ({ ...previous, sections: [...previous.sections, { id: Date.now() + previous.sections.length, heading: clean, content: '' }] }));
    return true;
  };

  const addStandardSections = () => {
    const now = Date.now();
    setDraft(previous => ({ ...previous, sections: [...previous.sections, ...standardHeadings.map((heading, index) => ({ id: now + index, heading, content: '' }))] }));
  };

  const save = async () => {
    setSaving(true);
    setError('');
    try {
      const saved = await onSave(draft);
      setDraft(saved);
      setFeedback('Project saved.');
      setTimeout(() => setFeedback(''), 1800);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save project. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const copySection = async (heading: string, content: string) => {
    try {
      await Clipboard.setStringAsync(content || heading);
      setFeedback('Section copied.');
      setTimeout(() => setFeedback(''), 1800);
    } catch {
      setFeedback('Could not copy section.');
    }
  };

  const cardSurfaces = getProjectPreviewCardSurfaces(colors, appearance);
  const inputStyle = [styles.input, { backgroundColor: colors.inset, borderColor: colors.border, color: colors.text }];
  const sectionInputStyle = [styles.input, { backgroundColor: colors.inset, borderColor: cardSurfaces.inner.borderColor, color: colors.text }];
  return (
    <View style={styles.container}>
      <View style={[styles.card, cardSurfaces.outer]}>
        <View style={styles.header}>
          <View style={styles.flex}>
            <Text style={[typography.tile, { color: colors.cardText }]}>Template &amp; Specs</Text>
            <Text style={[typography.subtitle, { color: colors.muted }]}>{draft.sections.length} {draft.sections.length === 1 ? 'section' : 'sections'}</Text>
          </View>
          <Pressable accessibilityRole="button" onPress={addStandardSections} style={[styles.secondaryButton, { backgroundColor: colors.inset, borderColor: colors.border }]}>
            <Text style={[styles.buttonText, { color: colors.text }]}>Load Standard</Text>
          </Pressable>
        </View>
        <Text style={[styles.label, { color: colors.muted }]}>Add a section</Text>
        <View style={styles.row}>
          <TextInput accessibilityLabel="New section heading" returnKeyType="done" value={newHeading} onChangeText={setNewHeading}
            onSubmitEditing={() => { if (addSection(newHeading)) setNewHeading(''); }} placeholder="e.g. Live URL, Port" placeholderTextColor={colors.muted}
            style={[inputStyle, styles.flex]} />
          <Pressable accessibilityRole="button" onPress={() => { if (addSection(newHeading)) setNewHeading(''); }}
            style={[styles.primaryButton, { backgroundColor: colors.accent }]}>
            <Text style={styles.primaryText}>+ Add</Text>
          </Pressable>
        </View>
        {draft.sections.length === 0 ? (
          <View style={[styles.empty, { backgroundColor: colors.inset, borderColor: colors.border }]}>
            <Text style={[typography.subtitle, { color: colors.muted }]}>No sections added yet.</Text>
          </View>
        ) : draft.sections.map(section => (
          <View key={section.id} style={[styles.section, cardSurfaces.inner]}>
            <View style={styles.sectionHeader}>
              <TextInput accessibilityLabel="Section heading" value={section.heading} onChangeText={heading => updateSection(section.id, { heading })}
                placeholder="Section heading" placeholderTextColor={colors.muted} style={[sectionInputStyle, styles.sectionHeading]} />
              <Pressable accessibilityRole="button" accessibilityLabel={`Copy ${section.heading} section`} onPress={() => void copySection(section.heading, section.content)} style={styles.iconButton}>
                <Text style={[styles.iconText, { color: colors.accent }]}>⧉</Text>
              </Pressable>
              {canDelete && <Pressable accessibilityRole="button" accessibilityLabel={`Remove ${section.heading} section`}
                onPress={() => setDraft(previous => ({ ...previous, sections: previous.sections.filter(item => item.id !== section.id) }))}
                style={styles.iconButton}><Text style={[styles.iconText, { color: colors.accent }]}>×</Text></Pressable>}
            </View>
            <TextInput accessibilityLabel={`${section.heading} content`} value={section.content}
              onChangeText={content => updateSection(section.id, { content })} placeholder="Write section content…"
              placeholderTextColor={colors.muted} multiline textAlignVertical="top"
              style={[sectionInputStyle, styles.contentInput]} />
          </View>
        ))}
        {!!error && <Text accessibilityRole="alert" style={[typography.subtitle, { color: colors.accent }]}>{error}</Text>}
        {!!feedback && <Text accessibilityLiveRegion="polite" style={[typography.subtitle, { color: colors.accent }]}>{feedback}</Text>}
        <Pressable accessibilityRole="button" disabled={saving} onPress={() => void save()}
          style={[styles.saveButton, { backgroundColor: colors.accent, opacity: saving ? 0.7 : 1 }]}>
          {saving ? <ActivityIndicator color="#fff" size="small" /> : <Text style={styles.primaryText}>Save Project</Text>}
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: spacing.sm },
  card: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.tile, padding: spacing.compact, gap: spacing.sm },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  flex: { flex: 1, minWidth: 0 },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  label: { fontSize: 11, fontWeight: '600' },
  input: { minHeight: size.target, paddingHorizontal: spacing.sm, paddingVertical: spacing.xs, borderWidth: 1, borderRadius: radius.badge, fontSize: 14 },
  section: { padding: spacing.sm, borderWidth: 1, borderRadius: radius.badge, gap: spacing.sm },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  sectionHeading: { flex: 1, minWidth: 0, fontWeight: '700' },
  contentInput: { minHeight: 116, textAlignVertical: 'top' },
  iconButton: { width: size.target, height: size.target, alignItems: 'center', justifyContent: 'center' },
  iconText: { fontSize: 20, fontWeight: '600' },
  secondaryButton: { minHeight: size.target, paddingHorizontal: spacing.sm, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderRadius: radius.badge },
  primaryButton: { minHeight: size.target, paddingHorizontal: spacing.md, alignItems: 'center', justifyContent: 'center', borderRadius: radius.badge },
  saveButton: { minHeight: size.target, alignItems: 'center', justifyContent: 'center', borderRadius: radius.badge },
  buttonText: { fontSize: 12, fontWeight: '600' },
  primaryText: { color: '#fff', fontSize: 13, fontWeight: '700' },
  empty: { minHeight: 76, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderRadius: radius.badge },
});
