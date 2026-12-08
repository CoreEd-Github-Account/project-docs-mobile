import { useState } from 'react';
import { Redirect, useRouter } from 'expo-router';
import { StartupSplash } from '@/components/startup-splash';
import { useAuth } from '@/providers/auth-provider';

export default function Landing() {
  const { session, isInitializing, restoreFailed, retryRestore } = useAuth();
  const router = useRouter();
  const [retrying, setRetrying] = useState(false);

  if (session) return <Redirect href="/welcome" />;

  async function getStarted() {
    if (isInitializing || retrying) return;
    if (restoreFailed) {
      setRetrying(true);
      const restored = await retryRestore();
      setRetrying(false);
      if (restored) {
        router.replace('/welcome');
        return;
      }
    }
    router.push('/login');
  }

  return <StartupSplash onGetStarted={getStarted} canContinue={!isInitializing && !retrying} />;
}
