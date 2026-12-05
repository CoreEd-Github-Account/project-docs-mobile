import { Redirect, useLocalSearchParams } from 'expo-router';
import { AuthScreen } from '@/components/auth-screen';
import { useAuth } from '@/providers/auth-provider';

export default function Login() {
  const { session } = useAuth();
  const { snippetId } = useLocalSearchParams<{ snippetId?: string }>();
  if (!session) return <AuthScreen mode="login" />;
  return <Redirect href={typeof snippetId === 'string' && snippetId
    ? { pathname: '/snippets', params: { snippetId } }
    : '/welcome'} />;
}
