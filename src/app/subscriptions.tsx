import { useCallback, useEffect, useRef, useState, type ComponentProps } from 'react';
import { DateTimePicker } from '@expo/ui/community/datetime-picker';
import { Redirect, router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import {
  AccessibilityInfo, ActivityIndicator, FlatList, KeyboardAvoidingView, Modal, Platform,
  Pressable, ScrollView, StyleSheet, Text, TextInput, View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AuthBackground } from '@/components/auth-background';
import { CategoryFilters } from '@/components/category-filters';
import { FormFooterAction } from '@/components/form-footer-action';
import { InnerBackButton } from '@/components/inner-back-button';
import { TimeLeftButton } from '@/components/time-left-button';
import { getDueDateCountdown } from '@/lib/expenses';
import { deleteSubscription, loadSubscriptions, renewsWithinThreeDays, saveSubscription, subscriptionDate, type Subscription } from '@/lib/subscriptions';
import { useAppearance } from '@/providers/appearance-provider';
import { useAuth } from '@/providers/auth-provider';
import { brand, dashboard, darkMaterial, libraryPalettes, lightColors, type LibraryColors } from '@/theme/colors';
import { getProjectPreviewCardSurfaces } from '@/theme/project-preview-card';

type SubscriptionForm = { name: string; amount: string; purchaseDate: string; renewalDate: string };
type DateField = 'purchaseDate' | 'renewalDate';

const amountFormat = new Intl.NumberFormat('en-PK', {
  minimumFractionDigits: 0, maximumFractionDigits: 2,
});
const dateFormat = new Intl.DateTimeFormat('en-PK', { day: 'numeric', month: 'short', year: 'numeric' });
const { spacing, radius, size, typography } = dashboard;

export default function Subscriptions() {
  const { session } = useAuth();
  if (!session) return <Redirect href="/login" />;
  return <SubscriptionList key={session.user.id} token={session.token} />;
}

function SubscriptionList({ token }: { token: string }) {
  const { appearance } = useAppearance();
  const colors = libraryPalettes[appearance];
  const insets = useSafeAreaInsets();
  const [library, setLibrary] = useState<Subscription[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [filter, setFilter] = useState<string | null>(null);
  const [calculatedAt, setCalculatedAt] = useState<Map<string, Date>>(() => new Map());
  const [formOpen, setFormOpen] = useState(false);
  const [editingSubscription, setEditingSubscription] = useState<Subscription | null>(null);
  const [draft, setDraft] = useState<SubscriptionForm>({ name: '', amount: '', purchaseDate: '', renewalDate: '' });
  const [formError, setFormError] = useState('');
  const [focusedField, setFocusedField] = useState<keyof SubscriptionForm | null>(null);
  const [savingSubscription, setSavingSubscription] = useState(false);
  const [activeDatePicker, setActiveDatePicker] = useState<DateField | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Subscription | null>(null);
  const [deleteError, setDeleteError] = useState('');
  const [deletingSubscription, setDeletingSubscription] = useState(false);
  const request = useRef<AbortController | null>(null);
  const saveRequest = useRef<AbortController | null>(null);
  const deleteRequest = useRef<AbortController | null>(null);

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
      const result = await loadSubscriptions(token, controller.signal);
      if (request.current === controller) setLibrary(result);
    } catch (cause) {
      if (request.current === controller) {
        setError(cause instanceof Error && !(cause instanceof TypeError) && !(cause instanceof SyntaxError)
          ? cause.message : 'Could not load subscriptions. Check your connection and try again.');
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
    const initialLoad = setTimeout(() => void refresh(), 0);
    return () => {
      clearTimeout(initialLoad);
      const controllers = [request.current, saveRequest.current, deleteRequest.current];
      request.current = null;
      saveRequest.current = null;
      deleteRequest.current = null;
      controllers.forEach(controller => controller?.abort());
    };
  }, [refresh]);

  const today = new Date();
  const dueSoon = (library ?? []).filter(item => renewsWithinThreeDays(item.renewalDate, today));
  const visible = [...(filter === 'reminder' ? dueSoon : library ?? [])]
    .sort((a, b) => a.renewalDate.localeCompare(b.renewalDate));
  const monthlyTotal = (library ?? []).reduce((total, entry) => total + entry.amount, 0);
  const surface = { backgroundColor: colors.surface, borderColor: colors.border };
  const inset = { backgroundColor: colors.inset, borderColor: colors.border };
  const previewCardSurfaces = getProjectPreviewCardSurfaces(colors, appearance);
  const muted = { color: colors.muted };
  const warning = appearance === 'dark' ? '#F4CA82' : lightColors.warning;
  const success = appearance === 'dark' ? colors.accent : brand.olive;
  const danger = appearance === 'dark' ? '#DDA1A9' : lightColors.danger;
  const inputSurface = { backgroundColor: colors.inset, borderColor: colors.border };
  const formText = { color: colors.text };

  function openAdd() {
    const start = new Date();
    setEditingSubscription(null);
    setDraft({
      name: '',
      amount: '',
      purchaseDate: dateInputValue(start),
      renewalDate: dateInputValue(addDays(start, 30)),
    });
    setFormError('');
    setFocusedField(null);
    setActiveDatePicker(null);
    setFormOpen(true);
  }

  function openEdit(item: Subscription) {
    setEditingSubscription(item);
    setDraft({
      name: item.name,
      amount: String(item.amount),
      purchaseDate: item.purchaseDate,
      renewalDate: item.renewalDate,
    });
    setFormError('');
    setFocusedField(null);
    setActiveDatePicker(null);
    setFormOpen(true);
  }

  function closeForm() {
    if (savingSubscription) return;
    setFormOpen(false);
    setEditingSubscription(null);
    setFormError('');
    setActiveDatePicker(null);
  }

  function updateDate(field: DateField, dateValue: string) {
    setDraft(current => field === 'purchaseDate'
      ? {
          ...current,
          purchaseDate: dateValue,
          renewalDate: isValidDateInput(dateValue)
            ? dateInputValue(addOneMonth(parseLocalDate(dateValue)))
            : current.renewalDate,
        }
      : { ...current, renewalDate: dateValue });
  }

  async function saveDraft() {
    if (savingSubscription) return;
    const name = draft.name.trim();
    if (!name) {
      setFormError('Enter a service name.');
      return;
    }
    if (!draft.amount.trim()) {
      setFormError('Enter the monthly cost.');
      return;
    }
    const amount = Number(draft.amount);
    if (!Number.isFinite(amount) || amount < 0) {
      setFormError('Enter a valid monthly cost of zero or more.');
      return;
    }
    if (!isValidDateInput(draft.purchaseDate)) {
      setFormError('Choose a valid start date.');
      return;
    }
    if (!isValidDateInput(draft.renewalDate)) {
      setFormError('Choose a valid renewal date.');
      return;
    }

    const existing = editingSubscription;
    const controller = new AbortController();
    saveRequest.current = controller;
    const timeout = setTimeout(() => controller.abort(), 15000);
    setSavingSubscription(true);
    setFormError('');
    try {
      const saved = await saveSubscription(token, {
        ...(existing ? { id: existing.id } : {}),
        name,
        amount,
        purchaseDate: draft.purchaseDate,
        renewalDate: draft.renewalDate,
      }, controller.signal);
      if (saveRequest.current !== controller) return;
      setLibrary(current => existing
        ? (current ?? []).map(item => item.id === existing.id ? saved : item)
        : [saved, ...(current ?? [])]);
      setFormOpen(false);
      setEditingSubscription(null);
      setStatus(existing ? 'Subscription updated.' : 'Subscription added.');
      if (Platform.OS !== 'web') AccessibilityInfo.announceForAccessibility(existing ? 'Subscription updated' : 'Subscription added');
      void refresh();
    } catch (cause) {
      if (saveRequest.current !== controller) return;
      if (controller.signal.aborted) {
        setFormError('Saving timed out. Please try again.');
      } else if (cause instanceof TypeError) {
        setFormError('Cannot reach the server. Check your connection and try again.');
      } else {
        setFormError(cause instanceof Error ? cause.message : 'Could not save the subscription. Please try again.');
      }
    } finally {
      clearTimeout(timeout);
      if (saveRequest.current === controller) {
        saveRequest.current = null;
        setSavingSubscription(false);
      }
    }
  }

  function openDelete(item: Subscription) {
    setDeleteTarget(item);
    setDeleteError('');
  }

  function closeDelete() {
    if (deletingSubscription) return;
    setDeleteTarget(null);
    setDeleteError('');
  }

  async function confirmDelete() {
    if (!deleteTarget || deletingSubscription) return;
    const target = deleteTarget;
    const controller = new AbortController();
    deleteRequest.current = controller;
    const timeout = setTimeout(() => controller.abort(), 15000);
    setDeletingSubscription(true);
    setDeleteError('');
    try {
      await deleteSubscription(token, target.id, controller.signal);
      if (deleteRequest.current !== controller) return;
      setLibrary(current => current ? current.filter(item => item.id !== target.id) : current);
      setCalculatedAt(current => {
        const next = new Map(current);
        next.delete(target.id);
        return next;
      });
      setDeleteTarget(null);
      setStatus('Subscription deleted.');
      if (Platform.OS !== 'web') AccessibilityInfo.announceForAccessibility('Subscription deleted');
      void refresh();
    } catch (cause) {
      if (deleteRequest.current !== controller) return;
      if (controller.signal.aborted) {
        setDeleteError('Deleting timed out. Please try again.');
      } else if (cause instanceof TypeError) {
        setDeleteError('Cannot reach the server. Check your connection and try again.');
      } else {
        setDeleteError(cause instanceof Error ? cause.message : 'Could not delete the subscription. Please try again.');
      }
    } finally {
      clearTimeout(timeout);
      if (deleteRequest.current === controller) {
        deleteRequest.current = null;
        setDeletingSubscription(false);
      }
    }
  }

  return (
    <>
      <FlatList
        data={visible}
        keyExtractor={item => item.id}
        refreshing={loading && library !== null}
        onRefresh={refresh}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[styles.content, {
          paddingTop: insets.top + spacing.compact, paddingBottom: insets.bottom + spacing.lg,
          paddingLeft: insets.left + spacing.md, paddingRight: insets.right + spacing.md,
        }]}
        ListHeaderComponent={
          <View style={styles.group}>
            <InnerBackButton label="Back to Home" appearance={appearance}
              onPress={() => router.canGoBack() ? router.back() : router.replace('/welcome')} />
            <View style={styles.headingRow}>
              <View style={styles.heading}>
                <Text accessibilityRole="header" style={[typography.hero, { color: colors.heading }]}>Subscriptions</Text>
                {library && <Text style={[styles.badge, inset, muted]} accessibilityLabel={`${library.length} saved subscriptions`}>
                  {library.length}
                </Text>}
              </View>
              <AddSubscriptionButton colors={colors} onPress={openAdd} />
            </View>
            {library && (
              <>
                <View style={[styles.summary, inset]}>
                  <Text style={[typography.subtitle, muted]}>Monthly total</Text>
                  <Text style={[styles.total, { color: success }]}>
                    {`PKR ${amountFormat.format(monthlyTotal)}`}
                    <Text style={[styles.actionLabel, muted]}> /mo</Text>
                  </Text>
                </View>
                <View style={styles.controls}>
                  <View style={styles.filters}>
                    <CategoryFilters appearance={appearance} selected={filter}
                      onSelect={setFilter} countNoun="subscription" options={[
                        { id: null, label: 'All', count: library.length },
                        { id: 'reminder', label: 'Due ≤ 3d', count: dueSoon.length },
                      ]} />
                  </View>
                  {library.length > 0 && (
                    <TimeLeftButton label="Time Left" accessibilityLabel="Calculate time left for all subscriptions"
                      tint={success} backgroundColor={colors.actionSurface}
                      onPress={() => {
                        const now = new Date();
                        setCalculatedAt(new Map(library.map(item => [item.id, now])));
                      }} />
                  )}
                </View>
              </>
            )}
            {!!error && (
              <View style={styles.group}>
                <Text accessibilityRole="alert" style={[typography.subtitle, { color: colors.text }]}>{error}</Text>
                <Pressable accessibilityRole="button" onPress={() => void refresh()} style={[styles.retry, surface]}>
                  <Text style={[styles.actionLabel, { color: colors.text }]}>Try again</Text>
                </Pressable>
              </View>
            )}
            {!!status && <Text accessibilityLiveRegion="polite" style={[typography.subtitle, muted]}>{status}</Text>}
          </View>
        }
        ListEmptyComponent={loading && !library
          ? <ActivityIndicator accessibilityLabel="Loading subscriptions" color={colors.accent} />
          : library && !error
            ? <View style={[styles.emptyCard, surface]}>
                <Text style={[typography.subtitle, muted]}>
                  {library.length ? 'No renewals due soon.' : 'No subscriptions saved yet.'}
                </Text>
                {!library.length && <FormAction label="Add Subscription" colors={colors} onPress={openAdd} primary />}
              </View>
            : undefined}
        renderItem={({ item }) => {
          const timestamp = calculatedAt.get(item.id);
          const countdown = timestamp ? getDueDateCountdown(item.renewalDate, timestamp, 'subscription') : undefined;
          const timerColor = countdown ? countdown.overdue ? danger : warning : success;
          return (
            <View style={[styles.card, previewCardSurfaces.outer]}>
              <View style={styles.cardHeader}>
                <View style={[styles.monogram, { backgroundColor: colors.actionSurface, borderColor: colors.border }]}>
                  <Text style={[styles.monogramText, { color: colors.accent }]}>
                    {item.name.slice(0, 2).toUpperCase()}
                  </Text>
                </View>
                <View style={styles.cardTitleGroup}>
                  <Text style={[typography.tile, { color: colors.cardText }]}>{item.name}</Text>
                  <Text style={[styles.cardMeta, muted]}>
                    {`Renews ${dateFormat.format(subscriptionDate(item.renewalDate))} · Started ${dateFormat.format(subscriptionDate(item.purchaseDate))}`}
                  </Text>
                </View>
                <View style={styles.cardActions}>
                  <SubscriptionIconAction colors={colors} label={`Edit ${item.name}`} hint="Opens the subscription editor."
                    name={{ ios: 'pencil', android: 'edit', web: 'edit' }} onPress={() => openEdit(item)} />
                  <SubscriptionIconAction colors={colors} label={`Delete ${item.name}`} hint="Asks for confirmation before deleting this subscription."
                    name={{ ios: 'trash', android: 'delete', web: 'delete' }} onPress={() => openDelete(item)} />
                </View>
              </View>
              <View style={[styles.subscriptionDetails, previewCardSurfaces.inner]}>
                <View style={styles.detail}>
                  <Text style={[styles.detailLabel, muted]}>MONTHLY COST</Text>
                  <Text style={[typography.tile, { color: colors.text }]}>{`PKR ${amountFormat.format(item.amount)}`}</Text>
                </View>
                <View style={styles.detail}>
                  <Text style={[styles.detailLabel, muted]}>RENEWS</Text>
                  <Text style={[typography.subtitle, { color: colors.text }]}>{dateFormat.format(subscriptionDate(item.renewalDate))}</Text>
                  <TimeLeftButton label={countdown?.text ?? 'Time left'} tint={timerColor}
                    backgroundColor={countdown ? `${timerColor}16` : colors.actionSurface}
                    accessibilityLabel={countdown ? `${countdown.text}. Refresh time left for ${item.name}` : `Calculate time left for ${item.name}`}
                    onPress={() => {
                      const now = new Date();
                      setCalculatedAt(previous => new Map(previous).set(item.id, now));
                    }} />
                </View>
              </View>
            </View>
          );
        }}
      />

      <Modal visible={formOpen} onRequestClose={closeForm} animationType="none">
        <AuthBackground>
          <KeyboardAvoidingView style={styles.modalScreen} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
            <ScrollView
              accessibilityViewIsModal
              onAccessibilityEscape={closeForm}
              contentInsetAdjustmentBehavior="automatic"
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={[styles.content, {
                paddingTop: insets.top + spacing.compact, paddingBottom: insets.bottom + spacing.lg,
                paddingLeft: insets.left + spacing.md, paddingRight: insets.right + spacing.md,
              }]}
            >
              <InnerBackButton label={editingSubscription ? 'Cancel subscription edit' : 'Cancel new subscription'}
                appearance={appearance} onPress={closeForm} />
              <Text accessibilityRole="header" style={[typography.projects, { color: colors.heading }]}>
                {editingSubscription ? 'Edit Subscription' : 'Add Subscription'}
              </Text>
              <View style={[styles.form, surface]}>
                <View style={styles.formField}>
                  <Text style={[styles.formLabel, muted]}>Service Name <Text style={{ color: danger }}>*</Text></Text>
                  <TextInput accessibilityLabel="Service name" placeholder="e.g. Qwen Plus, ChatGPT, Netflix"
                    placeholderTextColor={colors.muted} value={draft.name}
                    onChangeText={name => setDraft(current => ({ ...current, name }))}
                    onFocus={() => setFocusedField('name')} onBlur={() => setFocusedField(null)}
                    editable={!savingSubscription} autoCapitalize="words" underlineColorAndroid="transparent"
                    style={[styles.formInput, inputSurface, formText, { borderColor: focusedField === 'name' ? colors.accent : colors.border }]} />
                </View>
                <View style={styles.formField}>
                  <Text style={[styles.formLabel, muted]}>Monthly Cost (PKR) <Text style={{ color: danger }}>*</Text></Text>
                  <TextInput accessibilityLabel="Monthly cost in Pakistani rupees" placeholder="1500"
                    placeholderTextColor={colors.muted} value={draft.amount}
                    onChangeText={amount => setDraft(current => ({ ...current, amount }))}
                    onFocus={() => setFocusedField('amount')} onBlur={() => setFocusedField(null)}
                    editable={!savingSubscription} keyboardType="decimal-pad" underlineColorAndroid="transparent"
                    style={[styles.formInput, styles.amountInput, inputSurface, formText,
                      { borderColor: focusedField === 'amount' ? colors.accent : colors.border }]} />
                </View>
                {Platform.OS === 'web' ? (
                  <View style={styles.dateFieldsRow}>
                    <View style={[styles.formField, styles.dateFieldGroup]}>
                      <Text style={[styles.formLabel, muted]}>Start Date <Text style={{ color: danger }}>*</Text></Text>
                      <TextInput accessibilityLabel="Start date, year month day" placeholder="YYYY-MM-DD"
                        value={draft.purchaseDate} onChangeText={value => updateDate('purchaseDate', value)}
                        autoCapitalize="none" autoCorrect={false} style={[styles.formInput, styles.dateInput, inputSurface, formText]} />
                    </View>
                    <View style={[styles.formField, styles.dateFieldGroup]}>
                      <Text style={[styles.formLabel, muted]}>Renewal Date <Text style={{ color: danger }}>*</Text></Text>
                      <TextInput accessibilityLabel="Renewal date, year month day" placeholder="YYYY-MM-DD"
                        value={draft.renewalDate} onChangeText={value => setDraft(current => ({ ...current, renewalDate: value }))}
                        autoCapitalize="none" autoCorrect={false} style={[styles.formInput, styles.dateInput, inputSurface, formText]} />
                    </View>
                  </View>
                ) : (
                  <View style={styles.dateFieldsRow}>
                    <View style={[styles.formField, styles.dateFieldGroup]}>
                      <Text style={[styles.formLabel, muted]}>Start Date <Text style={{ color: danger }}>*</Text></Text>
                      <DateFieldButton field="purchaseDate" value={draft.purchaseDate} colors={colors}
                        isOpen={activeDatePicker === 'purchaseDate'}
                        inputSurface={inputSurface} onPress={() => setActiveDatePicker(current => current === 'purchaseDate' ? null : 'purchaseDate')} />
                    </View>
                    <View style={[styles.formField, styles.dateFieldGroup]}>
                      <Text style={[styles.formLabel, muted]}>Renewal Date <Text style={{ color: danger }}>*</Text></Text>
                      <DateFieldButton field="renewalDate" value={draft.renewalDate} colors={colors}
                        isOpen={activeDatePicker === 'renewalDate'}
                        inputSurface={inputSurface} onPress={() => setActiveDatePicker(current => current === 'renewalDate' ? null : 'renewalDate')} />
                    </View>
                  </View>
                )}
                {activeDatePicker && Platform.OS !== 'web' && (
                  <View style={[styles.datePickerPanel, inset]}>
                    <DateTimePicker
                      value={parseLocalDate(draft[activeDatePicker])}
                      mode="date"
                      display={Platform.OS === 'ios' ? 'inline' : 'default'}
                      presentation={Platform.OS === 'android' ? 'dialog' : 'inline'}
                      themeVariant={appearance}
                      accentColor={colors.accent}
                      onValueChange={(_event, value) => {
                        updateDate(activeDatePicker, dateInputValue(value));
                        if (Platform.OS === 'android') setActiveDatePicker(null);
                      }}
                      onDismiss={() => setActiveDatePicker(null)}
                    />
                    {Platform.OS === 'ios' && <FormAction label="Done" colors={colors}
                      onPress={() => setActiveDatePicker(null)} primary />}
                  </View>
                )}
                {!!formError && <Text selectable accessibilityRole="alert" accessibilityLiveRegion="polite"
                  style={[typography.subtitle, { color: danger }]}>{formError}</Text>}
                <View style={styles.formActions}>
                  <FormFooterAction label="Cancel" colors={colors} onPress={closeForm} disabled={savingSubscription} />
                  <FormFooterAction label={savingSubscription ? 'Saving…' : editingSubscription ? 'Save Changes' : 'Add Subscription'}
                    colors={colors} onPress={() => void saveDraft()} disabled={savingSubscription} />
                </View>
              </View>
            </ScrollView>
          </KeyboardAvoidingView>
        </AuthBackground>
      </Modal>

      <Modal visible={deleteTarget !== null} onRequestClose={closeDelete} animationType="none">
        <AuthBackground>
          <ScrollView
            accessibilityViewIsModal
            onAccessibilityEscape={closeDelete}
            contentInsetAdjustmentBehavior="automatic"
            contentContainerStyle={[styles.content, {
              paddingTop: insets.top + spacing.compact, paddingBottom: insets.bottom + spacing.lg,
              paddingLeft: insets.left + spacing.md, paddingRight: insets.right + spacing.md,
            }]}
          >
            <InnerBackButton label="Cancel subscription deletion" appearance={appearance} onPress={closeDelete} />
            <Text accessibilityRole="header" style={[typography.projects, { color: colors.heading }]}>Delete Subscription?</Text>
            <View style={[styles.form, surface]}>
              <Text selectable style={[typography.subtitle, formText]}>
                Delete “{deleteTarget?.name ?? 'this subscription'}”? This action cannot be undone.
              </Text>
              {!!deleteError && <Text selectable accessibilityRole="alert" accessibilityLiveRegion="polite"
                style={[typography.subtitle, { color: danger }]}>{deleteError}</Text>}
              <View style={styles.formActions}>
                <FormFooterAction label="Cancel" colors={colors} onPress={closeDelete} disabled={deletingSubscription} />
                <FormFooterAction label={deletingSubscription ? 'Deleting…' : 'Delete Subscription'} colors={colors}
                  onPress={() => void confirmDelete()} disabled={deletingSubscription} labelColor={danger} />
              </View>
            </View>
          </ScrollView>
        </AuthBackground>
      </Modal>
    </>
  );
}

function AddSubscriptionButton({ colors, onPress }: { colors: LibraryColors; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel="Add Subscription"
      accessibilityHint="Opens the new subscription form." onPress={onPress}
      style={({ pressed }) => [styles.headerAddButton, pressed && { backgroundColor: colors.menu }]}>
      <View style={styles.headerAddGlyph} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <SymbolView name={{ ios: 'plus', android: 'add', web: 'add' }} tintColor={darkMaterial.brushedGold} size={18} />
      </View>
    </Pressable>
  );
}

function DateFieldButton({ field, value, colors, isOpen, inputSurface, onPress }: {
  field: DateField;
  value: string;
  colors: LibraryColors;
  isOpen: boolean;
  inputSurface: { backgroundColor: string; borderColor: string };
  onPress: () => void;
}) {
  const date = isValidDateInput(value) ? subscriptionDate(value) : null;
  const label = field === 'purchaseDate' ? 'Start date' : 'Renewal date';
  return (
    <>
      {Platform.OS !== 'web' && (
        <Pressable accessibilityRole="button" accessibilityLabel={`${label}: ${date ? dateFormat.format(date) : 'not selected'}`}
          accessibilityHint="Opens the date picker." accessibilityState={{ expanded: isOpen }} onPress={onPress}
          style={({ pressed }) => [styles.dateButton, inputSurface, pressed && styles.pressed]}>
          <Text numberOfLines={1} style={[styles.dateButtonText, { color: date ? colors.text : colors.muted }]}>
            {date ? dateFormat.format(date) : 'Select date'}
          </Text>
          <SymbolView name={{ ios: 'calendar', android: 'calendar_month', web: 'calendar_month' }} tintColor={colors.accent} size={16} />
        </Pressable>
      )}
    </>
  );
}

function SubscriptionIconAction({ name, label, hint, colors, onPress }: {
  name: ComponentProps<typeof SymbolView>['name'];
  label: string;
  hint?: string;
  colors: LibraryColors;
  onPress: () => void;
}) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityHint={hint} onPress={onPress}
      style={({ pressed }) => [styles.cardAction, pressed && { backgroundColor: colors.menu }]}>
      <View style={[styles.actionGlyph, { backgroundColor: colors.actionSurface, borderColor: colors.border }]}
        accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <SymbolView name={name} tintColor={colors.accent} size={17} />
      </View>
    </Pressable>
  );
}

function FormAction({ label, colors, onPress, disabled = false, primary = false, destructiveColor }: {
  label: string;
  colors: LibraryColors;
  onPress: () => void;
  disabled?: boolean;
  primary?: boolean;
  destructiveColor?: string;
}) {
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled} onPress={onPress}
      style={({ pressed }) => [styles.formAction, {
        borderColor: destructiveColor ?? (primary ? colors.accent : colors.border),
        backgroundColor: destructiveColor ? colors.surface : primary ? colors.accent : pressed ? colors.menu : colors.surface,
        opacity: disabled ? 0.55 : 1,
      }]}>
      <Text style={[styles.actionLabel, { color: destructiveColor ?? (primary ? colors.background : colors.text) }]}>{label}</Text>
    </Pressable>
  );
}

function addDays(date: Date, count: number) {
  const result = new Date(date);
  result.setDate(result.getDate() + count);
  return result;
}

function addOneMonth(date: Date) {
  const result = new Date(date);
  result.setMonth(result.getMonth() + 1);
  return result;
}

function dateInputValue(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function parseLocalDate(value: string) {
  const [year, month, day] = value.split('-').map(Number);
  return new Date(year, month - 1, day, 12);
}

function isValidDateInput(value: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(year, month - 1, day);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
}

const styles = StyleSheet.create({
  content: { width: '100%', maxWidth: 720, alignSelf: 'center', gap: spacing.compact },
  modalScreen: { flex: 1 },
  group: { gap: spacing.sm },
  headingRow: { minHeight: size.target, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  heading: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm },
  badge: { alignSelf: 'flex-start', borderRadius: radius.badge, overflow: 'hidden', paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs, fontSize: 12, fontWeight: '600' },
  summary: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm,
    paddingHorizontal: spacing.compact, paddingVertical: spacing.sm, borderRadius: radius.badge, borderWidth: StyleSheet.hairlineWidth },
  total: { fontSize: 19, lineHeight: 25, fontWeight: '700', flexShrink: 1 },
  controls: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  filters: { flex: 1, minWidth: 0 },
  emptyCard: { alignItems: 'center', gap: spacing.md, padding: spacing.lg, borderRadius: radius.tile, borderWidth: StyleSheet.hairlineWidth },
  card: { padding: spacing.compact, gap: spacing.sm, borderRadius: radius.tile, borderWidth: StyleSheet.hairlineWidth },
  cardHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  monogram: { width: 40, height: 40, flexShrink: 0, alignItems: 'center', justifyContent: 'center',
    borderRadius: radius.badge, borderWidth: StyleSheet.hairlineWidth },
  monogramText: { fontSize: 12, fontWeight: '700', textTransform: 'uppercase' },
  cardTitleGroup: { flex: 1, minWidth: 0, gap: spacing.xs },
  cardMeta: { fontSize: 12, lineHeight: 17 },
  cardActions: { flexShrink: 0, flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  subscriptionDetails: { flexDirection: 'row', flexWrap: 'wrap', columnGap: spacing.md, rowGap: spacing.sm,
    padding: 14, borderRadius: 14, borderWidth: StyleSheet.hairlineWidth },
  detail: { flexGrow: 1, minWidth: '40%', gap: spacing.xs },
  detailLabel: { fontSize: 11, lineHeight: 16, fontWeight: '600', letterSpacing: 0.3 },
  retry: { alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center', paddingHorizontal: spacing.compact,
    borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.badge },
  actionLabel: { fontSize: 13, lineHeight: 18, fontWeight: '600' },
  headerAddButton: { width: size.target, height: size.target, alignItems: 'center', justifyContent: 'center', borderRadius: radius.badge },
  headerAddGlyph: { width: 34, height: 34, borderRadius: radius.badge, borderWidth: StyleSheet.hairlineWidth,
    borderColor: darkMaterial.brushedGold, backgroundColor: 'rgba(187, 165, 131, 0.16)', alignItems: 'center', justifyContent: 'center' },
  cardAction: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: radius.badge },
  actionGlyph: { width: 34, height: 34, borderRadius: radius.badge, borderWidth: StyleSheet.hairlineWidth, alignItems: 'center', justifyContent: 'center' },
  form: { padding: spacing.compact, borderRadius: radius.tile, borderWidth: StyleSheet.hairlineWidth, gap: spacing.md },
  formField: { minWidth: 0, gap: spacing.xs },
  formLabel: { fontSize: 13, lineHeight: 18, fontWeight: '600' },
  formInput: { minHeight: size.target, paddingHorizontal: spacing.compact, paddingVertical: spacing.sm, borderWidth: 1,
    borderRadius: radius.badge, fontSize: 14, lineHeight: 20 },
  amountInput: { fontFamily: Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' }) },
  dateFieldsRow: { flexDirection: 'row', gap: spacing.sm },
  dateFieldGroup: { flex: 1 },
  dateInput: { flex: 1, minWidth: 0, fontSize: 12, paddingHorizontal: spacing.sm },
  dateButton: { minHeight: size.target, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.xs,
    paddingHorizontal: spacing.sm, borderWidth: 1, borderRadius: radius.badge },
  dateButtonText: { flex: 1, minWidth: 0, fontSize: 12, lineHeight: 17 },
  datePickerPanel: { alignItems: 'flex-end', gap: spacing.sm, padding: spacing.sm, borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.badge },
  formActions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: spacing.sm, flexWrap: 'wrap',
    paddingTop: spacing.sm },
  formAction: { minHeight: 44, minWidth: 44, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.compact,
    borderWidth: 1, borderRadius: radius.badge },
  pressed: { opacity: 0.75 },
});
