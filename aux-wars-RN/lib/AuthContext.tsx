import React, { createContext, useContext, useEffect, useState } from 'react';
import { Session, User } from '@supabase/supabase-js';
import * as WebBrowser from 'expo-web-browser';
import * as Linking from 'expo-linking';
import { supabase } from './supabase';
import SpotifyService from './spotifyService';

// Complete the OAuth session in the browser
WebBrowser.maybeCompleteAuthSession();

interface AuthContextType {
  session: Session | null;
  user: User | null;
  loading: boolean;
  signUp: (email: string, password: string, username: string) => Promise<void>;
  signIn: (email: string, password: string) => Promise<void>;
  signInWithGoogle: () => Promise<void>;
  signOut: () => Promise<void>;
  isSpotifyConnected: boolean;
  connectSpotify: () => Promise<void>;
  disconnectSpotify: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [isSpotifyConnected, setIsSpotifyConnected] = useState(false);

  useEffect(() => {
    // Get initial session
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session);
      setUser(session?.user ?? null);
      checkSpotifyConnection();
      setLoading(false);
    });

    // Listen for auth changes
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(async (event, session) => {
      setSession(session);
      setUser(session?.user ?? null);
      
      // Handle new user creation (for OAuth providers like Google)
      if (event === 'SIGNED_IN' && session?.user) {
        console.log('SIGNED_IN event detected, checking user record...');
        console.log('User ID:', session.user.id);
        console.log('User email:', session.user.email);
        
        // Check if user record exists in public.users table
        const { data: existingUser, error: checkError } = await supabase
          .from('users')
          .select('id, username, email')
          .eq('id', session.user.id)
          .single();

        if (checkError && checkError.code !== 'PGRST116') {
          // PGRST116 is "not found" which is expected for new users
          console.error('Error checking for existing user:', checkError);
        }

        // If user doesn't exist, create a record
        if (!existingUser) {
          console.log('User record not found, creating new user record...');
          
          // Generate a unique username
          let username = session.user.user_metadata?.username || 
                        session.user.user_metadata?.full_name || 
                        session.user.email?.split('@')[0] || 
                        'user';
          
          // Clean username (remove spaces, special chars)
          username = username.replace(/[^a-zA-Z0-9]/g, '').toLowerCase().substring(0, 20) || 'user';
          
          // Make username unique by appending user ID suffix (first 8 chars)
          // This avoids the need to check for duplicates
          const userIdSuffix = session.user.id.substring(0, 8).replace(/-/g, '');
          const finalUsername = `${username}_${userIdSuffix}`;
          
          console.log('Generated username:', finalUsername);
          
          console.log('Attempting to insert user record with:', {
            id: session.user.id,
            email: session.user.email,
            username: finalUsername,
          });
          
          const { data: newUser, error: insertError } = await supabase.from('users').insert({
            id: session.user.id,
            email: session.user.email || '',
            username: finalUsername,
            password: '', // OAuth users don't have passwords
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          }).select();

          if (insertError) {
            console.error('Error creating user record:', insertError);
            console.error('Insert error code:', insertError.code);
            console.error('Insert error message:', insertError.message);
            console.error('Insert error details:', JSON.stringify(insertError, null, 2));
            
            // If it's a duplicate key error, the user might already exist
            if (insertError.code === '23505') {
              console.log('User already exists (duplicate key), this is okay');
            }
          } else {
            console.log('User record created successfully:', newUser);
            console.log('User record ID:', newUser?.[0]?.id);
          }
        } else {
          console.log('User record already exists:', existingUser);
        }
      }
      
      checkSpotifyConnection();
    });

    return () => subscription.unsubscribe();
  }, []);

  const checkSpotifyConnection = async () => {
    const connected = await SpotifyService.isAuthenticated();
    setIsSpotifyConnected(connected);
  };

  const signUp = async (email: string, password: string, username: string) => {
    try {
      // Sign up with Supabase Auth
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          data: {
            username,
          },
        },
      });

      if (error) throw error;

      // Create user record in public.users table
      if (data.user) {
        const { error: insertError } = await supabase.from('users').insert({
          id: data.user.id,
          email,
          username,
          password: '', // Not storing password in public table (handled by Supabase Auth)
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        });

        if (insertError) {
          console.error('Error creating user record:', insertError);
        }
      }
    } catch (error: any) {
      console.error('Sign up error:', error);
      throw error;
    }
  };

  const signIn = async (email: string, password: string) => {
    try {
      const { error } = await supabase.auth.signInWithPassword({
        email,
        password,
      });

      if (error) throw error;
    } catch (error: any) {
      console.error('Sign in error:', error);
      throw error;
    }
  };

  const signInWithGoogle = async () => {
    try {
      // Get the redirect URL using the app scheme explicitly
      // Use the scheme from app.json or environment variable
      const appScheme = process.env.EXPO_PUBLIC_APP_SCHEME || 'auxwarsrn';
      const redirectUrl = `${appScheme}://auth/callback`;
      
      console.log('Google OAuth redirect URL:', redirectUrl);
      
      const { data, error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: redirectUrl,
          queryParams: {
            access_type: 'offline',
            prompt: 'consent',
          },
        },
      });

      if (error) throw error;

      // Open the OAuth URL in the browser
      if (data.url) {
        console.log('Opening OAuth URL:', data.url);
        console.log('Expected redirect URL:', redirectUrl);
        
        const result = await WebBrowser.openAuthSessionAsync(
          data.url,
          redirectUrl
        );

        console.log('OAuth result type:', result.type);
        console.log('OAuth result:', JSON.stringify(result, null, 2));

        // Handle the result
        if (result.type === 'success') {
          // Extract the URL from the result
          // TypeScript type guard: when type is 'success', url exists
          const url = (result as { type: 'success'; url: string }).url;
          console.log('OAuth callback URL received:', url);
          
          // Check if URL is localhost (this indicates a configuration issue)
          if (url && url.includes('localhost')) {
            console.error('ERROR: Received localhost URL instead of deep link!');
            console.error('This usually means the redirect URL is not configured in Supabase Dashboard.');
            console.error('Please check: Supabase Dashboard → Authentication → URL Configuration → Redirect URLs');
            console.error('Make sure "auxwarsrn://auth/callback" is added to the Redirect URLs list.');
            throw new Error('OAuth redirect failed: Received localhost URL. Please configure redirect URL in Supabase Dashboard.');
          }
          
          // Parse the URL to extract the hash fragment
          if (url) {
            try {
              console.log('Parsing OAuth callback URL:', url);
              
              // Supabase OAuth returns tokens in the hash fragment
              // The format is: redirectUrl#access_token=xxx&refresh_token=xxx&...
              // For deep links, the URL might be: auxwarsrn://auth/callback#access_token=xxx
              
              // Extract hash fragment directly from the URL string
              let hashParams = '';
              const hashIndex = url.indexOf('#');
              
              if (hashIndex !== -1) {
                hashParams = url.substring(hashIndex + 1);
                console.log('Extracted hash params:', hashParams.substring(0, 100) + '...');
              } else {
                // Try to parse as URL if it's a standard URL
                try {
                  const urlObj = new URL(url);
                  hashParams = urlObj.hash.substring(1);
                } catch (e) {
                  console.error('Failed to parse URL:', e);
                  throw new Error('Invalid OAuth callback URL format');
                }
              }
              
              const params = new URLSearchParams(hashParams);
              
              const accessToken = params.get('access_token');
              const refreshToken = params.get('refresh_token');
              
              console.log('Extracted access token:', accessToken ? 'present' : 'missing');
              console.log('Extracted refresh token:', refreshToken ? 'present' : 'missing');
              
              if (accessToken && refreshToken) {
                console.log('Setting session with tokens...');
                // Set the session using the tokens
                const { data: sessionData, error: sessionError } = await supabase.auth.setSession({
                  access_token: accessToken,
                  refresh_token: refreshToken,
                });

                if (sessionError) {
                  console.error('Session error:', sessionError);
                  throw sessionError;
                }
                
                console.log('Session set successfully, user:', sessionData?.user?.email);
                console.log('Session data:', sessionData ? 'present' : 'missing');
                
                // Verify session was set
                const { data: { session: verifySession } } = await supabase.auth.getSession();
                if (verifySession) {
                  console.log('Session verified, user authenticated:', verifySession.user.email);
                } else {
                  console.error('WARNING: Session was not set properly');
                }
                
                // The onAuthStateChange listener will update the session automatically
                return; // Successfully completed
              } else {
                // Try to parse query params instead (some OAuth flows use query params)
                // Extract query params from URL string
                let queryParamsString = '';
                const queryIndex = url.indexOf('?');
                if (queryIndex !== -1) {
                  const hashIndex = url.indexOf('#');
                  queryParamsString = hashIndex !== -1 
                    ? url.substring(queryIndex + 1, hashIndex)
                    : url.substring(queryIndex + 1);
                }
                
                if (queryParamsString) {
                  const queryParams = new URLSearchParams(queryParamsString);
                  const queryAccessToken = queryParams.get('access_token');
                  const queryRefreshToken = queryParams.get('refresh_token');
                  
                  if (queryAccessToken && queryRefreshToken) {
                    const { data: sessionData, error: sessionError } = await supabase.auth.setSession({
                      access_token: queryAccessToken,
                      refresh_token: queryRefreshToken,
                    });

                    if (sessionError) throw sessionError;
                    console.log('Session set successfully from query params');
                    return; // Successfully completed
                  }
                }
                
                // Last resort: check if Supabase already set the session
                console.log('No tokens in URL hash or query, checking if session already exists...');
                const { data: { session }, error: sessionCheckError } = await supabase.auth.getSession();
                
                if (session) {
                  console.log('Session already exists, OAuth completed successfully');
                  return; // Session already set
                } else {
                  console.error('No tokens found and no session exists');
                  console.error('URL:', url);
                  console.error('Hash params:', hashParams);
                  throw new Error('Failed to extract tokens from OAuth callback. URL: ' + url);
                }
              }
            } catch (urlError: any) {
              console.error('URL parsing error:', urlError);
              // If URL parsing fails, try to get session directly - Supabase might have already set it
              const { data: { session }, error: sessionError } = await supabase.auth.getSession();
              if (session) {
                console.log('Session found after URL parsing error, OAuth completed');
                return; // Session exists, OAuth was successful
              } else {
                console.error('No session found after error');
                throw new Error('Failed to parse OAuth callback URL: ' + urlError.message);
              }
            }
          } else {
            throw new Error('No URL received in OAuth callback');
          }
        } else if (result.type === 'cancel') {
          throw new Error('Google sign in was cancelled');
        } else {
          throw new Error(`Google sign in failed: ${result.type}`);
        }
      } else {
        throw new Error('No OAuth URL returned from Supabase');
      }
    } catch (error: any) {
      console.error('Google sign in error:', error);
      throw error;
    }
  };

  const signOut = async () => {
    try {
      await supabase.auth.signOut();
      await SpotifyService.logout();
      setIsSpotifyConnected(false);
    } catch (error: any) {
      console.error('Sign out error:', error);
      throw error;
    }
  };

  const connectSpotify = async () => {
    try {
      await SpotifyService.loginWithSpotify();
      await checkSpotifyConnection();
    } catch (error: any) {
      console.error('Spotify connection error:', error);
      throw error;
    }
  };

  const disconnectSpotify = async () => {
    try {
      await SpotifyService.logout();
      setIsSpotifyConnected(false);
    } catch (error: any) {
      console.error('Spotify disconnect error:', error);
      throw error;
    }
  };

  const value = {
    session,
    user,
    loading,
    signUp,
    signIn,
    signInWithGoogle,
    signOut,
    isSpotifyConnected,
    connectSpotify,
    disconnectSpotify,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}

