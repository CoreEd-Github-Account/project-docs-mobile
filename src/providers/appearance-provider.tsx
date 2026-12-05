import { createContext, useContext, useState, type PropsWithChildren } from 'react';
import { useColorScheme } from 'react-native';

type Appearance = 'light' | 'dark';

const AppearanceContext = createContext<{
  appearance: Appearance;
  toggleAppearance: () => void;
} | null>(null);

export function AppearanceProvider({ children }: PropsWithChildren) {
  const system = useColorScheme() === 'light' ? 'light' : 'dark';
  const [override, setOverride] = useState<Appearance | null>(null);
  const appearance = override ?? system;

  function toggleAppearance() {
    setOverride(current => (current ?? system) === 'light' ? 'dark' : 'light');
  }

  return (
    <AppearanceContext.Provider value={{ appearance, toggleAppearance }}>
      {children}
    </AppearanceContext.Provider>
  );
}

export function useAppearance() {
  const context = useContext(AppearanceContext);
  if (!context) throw new Error('useAppearance must be used inside AppearanceProvider.');
  return context;
}
