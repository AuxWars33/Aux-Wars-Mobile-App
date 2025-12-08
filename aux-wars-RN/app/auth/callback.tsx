import { useEffect } from 'react';
import { View, Text, ActivityIndicator, StyleSheet } from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { supabase } from '@/lib/supabase';

/**
 * Supabase OAuth Callback Handler
 * 
 * This screen handles the redirect from Supabase OAuth providers (Google, etc.)
 * URL format: auxwarsrn://auth/callback#access_token=xxx&refresh_token=xxx
 */
export default function AuthCallbackScreen() {
  const params = useLocalSearchParams();
  const router = useRouter();

  useEffect(() => {
    const handleAuthCallback = async () => {
      try {
        // Supabase OAuth redirects include the hash fragment with tokens
        // We need to extract the URL and let Supabase handle it
        const { url } = params;
        
        if (url && typeof url === 'string') {
          // Parse the URL to extract the hash fragment
          const hashParams = new URL(url).hash.substring(1);
          const urlParams = new URLSearchParams(hashParams);
          
          // Check if we have an access token (successful auth)
          if (urlParams.get('access_token')) {
            // Supabase will automatically handle the session from the URL
            // The onAuthStateChange listener in AuthContext will update the session
            console.log('OAuth callback successful');
            
            // Wait a moment for the session to be set, then redirect
            setTimeout(() => {
              router.replace('/(tabs)');
            }, 1000);
          } else if (urlParams.get('error')) {
            // Handle error
            const error = urlParams.get('error');
            const errorDescription = urlParams.get('error_description');
            console.error('OAuth error:', error, errorDescription);
            
            setTimeout(() => {
              router.replace('/auth/login');
            }, 2000);
          } else {
            // No valid callback data
            console.warn('Invalid OAuth callback');
            router.replace('/auth/login');
          }
        } else {
          // Try to get session directly (Supabase might have already processed it)
          const { data: { session } } = await supabase.auth.getSession();
          
          if (session) {
            // Session exists, redirect to home
            router.replace('/(tabs)');
          } else {
            // No session, redirect to login
            router.replace('/auth/login');
          }
        }
      } catch (error) {
        console.error('Auth callback error:', error);
        setTimeout(() => {
          router.replace('/auth/login');
        }, 2000);
      }
    };

    handleAuthCallback();
  }, [params, router]);

  return (
    <View style={styles.container}>
      <ActivityIndicator size="large" color="#8B4049" />
      <Text style={styles.text}>Completing sign in...</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#FFF9F0',
  },
  text: {
    marginTop: 16,
    fontSize: 16,
    color: '#2D1B2E',
    fontWeight: '500',
  },
});

