import { useCallback, useEffect, useMemo, useRef, useState, type ComponentProps } from 'react';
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
import {
  addExpenseCategory, deleteExpense, getDueDateCountdown, getExpenseSchedule, loadExpenses, saveExpense,
  type Expense, type ExpenseDraft,
} from '@/lib/expenses';
import { useAppearance } from '@/providers/appearance-provider';
import { useAuth } from '@/providers/auth-provider';
import { brand, dashboard, darkMaterial, libraryPalettes, lightColors, type LibraryColors } from '@/theme/colors';
import { getProjectPreviewCardSurfaces } from '@/theme/project-preview-card';

const amountFormat = new Intl.NumberFormat('en-PK', {
  minimumFractionDigits: 0, maximumFractionDigits: 2,
});
const dateFormat = new Intl.DateTimeFormat('en-PK', { day: 'numeric', month: 'short', year: 'numeric' });
const { spacing, radius, size, typography } = dashboard;

type ExpenseFormDraft = { name: string; category: string; amount: string; dueDate: string };

export default function Expenses() {
  const { session } = useAuth();
  if (!session) return <Redirect href="/login" />;
  return <ExpenseList key={session.user.id} token={session.token} />;
}

function ExpenseList({ token }: { token: string }) {
  const { appearance } = useAppearance();
  const colors = libraryPalettes[appearance];
  const insets = useSafeAreaInsets();
  const [library, setLibrary] = useState<Expense[] | null>(null);
  const [categories, setCategories] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [filter, setFilter] = useState<string | null>(null);
  const [calculatedAt, setCalculatedAt] = useState<Map<string, Date>>(() => new Map());
  const [formOpen, setFormOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<Expense | null>(null);
  const [draft, setDraft] = useState<ExpenseFormDraft>({ name: '', category: 'anonymous', amount: '', dueDate: '' });
  const [formError, setFormError] = useState('');
  const [focusedField, setFocusedField] = useState<keyof ExpenseFormDraft | null>(null);
  const [savingExpense, setSavingExpense] = useState(false);
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [addingCategory, setAddingCategory] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [savingCategory, setSavingCategory] = useState(false);
  const [categoryError, setCategoryError] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<Expense | null>(null);
  const [deleteError, setDeleteError] = useState('');
  const [deletingExpense, setDeletingExpense] = useState(false);
  const [updatingExpenseId, setUpdatingExpenseId] = useState<string | null>(null);
  const request = useRef<AbortController | null>(null);
  const saveRequest = useRef<AbortController | null>(null);
  const categoryRequest = useRef<AbortController | null>(null);
  const deleteRequest = useRef<AbortController | null>(null);
  const paymentRequest = useRef<AbortController | null>(null);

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
      const result = await loadExpenses(token, controller.signal);
      if (request.current === controller) {
        setLibrary(result.expenses);
        setCategories(result.categories);
      }
    } catch (cause) {
      if (request.current === controller) {
        setError(cause instanceof Error && !(cause instanceof TypeError) && !(cause instanceof SyntaxError)
          ? cause.message : 'Could not load expenses. Check your connection and try again.');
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
      const controllers = [request.current, saveRequest.current, categoryRequest.current,
        deleteRequest.current, paymentRequest.current];
      request.current = null;
      saveRequest.current = null;
      categoryRequest.current = null;
      deleteRequest.current = null;
      paymentRequest.current = null;
      controllers.forEach(controller => controller?.abort());
    };
  }, [refresh]);

  const today = new Date();
  const scheduled = (library ?? []).map(item => ({ item, ...getExpenseSchedule(item, today) }));
  const dueSoon = scheduled.filter(entry => !entry.paid && entry.daysLeft <= 3);
  const overdue = dueSoon.filter(entry => entry.daysLeft < 0);
  const reminder = overdue[0] ?? dueSoon[0];
  const visible = [...(filter === 'reminder' ? dueSoon : scheduled)]
    .sort((a, b) => a.dueDate.getTime() - b.dueDate.getTime());
  const monthlyTotal = (library ?? []).reduce((total, entry) => total + entry.amount, 0);
  const categoryOptions = useMemo(() => {
    const values = new Set(['anonymous', ...categories]);
    (library ?? []).forEach(item => {
      if (item.category.trim()) values.add(item.category.trim());
    });
    return [...values];
  }, [categories, library]);
  const surface = { backgroundColor: colors.surface, borderColor: colors.border };
  const inset = { backgroundColor: colors.inset, borderColor: colors.border };
  const previewCardSurfaces = getProjectPreviewCardSurfaces(colors, appearance);
  const muted = { color: colors.muted };
  const warning = appearance === 'dark' ? '#F4CA82' : lightColors.warning;
  const success = appearance === 'dark' ? colors.accent : brand.olive;
  const danger = appearance === 'dark' ? '#DDA1A9' : lightColors.danger;
  const warningTint = appearance === 'dark' ? '#F4CA8214' : lightColors.warningSurface;
  const warningButton = appearance === 'dark' ? '#F4CA8222' : lightColors.border;
  const inputSurface = { backgroundColor: colors.inset, borderColor: colors.border };
  const formText = { color: colors.text };
  const formDate = draft.dueDate ? parseLocalDate(draft.dueDate) : new Date();

  function openAdd() {
    setEditingExpense(null);
    setDraft({ name: '', category: 'anonymous', amount: '', dueDate: dateInputValue(addDays(new Date(), 5)) });
    setFormError('');
    setFocusedField(null);
    setShowDatePicker(false);
    setAddingCategory(false);
    setNewCategoryName('');
    setCategoryError('');
    setFormOpen(true);
  }

  function openEdit(item: Expense) {
    const effectiveDate = getExpenseSchedule(item, new Date()).dueDate;
    setEditingExpense(item);
    setDraft({
      name: item.name,
      category: item.category || 'anonymous',
      amount: String(item.amount),
      dueDate: dateInputValue(effectiveDate),
    });
    setFormError('');
    setFocusedField(null);
    setShowDatePicker(false);
    setAddingCategory(false);
    setNewCategoryName('');
    setCategoryError('');
    setFormOpen(true);
  }

  function closeForm() {
    if (savingExpense || savingCategory) return;
    setFormOpen(false);
    setEditingExpense(null);
    setFormError('');
    setCategoryError('');
    setShowDatePicker(false);
    setAddingCategory(false);
  }

  async function saveDraft() {
    if (savingExpense) return;
    const name = draft.name.trim();
    if (!name) {
      setFormError('Enter an expense name.');
      return;
    }
    if (!isValidDateInput(draft.dueDate)) {
      setFormError('Choose a valid due date.');
      return;
    }
    const amount = draft.amount.trim() ? Number(draft.amount) : 0;
    if (!Number.isFinite(amount) || amount < 0) {
      setFormError('Enter a valid amount of zero or more.');
      return;
    }

    const existing = editingExpense;
    const payload: ExpenseDraft = {
      ...(existing ? { id: existing.id } : {}),
      name,
      category: draft.category.trim() || 'anonymous',
      amount,
      dueDate: draft.dueDate,
      isPaid: existing?.isPaid ?? false,
      paidMonth: existing?.paidMonth ?? null,
    };
    const controller = new AbortController();
    saveRequest.current = controller;
    const timeout = setTimeout(() => controller.abort(), 15000);
    setSavingExpense(true);
    setFormError('');

    try {
      const saved = await saveExpense(token, payload, controller.signal);
      if (saveRequest.current !== controller) return;
      setLibrary(current => existing
        ? (current ?? []).map(item => item.id === existing.id ? saved : item)
        : [saved, ...(current ?? [])]);
      setFormOpen(false);
      setEditingExpense(null);
      setStatus(existing ? 'Expense updated.' : 'Expense added.');
      if (Platform.OS !== 'web') AccessibilityInfo.announceForAccessibility(existing ? 'Expense updated' : 'Expense added');
      void refresh();
    } catch (cause) {
      if (saveRequest.current !== controller) return;
      if (controller.signal.aborted) {
        setFormError('Saving timed out. Please try again.');
      } else if (cause instanceof TypeError) {
        setFormError('Cannot reach the server. Check your connection and try again.');
      } else {
        setFormError(cause instanceof Error ? cause.message : 'Could not save the expense. Please try again.');
      }
    } finally {
      clearTimeout(timeout);
      if (saveRequest.current === controller) {
        saveRequest.current = null;
        setSavingExpense(false);
      }
    }
  }

  async function createCategory() {
    const categoryName = newCategoryName.trim();
    if (!categoryName || savingCategory) return;
    const controller = new AbortController();
    categoryRequest.current = controller;
    const timeout = setTimeout(() => controller.abort(), 15000);
    setSavingCategory(true);
    setCategoryError('');

    try {
      const nextCategories = await addExpenseCategory(token, categoryName, controller.signal);
      if (categoryRequest.current !== controller) return;
      setCategories(nextCategories);
      const selected = nextCategories.find(category => category.toLowerCase() === categoryName.toLowerCase()) ?? categoryName;
      setDraft(current => ({ ...current, category: selected }));
      setNewCategoryName('');
      setAddingCategory(false);
      setStatus('Category added.');
      if (Platform.OS !== 'web') AccessibilityInfo.announceForAccessibility('Expense category added');
    } catch (cause) {
      if (categoryRequest.current !== controller) return;
      if (controller.signal.aborted) {
        setCategoryError('Saving timed out. Please try again.');
      } else if (cause instanceof TypeError) {
        setCategoryError('Cannot reach the server. Check your connection and try again.');
      } else {
        setCategoryError(cause instanceof Error ? cause.message : 'Could not save the category. Please try again.');
      }
    } finally {
      clearTimeout(timeout);
      if (categoryRequest.current === controller) {
        categoryRequest.current = null;
        setSavingCategory(false);
      }
    }
  }

  function openDelete(item: Expense) {
    setDeleteTarget(item);
    setDeleteError('');
  }

  function closeDelete() {
    if (deletingExpense) return;
    setDeleteTarget(null);
    setDeleteError('');
  }

  async function confirmDelete() {
    if (!deleteTarget || deletingExpense) return;
    const target = deleteTarget;
    const controller = new AbortController();
    deleteRequest.current = controller;
    const timeout = setTimeout(() => controller.abort(), 15000);
    setDeletingExpense(true);
    setDeleteError('');
    try {
      await deleteExpense(token, target.id, controller.signal);
      if (deleteRequest.current !== controller) return;
      setLibrary(current => current ? current.filter(item => item.id !== target.id) : current);
      setCalculatedAt(current => {
        const next = new Map(current);
        next.delete(target.id);
        return next;
      });
      setDeleteTarget(null);
      setStatus('Expense deleted.');
      if (Platform.OS !== 'web') AccessibilityInfo.announceForAccessibility('Expense deleted');
      void refresh();
    } catch (cause) {
      if (deleteRequest.current !== controller) return;
      if (controller.signal.aborted) {
        setDeleteError('Deleting timed out. Please try again.');
      } else if (cause instanceof TypeError) {
        setDeleteError('Cannot reach the server. Check your connection and try again.');
      } else {
        setDeleteError(cause instanceof Error ? cause.message : 'Could not delete the expense. Please try again.');
      }
    } finally {
      clearTimeout(timeout);
      if (deleteRequest.current === controller) {
        deleteRequest.current = null;
        setDeletingExpense(false);
      }
    }
  }

  async function togglePaid(item: Expense, currentlyPaid: boolean) {
    if (updatingExpenseId) return;
    const controller = new AbortController();
    paymentRequest.current = controller;
    const timeout = setTimeout(() => controller.abort(), 15000);
    setUpdatingExpenseId(item.id);
    setStatus('');
    const now = new Date();
    const monthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    try {
      const saved = await saveExpense(token, {
        ...item,
        dueDate: dateInputValue(getExpenseSchedule(item, now).dueDate),
        isPaid: !currentlyPaid,
        paidMonth: currentlyPaid ? null : monthKey,
      }, controller.signal);
      if (paymentRequest.current !== controller) return;
      setLibrary(current => current ? current.map(expense => expense.id === item.id ? saved : expense) : current);
      setStatus(currentlyPaid ? 'Expense marked unpaid.' : 'Expense marked paid.');
      if (Platform.OS !== 'web') AccessibilityInfo.announceForAccessibility(currentlyPaid ? 'Expense marked unpaid' : 'Expense marked paid');
      void refresh();
    } catch (cause) {
      if (paymentRequest.current !== controller) return;
      setStatus(controller.signal.aborted ? 'Updating timed out. Please try again.'
        : cause instanceof Error && !(cause instanceof TypeError) ? cause.message
        : 'Could not update the payment status. Check your connection and try again.');
    } finally {
      clearTimeout(timeout);
      if (paymentRequest.current === controller) {
        paymentRequest.current = null;
        setUpdatingExpenseId(null);
      }
    }
  }

  return (
    <>
      <FlatList
        data={visible}
        keyExtractor={({ item }) => item.id}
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
                <Text accessibilityRole="header" style={[typography.hero, { color: colors.heading }]}>Monthly Expenses</Text>
                {library && <Text style={[styles.badge, inset, muted]} accessibilityLabel={`${library.length} saved expenses`}>
                  {library.length}
                </Text>}
              </View>
              <AddExpenseButton colors={colors} onPress={openAdd} />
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
                {reminder && (
                  <View style={[styles.summary, { backgroundColor: warningTint, borderColor: warningButton }]}>
                    <View style={styles.reminderCopy}>
                      <Text style={[styles.summaryText, { color: warning }]}>
                        {overdue.length
                          ? `${overdue.length} overdue ${overdue.length === 1 ? 'expense' : 'expenses'}`
                          : `${dueSoon.length} ${dueSoon.length === 1 ? 'expense' : 'expenses'} due soon`}
                      </Text>
                      <Text style={[typography.subtitle, { color: warning }]}>
                        {`${reminder.item.name} · PKR ${amountFormat.format(reminder.item.amount)}`}
                      </Text>
                    </View>
                    <Pressable accessibilityRole="button" accessibilityHint="Shows due and overdue expenses."
                      onPress={() => setFilter('reminder')}
                      style={({ pressed }) => [styles.timerAction, pressed && styles.pressed]}>
                      <Text style={[styles.timerPill, { color: warning, backgroundColor: appearance === 'dark' ? warningButton : lightColors.warningSurface }]}>Filter</Text>
                    </Pressable>
                  </View>
                )}
                <View style={styles.controls}>
                  <View style={styles.filters}>
                    <CategoryFilters appearance={appearance} selected={filter}
                      onSelect={setFilter} countNoun="expense" options={[
                        { id: null, label: 'All', count: library.length },
                        { id: 'reminder', label: 'Due ≤ 3d', count: dueSoon.length },
                      ]} />
                  </View>
                  {library.length > 0 && (
                    <TimeLeftButton label="Time Left" accessibilityLabel="Calculate time left for all expenses"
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
          ? <ActivityIndicator accessibilityLabel="Loading expenses" color={colors.accent} />
          : library && !error
            ? <View style={[styles.emptyCard, surface]}>
                <Text style={[typography.subtitle, muted]}>
                  {library.length ? 'No expenses due soon.' : 'No monthly expenses saved yet.'}
                </Text>
                {!library.length && <FormAction label="Add Payable" colors={colors} onPress={openAdd} primary />}
              </View>
            : undefined}
        renderItem={({ item: { item, dueDate, daysLeft, paid } }) => {
          const statusLabel = paid ? 'Paid' : daysLeft < 0 ? 'Overdue' : daysLeft <= 3 ? 'Due soon' : 'Upcoming';
          const statusColor = paid ? success : daysLeft < 0 ? danger : warning;
          const timestamp = calculatedAt.get(item.id);
          const countdown = timestamp ? getDueDateCountdown(item.dueDate, timestamp, 'expense') : undefined;
          const timerColor = countdown ? countdown.overdue ? danger : warning : success;
          const busy = updatingExpenseId === item.id;
          return (
            <View style={[styles.card, previewCardSurfaces.outer]}>
              <View style={styles.cardHeader}>
                <View style={styles.cardTitleGroup}>
                  <Text style={[typography.tile, { color: colors.cardText }]}>{item.name}</Text>
                  <View style={styles.metadata}>
                    <Text style={[styles.badge, { color: colors.muted, backgroundColor: `${colors.border}66` }]}>{item.category}</Text>
                    <Text style={[styles.badge, { color: statusColor, backgroundColor: appearance === 'dark' ? `${statusColor}16` : paid ? lightColors.oliveWash : daysLeft < 0 ? lightColors.dangerSurface : lightColors.warningSurface }]}>{statusLabel}</Text>
                  </View>
                </View>
                <View style={styles.cardActions}>
                  <ExpenseIconAction colors={colors} label={`Edit ${item.name}`} hint="Opens the expense editor."
                    name={{ ios: 'pencil', android: 'edit', web: 'edit' }} disabled={busy} onPress={() => openEdit(item)} />
                  <ExpenseIconAction colors={colors} label={`Delete ${item.name}`} hint="Asks for confirmation before deleting this expense."
                    name={{ ios: 'trash', android: 'delete', web: 'delete' }} disabled={busy} onPress={() => openDelete(item)} />
                </View>
              </View>
              <View style={[styles.expenseDetails, previewCardSurfaces.inner]}>
                <View style={styles.detail}>
                  <Text style={[styles.detailLabel, muted]}>AMOUNT</Text>
                  <Text style={[typography.tile, { color: colors.text }]}>{`PKR ${amountFormat.format(item.amount)}`}</Text>
                </View>
                <View style={styles.detail}>
                  <Text style={[styles.detailLabel, muted]}>DUE DATE</Text>
                  <Text style={[typography.subtitle, { color: colors.text }]}>{dateFormat.format(dueDate)}</Text>
                  <TimeLeftButton label={countdown?.text ?? 'Time left'} tint={timerColor}
                    backgroundColor={countdown ? `${timerColor}16` : colors.actionSurface}
                    accessibilityLabel={countdown ? `${countdown.text}. Refresh time left for ${item.name}` : `Calculate time left for ${item.name}`}
                    onPress={() => {
                      const now = new Date();
                      setCalculatedAt(previous => new Map(previous).set(item.id, now));
                    }} />
                </View>
              </View>
              <FormAction label={busy ? 'Updating…' : paid ? 'Mark Unpaid' : 'Mark Paid'} colors={colors}
                onPress={() => void togglePaid(item, paid)} disabled={busy} />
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
              <InnerBackButton label={editingExpense ? 'Cancel expense edit' : 'Cancel new expense'}
                appearance={appearance} onPress={closeForm} />
              <Text accessibilityRole="header" style={[typography.projects, { color: colors.heading }]}>
                {editingExpense ? 'Edit Payable' : 'Add Payable'}
              </Text>
              <View style={[styles.form, surface]}>
                <View style={styles.formField}>
                  <Text style={[styles.formLabel, muted]}>Expense name <Text style={{ color: danger }}>*</Text></Text>
                  <TextInput
                    accessibilityLabel="Expense name"
                    placeholder="e.g. Internet bill"
                    placeholderTextColor={colors.muted}
                    value={draft.name}
                    onChangeText={name => setDraft(current => ({ ...current, name }))}
                    onFocus={() => setFocusedField('name')}
                    onBlur={() => setFocusedField(null)}
                    editable={!savingExpense}
                    autoCapitalize="sentences"
                    underlineColorAndroid="transparent"
                    style={[styles.formInput, inputSurface, formText, { borderColor: focusedField === 'name' ? colors.focus : colors.border }]}
                  />
                </View>
                <View style={styles.formField}>
                  <Text style={[styles.formLabel, muted]}>Category</Text>
                  <View style={styles.categoryChips}>
                    {categoryOptions.map(category => {
                      const selected = draft.category === category;
                      return (
                        <Pressable key={category} accessibilityRole="button" accessibilityState={{ selected }}
                          accessibilityLabel={`Category ${category}`} onPress={() => setDraft(current => ({ ...current, category }))}
                          style={({ pressed }) => [styles.categoryChip, {
                            borderColor: selected ? colors.accent : colors.border,
                            backgroundColor: selected ? colors.actionSurface : colors.inset,
                          }, pressed && styles.pressed]}>
                          <Text style={[styles.actionLabel, { color: selected ? colors.accent : colors.text }]}>{category}</Text>
                        </Pressable>
                      );
                    })}
                    <Pressable accessibilityRole="button" accessibilityLabel="Add custom category"
                      accessibilityState={{ expanded: addingCategory }} onPress={() => {
                        setAddingCategory(current => !current);
                        setCategoryError('');
                      }} style={({ pressed }) => [styles.categoryChip, styles.customCategoryChip, {
                        borderColor: colors.border, backgroundColor: colors.actionSurface,
                      }, pressed && styles.pressed]}>
                      <SymbolView name={{ ios: 'plus', android: 'add', web: 'add' }} tintColor={colors.accent} size={15} />
                      <Text style={[styles.actionLabel, { color: colors.accent }]}>Custom</Text>
                    </Pressable>
                  </View>
                  {addingCategory && (
                    <View style={styles.customCategoryForm}>
                      <TextInput accessibilityLabel="New category name" placeholder="Category name"
                        placeholderTextColor={colors.muted} value={newCategoryName} onChangeText={setNewCategoryName}
                        editable={!savingCategory} autoCapitalize="words" returnKeyType="done"
                        onSubmitEditing={() => void createCategory()}
                        style={[styles.formInput, inputSurface, formText]} />
                      <FormAction label={savingCategory ? 'Saving…' : 'Add Category'} colors={colors}
                        onPress={() => void createCategory()} disabled={savingCategory || !newCategoryName.trim()} primary />
                    </View>
                  )}
                  {!!categoryError && <Text accessibilityRole="alert" style={[typography.subtitle, { color: danger }]}>{categoryError}</Text>}
                </View>
                <View style={styles.formField}>
                  <Text style={[styles.formLabel, muted]}>Amount (PKR)</Text>
                  <TextInput
                    accessibilityLabel="Amount in Pakistani rupees"
                    placeholder="2500"
                    placeholderTextColor={colors.muted}
                    value={draft.amount}
                    onChangeText={amount => setDraft(current => ({ ...current, amount }))}
                    onFocus={() => setFocusedField('amount')}
                    onBlur={() => setFocusedField(null)}
                    editable={!savingExpense}
                    keyboardType="decimal-pad"
                    underlineColorAndroid="transparent"
                    style={[styles.formInput, inputSurface, formText, { borderColor: focusedField === 'amount' ? colors.focus : colors.border }]}
                  />
                </View>
                <View style={styles.formField}>
                  <Text style={[styles.formLabel, muted]}>Due Date <Text style={{ color: danger }}>*</Text></Text>
                  {Platform.OS === 'web' ? (
                    <TextInput accessibilityLabel="Due date, year month day" placeholder="YYYY-MM-DD"
                      placeholderTextColor={colors.muted} value={draft.dueDate}
                      onChangeText={dueDate => setDraft(current => ({ ...current, dueDate }))}
                      keyboardType="numbers-and-punctuation" autoCapitalize="none" autoCorrect={false}
                      style={[styles.formInput, inputSurface, formText]} />
                  ) : (
                    <>
                      <Pressable accessibilityRole="button" accessibilityLabel={`Due date: ${draft.dueDate || 'not selected'}`}
                        accessibilityHint="Opens the date picker." accessibilityState={{ expanded: showDatePicker }}
                        onPress={() => setShowDatePicker(value => !value)}
                        style={({ pressed }) => [styles.dateField, inputSurface, pressed && styles.pressed]}>
                        <Text style={[typography.subtitle, { color: draft.dueDate ? colors.text : colors.muted }]}>
                          {draft.dueDate ? dateFormat.format(formDate) : 'Select due date'}
                        </Text>
                        <SymbolView name={{ ios: 'calendar', android: 'calendar_month', web: 'calendar_month' }} tintColor={colors.accent} size={18} />
                      </Pressable>
                      {showDatePicker && (
                        <View style={[styles.datePickerPanel, inset]}>
                          <DateTimePicker
                            value={formDate}
                            mode="date"
                            display={Platform.OS === 'ios' ? 'inline' : 'default'}
                            presentation={Platform.OS === 'android' ? 'dialog' : 'inline'}
                            themeVariant={appearance}
                            accentColor={colors.accent}
                            onValueChange={(_event, value) => {
                              setDraft(current => ({ ...current, dueDate: dateInputValue(value) }));
                              if (Platform.OS === 'android') setShowDatePicker(false);
                            }}
                            onDismiss={() => setShowDatePicker(false)}
                          />
                          {Platform.OS === 'ios' && <FormAction label="Done" colors={colors} onPress={() => setShowDatePicker(false)} primary />}
                        </View>
                      )}
                    </>
                  )}
                </View>
                {!!formError && <Text selectable accessibilityRole="alert" accessibilityLiveRegion="polite"
                  style={[typography.subtitle, { color: danger }]}>{formError}</Text>}
                <View style={styles.formActions}>
                  <FormFooterAction label="Cancel" colors={colors} onPress={closeForm} disabled={savingExpense || savingCategory} />
                  <FormFooterAction label={savingExpense ? 'Saving…' : editingExpense ? 'Save Changes' : 'Add Payable'}
                    colors={colors} onPress={() => void saveDraft()} disabled={savingExpense || savingCategory} />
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
            <InnerBackButton label="Cancel expense deletion" appearance={appearance} onPress={closeDelete} />
            <Text accessibilityRole="header" style={[typography.projects, { color: colors.heading }]}>Delete Payable?</Text>
            <View style={[styles.form, surface]}>
              <Text selectable style={[typography.subtitle, formText]}>
                Delete “{deleteTarget?.name ?? 'this expense'}”? This action cannot be undone.
              </Text>
              {!!deleteError && <Text selectable accessibilityRole="alert" accessibilityLiveRegion="polite"
                style={[typography.subtitle, { color: danger }]}>{deleteError}</Text>}
              <View style={styles.formActions}>
                <FormFooterAction label="Cancel" colors={colors} onPress={closeDelete} disabled={deletingExpense} />
                <FormFooterAction label={deletingExpense ? 'Deleting…' : 'Delete Payable'} colors={colors}
                  onPress={() => void confirmDelete()} disabled={deletingExpense} labelColor={danger} />
              </View>
            </View>
          </ScrollView>
        </AuthBackground>
      </Modal>
    </>
  );
}

function AddExpenseButton({ colors, onPress }: { colors: LibraryColors; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel="Add Payable"
      accessibilityHint="Opens the new expense form." onPress={onPress}
      style={({ pressed }) => [styles.headerAddButton, pressed && { backgroundColor: colors.menu }]}>
      <View style={styles.headerAddGlyph} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <SymbolView name={{ ios: 'plus', android: 'add', web: 'add' }} tintColor={darkMaterial.brushedGold} size={18} />
      </View>
    </Pressable>
  );
}

function ExpenseIconAction({ name, label, hint, colors, disabled = false, onPress }: {
  name: ComponentProps<typeof SymbolView>['name'];
  label: string;
  hint?: string;
  colors: LibraryColors;
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityHint={hint}
      accessibilityState={{ disabled }} disabled={disabled} onPress={onPress}
      style={({ pressed }) => [styles.cardAction, disabled && styles.disabled, pressed && !disabled && { backgroundColor: colors.menu }]}>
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
  summary: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm,
    paddingHorizontal: spacing.compact, paddingVertical: spacing.sm, borderRadius: radius.badge, borderWidth: StyleSheet.hairlineWidth },
  total: { fontSize: 19, lineHeight: 25, fontWeight: '700', flexShrink: 1 },
  reminderCopy: { flex: 1, gap: spacing.xs },
  summaryText: { fontSize: 13, lineHeight: 18, fontWeight: '600' },
  controls: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  filters: { flex: 1, minWidth: 0 },
  emptyCard: { alignItems: 'center', gap: spacing.md, padding: spacing.lg, borderRadius: radius.tile, borderWidth: StyleSheet.hairlineWidth },
  card: { padding: spacing.compact, gap: spacing.sm, borderRadius: radius.tile, borderWidth: StyleSheet.hairlineWidth },
  cardHeader: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.xs },
  cardTitleGroup: { flex: 1, minWidth: 0, gap: spacing.sm },
  cardActions: { flexShrink: 0, flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  metadata: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm },
  badge: { alignSelf: 'flex-start', borderRadius: radius.badge, overflow: 'hidden', paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs, fontSize: 12, fontWeight: '600' },
  expenseDetails: { flexDirection: 'row', flexWrap: 'wrap', columnGap: spacing.md, rowGap: spacing.sm,
    padding: 14,
    borderRadius: 14, borderWidth: StyleSheet.hairlineWidth },
  detail: { flexGrow: 1, minWidth: '40%', gap: spacing.xs },
  detailLabel: { fontSize: 11, lineHeight: 16, fontWeight: '600', letterSpacing: 0.3 },
  retry: { alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center', paddingHorizontal: spacing.compact,
    borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.badge },
  actionLabel: { fontSize: 13, lineHeight: 18, fontWeight: '600' },
  timerAction: { minHeight: 44, minWidth: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  timerPill: { paddingHorizontal: spacing.sm, paddingVertical: spacing.xs, borderRadius: radius.badge,
    overflow: 'hidden', fontSize: 12, lineHeight: 18, fontWeight: '600', textAlign: 'center' },
  headerAddButton: { width: size.target, height: size.target, alignItems: 'center', justifyContent: 'center', borderRadius: radius.badge },
  headerAddGlyph: { width: 34, height: 34, borderRadius: radius.badge, borderWidth: StyleSheet.hairlineWidth,
    borderColor: darkMaterial.brushedGold, backgroundColor: 'rgba(187, 165, 131, 0.16)', alignItems: 'center', justifyContent: 'center' },
  cardAction: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: radius.badge },
  actionGlyph: { width: 34, height: 34, borderRadius: radius.badge, borderWidth: StyleSheet.hairlineWidth, alignItems: 'center', justifyContent: 'center' },
  form: { padding: spacing.compact, borderRadius: radius.tile, borderWidth: StyleSheet.hairlineWidth, gap: spacing.md },
  formField: { gap: spacing.xs },
  formLabel: { fontSize: 13, lineHeight: 18, fontWeight: '600' },
  formInput: { minHeight: size.target, paddingHorizontal: spacing.compact, paddingVertical: spacing.sm, borderWidth: 1,
    borderRadius: radius.badge, fontSize: 14, lineHeight: 20 },
  categoryChips: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm },
  categoryChip: { minHeight: 40, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.xs,
    paddingHorizontal: spacing.compact, borderWidth: 1, borderRadius: radius.badge },
  customCategoryChip: { borderStyle: 'dashed' },
  customCategoryForm: { gap: spacing.sm },
  dateField: { minHeight: size.target, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: spacing.compact, borderWidth: 1, borderRadius: radius.badge },
  datePickerPanel: { alignItems: 'flex-end', gap: spacing.sm, padding: spacing.sm, borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.badge },
  formActions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: spacing.sm, flexWrap: 'wrap',
    paddingTop: spacing.sm },
  formAction: { minHeight: 44, minWidth: 44, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.compact,
    borderWidth: 1, borderRadius: radius.badge },
  disabled: { opacity: 0.55 },
  pressed: { opacity: 0.75 },
});
