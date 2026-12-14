import { useCallback, useEffect, useState } from 'react';
import * as Clipboard from 'expo-clipboard';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import type { Project, ProjectPermission, ProjectViewTab } from '@/lib/projects';
import { createProjectInvitation, loadProjectMembers, removeProjectMember, updateProjectInvitation, updateProjectMember, type ProjectInvitation, type ProjectMember, type ProjectMemberDetails } from '@/lib/project-tools';
import { dashboard, type LibraryColors } from '@/theme/colors';

type ProjectCollaborationProps = { project: Project; token: string; colors: LibraryColors; canManage: boolean };
const { spacing, radius, size, typography } = dashboard;
const views: { id: ProjectViewTab; label: string }[] = [
  { id: 'builder', label: 'Builder' }, { id: 'preview', label: 'Preview' }, { id: 'bulk_opener', label: 'Bulk Opener' },
  { id: 'documents', label: 'Documents' }, { id: 'tasks', label: 'Tasks' },
];
const permissionOptions: Exclude<ProjectPermission, 'owner'>[] = ['read', 'edit_no_delete', 'full'];

export function ProjectCollaboration({ project, token, colors, canManage }: ProjectCollaborationProps) {
  const [details, setDetails] = useState<ProjectMemberDetails | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [inviteVisible, setInviteVisible] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError('');
    try { setDetails(await loadProjectMembers(token, project.id)); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not load project members.'); }
    finally { setLoading(false); }
  }, [project.id, token]);
  useEffect(() => {
    const timer = setTimeout(() => { void refresh(); }, 0);
    return () => clearTimeout(timer);
  }, [refresh]);

  const changeMemberPermission = async (member: ProjectMember, permissionLevel: Exclude<ProjectPermission, 'owner'>) => {
    try {
      await updateProjectMember(token, project.id, member.userId, { permissionLevel });
      setDetails(previous => previous ? { ...previous, members: previous.members.map(item => item.userId === member.userId ? { ...item, permissionLevel } : item) } : previous);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not update member access.'); }
  };

  const toggleMemberView = async (member: ProjectMember, view: ProjectViewTab) => {
    const current = member.allowedViews?.length ? member.allowedViews : ['builder', 'preview', 'tasks'] as ProjectViewTab[];
    const next = current.includes(view) ? current.filter(item => item !== view) : [...current, view];
    if (!next.length) { setError('Each member needs access to at least one module.'); return; }
    try {
      await updateProjectMember(token, project.id, member.userId, { allowedViews: next });
      setDetails(previous => previous ? { ...previous, members: previous.members.map(item => item.userId === member.userId ? { ...item, allowedViews: next } : item) } : previous);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not update module access.'); }
  };

  const removeMember = (member: ProjectMember) => {
    if (!canManage) return;
    const name = member.fullName || member.userName || member.userEmail || 'this member';
    Alert.alert('Remove member?', `Remove ${name} from this project?`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => {
        void removeProjectMember(token, project.id, member.userId).then(() => setDetails(previous => previous ? { ...previous, members: previous.members.filter(item => item.userId !== member.userId) } : previous))
          .catch(cause => setError(cause instanceof Error ? cause.message : 'Could not remove member.'));
      } },
    ]);
  };

  const changeInvitation = async (invitation: ProjectInvitation, updates: { permissionLevel?: Exclude<ProjectPermission, 'owner'>; allowedViews?: ProjectViewTab[] }) => {
    try {
      await updateProjectInvitation(token, invitation.id, updates);
      setDetails(previous => previous ? { ...previous, invitations: previous.invitations.map(item => item.id === invitation.id ? { ...item, ...updates } : item) } : previous);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not update invitation.'); }
  };

  const cardStyle = { backgroundColor: `${colors.surface}CC`, borderColor: `${colors.border}80` };
  return <View style={[styles.card, cardStyle]}>
    <View style={styles.header}>
      <View style={styles.flex}>
        <Text style={[typography.tile, { color: colors.cardText }]}>Project Access</Text>
        <Text style={[typography.subtitle, { color: colors.muted }]}>Members and module permissions</Text>
      </View>
      <Pressable accessibilityRole="button" onPress={() => void refresh()} style={styles.iconButton}>
        <Text style={[styles.buttonText, { color: colors.accent }]}>↻</Text>
      </Pressable>
      {canManage && <Pressable accessibilityRole="button" onPress={() => setInviteVisible(true)} style={[styles.primaryButton, { backgroundColor: colors.accent }]}>
        <Text style={styles.primaryText}>+ Invite</Text>
      </Pressable>}
    </View>
    {!!error && <Text accessibilityRole="alert" style={[typography.subtitle, { color: colors.accent }]}>{error}</Text>}
    {loading ? <ActivityIndicator accessibilityLabel="Loading project members" color={colors.accent} /> : details ? <>
      {!!details.owner && <PersonCard person={details.owner} label="Owner" colors={colors} />}
      {!details.members.length && <Text style={[typography.subtitle, { color: colors.muted }]}>No other members yet.</Text>}
      {details.members.map(member => <MemberCard key={member.userId} member={member} colors={colors} canManage={canManage}
        onPermission={permission => void changeMemberPermission(member, permission)} onView={view => void toggleMemberView(member, view)} onRemove={() => removeMember(member)} />)}
      {!!details.invitations.length && <View style={styles.subsection}>
        <Text style={[styles.label, { color: colors.muted }]}>Invitations</Text>
        {details.invitations.map(invitation => <InvitationCard key={invitation.id} invitation={invitation} colors={colors} canManage={canManage}
          onUpdate={updates => void changeInvitation(invitation, updates)} />)}
      </View>}
    </> : null}
    {inviteVisible && <InviteForm visible={true} project={project} token={token} colors={colors} onClose={() => setInviteVisible(false)}
      onCreated={invitation => { if (invitation) setDetails(previous => previous ? { ...previous, invitations: [invitation, ...previous.invitations] } : previous); }} />
    }
  </View>;
}

function PersonCard({ person, label, colors }: { person: ProjectMember; label: string; colors: LibraryColors }) {
  return <View style={[styles.person, { backgroundColor: colors.inset, borderColor: colors.border }]}>
    <Text style={[styles.label, { color: colors.cardText }]}>{person.fullName || person.userName || label}</Text>
    {!!person.userEmail && <Text style={[styles.meta, { color: colors.muted }]}>{person.userEmail}</Text>}
    <Text style={[styles.meta, { color: colors.accent }]}>{label}</Text>
  </View>;
}

function MemberCard({ member, colors, canManage, onPermission, onView, onRemove }: {
  member: ProjectMember; colors: LibraryColors; canManage: boolean; onPermission: (permission: Exclude<ProjectPermission, 'owner'>) => void;
  onView: (view: ProjectViewTab) => void; onRemove: () => void;
}) {
  const allowed = member.allowedViews?.length ? member.allowedViews : ['builder', 'preview', 'tasks'] as ProjectViewTab[];
  return <View style={[styles.person, { backgroundColor: colors.inset, borderColor: colors.border }]}>
    <View style={styles.header}>
      <View style={styles.flex}>
        <Text style={[styles.label, { color: colors.cardText }]}>{member.fullName || member.userName || member.userEmail || 'Project member'}</Text>
        {!!member.userEmail && <Text style={[styles.meta, { color: colors.muted }]}>{member.userEmail}</Text>}
      </View>
      {canManage && <Pressable accessibilityRole="button" onPress={onRemove} style={styles.smallButton}><Text style={[styles.buttonText, { color: colors.accent }]}>Remove</Text></Pressable>}
    </View>
    {canManage ? <>
      <Text style={[styles.meta, { color: colors.muted }]}>Permission</Text>
      <View style={styles.chips}>{permissionOptions.map(option => <Pressable key={option} accessibilityRole="button" accessibilityState={{ selected: member.permissionLevel === option }}
        onPress={() => onPermission(option)} style={[styles.chip, { backgroundColor: member.permissionLevel === option ? `${colors.accent}18` : colors.surface, borderColor: member.permissionLevel === option ? colors.accent : colors.border }]}>
        <Text style={[styles.meta, { color: member.permissionLevel === option ? colors.accent : colors.text }]}>{option === 'edit_no_delete' ? 'Can edit' : option === 'full' ? 'Full access' : 'Read only'}</Text>
      </Pressable>)}</View>
      <Text style={[styles.meta, { color: colors.muted }]}>Allowed modules</Text>
      <View style={styles.chips}>{views.map(view => <Pressable key={view.id} accessibilityRole="checkbox" accessibilityState={{ checked: allowed.includes(view.id) }}
        onPress={() => onView(view.id)} style={[styles.chip, { backgroundColor: allowed.includes(view.id) ? `${colors.accent}18` : colors.surface, borderColor: allowed.includes(view.id) ? colors.accent : colors.border }]}>
        <Text style={[styles.meta, { color: allowed.includes(view.id) ? colors.accent : colors.muted }]}>{allowed.includes(view.id) ? '✓ ' : ''}{view.label}</Text>
      </Pressable>)}</View>
    </> : <Text style={[styles.meta, { color: colors.muted }]}>{member.permissionLevel}</Text>}
  </View>;
}

function InvitationCard({ invitation, colors, canManage, onUpdate }: {
  invitation: ProjectInvitation; colors: LibraryColors; canManage: boolean;
  onUpdate: (updates: { permissionLevel?: Exclude<ProjectPermission, 'owner'>; allowedViews?: ProjectViewTab[] }) => void;
}) {
  const allowed = invitation.allowedViews?.length ? invitation.allowedViews : ['builder', 'preview', 'tasks'] as ProjectViewTab[];
  return <View style={[styles.person, { backgroundColor: colors.inset, borderColor: colors.border }]}>
    <View style={styles.header}>
      <View style={styles.flex}><Text style={[styles.label, { color: colors.cardText }]}>{invitation.invitedUserName || (invitation.isPublic ? 'Public link' : 'Invitation')}</Text>
        {!!invitation.invitedUserEmail && <Text style={[styles.meta, { color: colors.muted }]}>{invitation.invitedUserEmail}</Text>}</View>
      <Text style={[styles.meta, { color: colors.accent }]}>{invitation.status}</Text>
    </View>
    <Text style={[styles.meta, { color: colors.muted }]}>Expires {new Date(invitation.expiresAt).toLocaleDateString()}</Text>
    {canManage && invitation.status === 'pending' && <>
      <View style={styles.chips}>{permissionOptions.map(option => <Pressable key={option} accessibilityRole="button" accessibilityState={{ selected: invitation.permissionLevel === option }}
        onPress={() => onUpdate({ permissionLevel: option })} style={[styles.chip, { backgroundColor: invitation.permissionLevel === option ? `${colors.accent}18` : colors.surface, borderColor: invitation.permissionLevel === option ? colors.accent : colors.border }]}>
        <Text style={[styles.meta, { color: invitation.permissionLevel === option ? colors.accent : colors.muted }]}>{option === 'edit_no_delete' ? 'Can edit' : option === 'full' ? 'Full access' : 'Read only'}</Text>
      </Pressable>)}</View>
      <View style={styles.chips}>{views.map(view => <Pressable key={view.id} accessibilityRole="checkbox" accessibilityState={{ checked: allowed.includes(view.id) }}
        onPress={() => {
          const next = allowed.includes(view.id) ? allowed.filter(item => item !== view.id) : [...allowed, view.id];
          if (next.length) onUpdate({ allowedViews: next });
        }} style={[styles.chip, { backgroundColor: allowed.includes(view.id) ? `${colors.accent}18` : colors.surface, borderColor: allowed.includes(view.id) ? colors.accent : colors.border }]}>
        <Text style={[styles.meta, { color: allowed.includes(view.id) ? colors.accent : colors.muted }]}>{allowed.includes(view.id) ? '✓ ' : ''}{view.label}</Text>
      </Pressable>)}</View>
    </>}
  </View>;
}

function InviteForm({ visible, project, token, colors, onClose, onCreated }: {
  visible: boolean; project: Project; token: string; colors: LibraryColors; onClose: () => void;
  onCreated: (invitation?: ProjectInvitation) => void;
}) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [permission, setPermission] = useState<Exclude<ProjectPermission, 'owner'>>('read');
  const [allowedViews, setAllowedViews] = useState<ProjectViewTab[]>(['builder', 'preview', 'tasks']);
  const [publicValidity, setPublicValidity] = useState<'7' | '30' | '90'>('30');
  const [isPublic, setIsPublic] = useState(false);
  const [link, setLink] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const toggleView = (view: ProjectViewTab) => setAllowedViews(previous => previous.includes(view)
    ? previous.length > 1 ? previous.filter(item => item !== view) : previous
    : [...previous, view]);

  const generate = async () => {
    if (!isPublic && !name.trim()) { setError('Friend name is required.'); return; }
    if (!allowedViews.length) { setError('Choose at least one module.'); return; }
    setSaving(true); setError('');
    try {
      const result = await createProjectInvitation(token, {
        projectId: project.id, friendName: name.trim(), friendEmail: email.trim() || undefined,
        permissionLevel: permission, allowedViews, isPublic,
        expiresInDays: isPublic ? Number(publicValidity) : 7,
      });
      setLink(result.url);
      onCreated(result.invitation);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not create the invitation link.'); }
    finally { setSaving(false); }
  };

  const copy = async () => {
    if (!link) return;
    try { await Clipboard.setStringAsync(link); } catch { setError('Could not copy the link.'); }
  };

  const fieldStyle = [styles.input, { backgroundColor: colors.inset, borderColor: colors.border, color: colors.text }];
  return <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
    <View style={styles.modalBackdrop}><KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.modalKeyboard}>
      <View style={[styles.modalSheet, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <View style={[styles.header, styles.modalHeader, { borderBottomColor: colors.border }]}>
          <View style={styles.flex}><Text accessibilityRole="header" style={[typography.tile, { color: colors.cardText }]}>Invite to Project</Text>
            <Text style={[typography.subtitle, { color: colors.muted }]}>{project.name}</Text></View>
          <Pressable accessibilityRole="button" onPress={onClose} style={styles.iconButton}><Text style={[styles.buttonText, { color: colors.muted }]}>×</Text></Pressable>
        </View>
        <ScrollView contentContainerStyle={styles.form} keyboardShouldPersistTaps="handled">
          <View style={styles.chips}>
            <Pressable accessibilityRole="button" accessibilityState={{ selected: !isPublic }} onPress={() => setIsPublic(false)} style={[styles.chip, { backgroundColor: !isPublic ? `${colors.accent}18` : colors.inset, borderColor: !isPublic ? colors.accent : colors.border }]}>
              <Text style={[styles.meta, { color: !isPublic ? colors.accent : colors.text }]}>Personal invite</Text>
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityState={{ selected: isPublic }} onPress={() => setIsPublic(true)} style={[styles.chip, { backgroundColor: isPublic ? `${colors.accent}18` : colors.inset, borderColor: isPublic ? colors.accent : colors.border }]}>
              <Text style={[styles.meta, { color: isPublic ? colors.accent : colors.text }]}>Public link</Text>
            </Pressable>
          </View>
          {!isPublic && <>
            <TextInput accessibilityLabel="Friend name" value={name} onChangeText={setName} placeholder="Friend name" placeholderTextColor={colors.muted} style={fieldStyle} />
            <TextInput accessibilityLabel="Friend email" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" placeholder="Email (optional)" placeholderTextColor={colors.muted} style={fieldStyle} />
          </>}
          <Text style={[styles.label, { color: colors.muted }]}>Permission level</Text>
          <View style={styles.chips}>{permissionOptions.map(option => <Pressable key={option} accessibilityRole="button" accessibilityState={{ selected: permission === option }} onPress={() => setPermission(option)}
            style={[styles.chip, { backgroundColor: permission === option ? `${colors.accent}18` : colors.inset, borderColor: permission === option ? colors.accent : colors.border }]}>
            <Text style={[styles.meta, { color: permission === option ? colors.accent : colors.text }]}>{option === 'edit_no_delete' ? 'Can edit' : option === 'full' ? 'Full access' : 'Read only'}</Text>
          </Pressable>)}</View>
          <Text style={[styles.label, { color: colors.muted }]}>Visible modules</Text>
          <View style={styles.chips}>{views.map(view => <Pressable key={view.id} accessibilityRole="checkbox" accessibilityState={{ checked: allowedViews.includes(view.id) }} onPress={() => toggleView(view.id)}
            style={[styles.chip, { backgroundColor: allowedViews.includes(view.id) ? `${colors.accent}18` : colors.inset, borderColor: allowedViews.includes(view.id) ? colors.accent : colors.border }]}>
            <Text style={[styles.meta, { color: allowedViews.includes(view.id) ? colors.accent : colors.text }]}>{allowedViews.includes(view.id) ? '✓ ' : ''}{view.label}</Text>
          </Pressable>)}</View>
          {isPublic ? (
            <View style={styles.subsection}>
              <Text style={[styles.label, { color: colors.muted }]}>Link validity</Text>
              <View style={styles.chips}>
                {(['7', '30', '90'] as const).map(days => {
                  const selected = publicValidity === days;
                  return <Pressable key={days} accessibilityRole="button" accessibilityState={{ selected }}
                    onPress={() => setPublicValidity(days)}
                    style={[styles.chip, { backgroundColor: selected ? `${colors.accent}18` : colors.inset,
                      borderColor: selected ? colors.accent : colors.border }]}>
                    <Text style={[styles.meta, { color: selected ? colors.accent : colors.text }]}>{days} Days</Text>
                  </Pressable>;
                })}
              </View>
            </View>
          ) : null}
          {!!link && <View style={[styles.linkBox, { backgroundColor: colors.inset, borderColor: colors.border }]}>
            <Text selectable style={[typography.subtitle, { color: colors.text }]}>{link}</Text>
            <Pressable accessibilityRole="button" onPress={() => void copy()} style={[styles.action, { backgroundColor: colors.accent }]}><Text style={styles.primaryText}>Copy link</Text></Pressable>
            <Text style={[styles.meta, { color: colors.muted }]}>Invitation links expire. Revocation is not available in the existing invitation API.</Text>
          </View>}
          {!!error && <Text accessibilityRole="alert" style={[typography.subtitle, { color: colors.accent }]}>{error}</Text>}
        </ScrollView>
        <View style={[styles.header, styles.footer, { borderTopColor: colors.border }]}>
          <Pressable accessibilityRole="button" onPress={onClose} style={[styles.action, { backgroundColor: colors.inset, borderColor: colors.border }]}><Text style={[styles.buttonText, { color: colors.text }]}>{link ? 'Done' : 'Cancel'}</Text></Pressable>
          {!link && <Pressable accessibilityRole="button" disabled={saving} onPress={() => void generate()} style={[styles.action, { backgroundColor: colors.accent, opacity: saving ? 0.6 : 1 }]}>
            {saving ? <ActivityIndicator color="#fff" size="small" /> : <Text style={styles.primaryText}>Create link</Text>}
          </Pressable>}
        </View>
      </View>
    </KeyboardAvoidingView></View>
  </Modal>;
}

const styles = StyleSheet.create({
  card: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.tile, padding: spacing.compact, gap: spacing.sm },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  flex: { flex: 1, minWidth: 0 },
  subsection: { gap: spacing.sm, paddingTop: spacing.xs },
  person: { padding: spacing.sm, borderWidth: 1, borderRadius: radius.badge, gap: spacing.sm },
  label: { fontSize: 12, fontWeight: '700' },
  meta: { fontSize: 11, lineHeight: 16 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  chip: { minHeight: 36, justifyContent: 'center', paddingHorizontal: spacing.sm, borderWidth: 1, borderRadius: radius.badge },
  smallButton: { minHeight: size.target, paddingHorizontal: spacing.xs, alignItems: 'center', justifyContent: 'center' },
  iconButton: { width: size.target, height: size.target, alignItems: 'center', justifyContent: 'center' },
  buttonText: { fontSize: 12, fontWeight: '600' },
  primaryButton: { minHeight: size.target, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.md, borderRadius: radius.badge },
  primaryText: { color: '#fff', fontSize: 12, fontWeight: '700' },
  modalBackdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: '#0000008C' },
  modalKeyboard: { width: '100%', maxHeight: '96%' },
  modalSheet: { width: '100%', maxWidth: 720, alignSelf: 'center', maxHeight: '100%', borderTopLeftRadius: 24, borderTopRightRadius: 24, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  modalHeader: { paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderBottomWidth: StyleSheet.hairlineWidth },
  form: { padding: spacing.md, gap: spacing.sm },
  input: { minHeight: size.target, paddingHorizontal: spacing.sm, paddingVertical: spacing.xs, borderWidth: 1, borderRadius: radius.badge, fontSize: 14 },
  action: { minHeight: size.target, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.sm, borderWidth: 1, borderRadius: radius.badge },
  footer: { justifyContent: 'flex-end', padding: spacing.sm, borderTopWidth: StyleSheet.hairlineWidth },
  linkBox: { borderWidth: 1, borderRadius: radius.badge, padding: spacing.sm, gap: spacing.sm },
});
