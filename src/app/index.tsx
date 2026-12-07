import { Redirect, useRouter } from 'expo-router';
import { StartupSplash } from '@/components/startup-splash';
import { useAuth } from '@/providers/auth-provider';

export default function Landing() {
  const { session } = useAuth();
  const router = useRouter();

  if (session) return <Redirect href="/welcome" />;

  return <StartupSplash onGetStarted={() => router.push('/login')} />;
}
