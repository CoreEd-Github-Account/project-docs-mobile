import { File, Paths } from 'expo-file-system';
import { createContext, useContext, useEffect, useRef, useState, type PropsWithChildren } from 'react';
import { Platform } from 'react-native';

type Appearance = 'light' | 'dark';

const preferenceKey = 'template-studio-appearance';
const AppearanceContext = createContext<{
  appearance: Appearance;
  preferenceReady: boolean;
  toggleAppearance: () => void;
} | null>(null);

async function readPreference() {
  if (Platform.OS === 'web') return globalThis.localStorage?.getItem(preferenceKey);
  const file = new File(Paths.document, preferenceKey);
  return file.exists ? await file.text() : null;
}

function savePreference(appearance: Appearance) {
  try {
    if (Platform.OS === 'web') {
      globalThis.localStorage?.setItem(preferenceKey, appearance);
    } else {
      const file = new File(Paths.document, preferenceKey);
      if (!file.exists) file.create();
      file.write(appearance);
    }
  } catch {
    // A storage failure only affects persistence. The toggle still works for this session.
  }
}

export function AppearanceProvider({ children }: PropsWithChildren) {
  const [appearance, setAppearance] = useState<Appearance>('dark');
  const [preferenceReady, setPreferenceReady] = useState(false);
  const selected = useRef<Appearance | null>(null);

  useEffect(() => {
    let active = true;
    void readPreference().then(value => {
      if (active && selected.current === null && (value === 'light' || value === 'dark')) {
        selected.current = value;
        setAppearance(value);
      }
    }).catch(() => {
      // Default to Dark when a preference is unavailable.
    }).finally(() => {
      if (active) setPreferenceReady(true);
    });
    return () => { active = false; };
  }, []);

  function toggleAppearance() {
    const next = (selected.current ?? 'dark') === 'dark' ? 'light' : 'dark';
    selected.current = next;
    setAppearance(next);
    savePreference(next);
  }

  return (
    <AppearanceContext.Provider value={{ appearance, preferenceReady, toggleAppearance }}>
      {children}
    </AppearanceContext.Provider>
  );
}

export function useAppearance() {
  const context = useContext(AppearanceContext);
  if (!context) throw new Error('useAppearance must be used inside AppearanceProvider.');
  return context;
}
