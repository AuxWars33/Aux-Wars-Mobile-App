import React from 'react';
import { renderHook, act, waitFor } from '@testing-library/react-native';
import { AuthProvider, useAuth } from '../../lib/AuthContext';
import SpotifyService from '../../lib/spotifyService';

// Mock supabase
const mockSupabase = {
  auth: {
    getSession: jest.fn(),
    signUp: jest.fn(),
    signInWithPassword: jest.fn(),
    signInWithOAuth: jest.fn(),
    signOut: jest.fn(),
    setSession: jest.fn(),
    onAuthStateChange: jest.fn(() => ({
      data: { subscription: { unsubscribe: jest.fn() } },
    })),
  },
  from: jest.fn(() => ({
    select: jest.fn().mockReturnThis(),
    insert: jest.fn().mockReturnThis(),
    update: jest.fn().mockReturnThis(),
    delete: jest.fn().mockReturnThis(),
    eq: jest.fn().mockReturnThis(),
    single: jest.fn(),
  })),
};

jest.mock('../../lib/supabase', () => ({
  supabase: mockSupabase,
}));

jest.mock('../../lib/spotifyService', () => ({
  __esModule: true,
  default: {
    loginWithSpotify: jest.fn(),
    logout: jest.fn(),
    isAuthenticated: jest.fn(),
  },
}));

jest.mock('expo-web-browser', () => ({
  openAuthSessionAsync: jest.fn(),
  maybeCompleteAuthSession: jest.fn(),
}));

const mockedSupabase = mockSupabase as any;
const mockedSpotifyService = SpotifyService as jest.Mocked<typeof SpotifyService>;

describe('AuthContext', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <AuthProvider>{children}</AuthProvider>
  );

  describe('initialization', () => {
    it('should initialize with loading state', async () => {
      mockedSupabase.auth.getSession.mockResolvedValue({
        data: { session: null },
        error: null,
      });
      mockedSupabase.auth.onAuthStateChange.mockReturnValue({
        data: { subscription: { unsubscribe: jest.fn() } },
      } as any);
      mockedSpotifyService.isAuthenticated.mockResolvedValue(false);

      const { result } = renderHook(() => useAuth(), { wrapper });

      expect(result.current.loading).toBe(true);
      expect(result.current.session).toBeNull();
      expect(result.current.user).toBeNull();

      await waitFor(() => {
        expect(result.current.loading).toBe(false);
      });
    });

    it('should load existing session on mount', async () => {
      const mockSession = {
        user: {
          id: 'user-123',
          email: 'test@example.com',
        },
      } as any;

      mockedSupabase.auth.getSession.mockResolvedValue({
        data: { session: mockSession },
        error: null,
      });
      mockedSupabase.auth.onAuthStateChange.mockReturnValue({
        data: { subscription: { unsubscribe: jest.fn() } },
      } as any);
      mockedSpotifyService.isAuthenticated.mockResolvedValue(false);

      const { result } = renderHook(() => useAuth(), { wrapper });

      await waitFor(() => {
        expect(result.current.loading).toBe(false);
      });

      expect(result.current.session).toEqual(mockSession);
      expect(result.current.user).toEqual(mockSession.user);
    });
  });

  describe('signUp', () => {
    it('should successfully sign up a new user', async () => {
      const mockUser = {
        id: 'user-123',
        email: 'test@example.com',
      };

      mockedSupabase.auth.getSession.mockResolvedValue({
        data: { session: null },
        error: null,
      });
      mockedSupabase.auth.onAuthStateChange.mockReturnValue({
        data: { subscription: { unsubscribe: jest.fn() } },
      } as any);
      mockedSupabase.auth.signUp.mockResolvedValue({
        data: { user: mockUser, session: null },
        error: null,
      });
      mockedSupabase.from.mockReturnValue({
        insert: jest.fn().mockReturnThis(),
      } as any);
      mockedSpotifyService.isAuthenticated.mockResolvedValue(false);

      const { result } = renderHook(() => useAuth(), { wrapper });

      await waitFor(() => {
        expect(result.current.loading).toBe(false);
      });

      await act(async () => {
        await result.current.signUp('test@example.com', 'password123', 'testuser');
      });

      expect(mockedSupabase.auth.signUp).toHaveBeenCalledWith({
        email: 'test@example.com',
        password: 'password123',
        options: {
          data: {
            username: 'testuser',
          },
        },
      });
    });

    it('should throw error on signup failure', async () => {
      mockedSupabase.auth.getSession.mockResolvedValue({
        data: { session: null },
        error: null,
      });
      mockedSupabase.auth.onAuthStateChange.mockReturnValue({
        data: { subscription: { unsubscribe: jest.fn() } },
      } as any);
      mockedSupabase.auth.signUp.mockResolvedValue({
        data: { user: null, session: null },
        error: { message: 'Signup failed' },
      });
      mockedSpotifyService.isAuthenticated.mockResolvedValue(false);

      const { result } = renderHook(() => useAuth(), { wrapper });

      await waitFor(() => {
        expect(result.current.loading).toBe(false);
      });

      await expect(
        act(async () => {
          await result.current.signUp('test@example.com', 'password123', 'testuser');
        })
      ).rejects.toBeDefined();
    });
  });

  describe('signIn', () => {
    it('should successfully sign in', async () => {
      mockedSupabase.auth.getSession.mockResolvedValue({
        data: { session: null },
        error: null,
      });
      mockedSupabase.auth.onAuthStateChange.mockReturnValue({
        data: { subscription: { unsubscribe: jest.fn() } },
      } as any);
      mockedSupabase.auth.signInWithPassword.mockResolvedValue({
        data: { user: null, session: null },
        error: null,
      });
      mockedSpotifyService.isAuthenticated.mockResolvedValue(false);

      const { result } = renderHook(() => useAuth(), { wrapper });

      await waitFor(() => {
        expect(result.current.loading).toBe(false);
      });

      await act(async () => {
        await result.current.signIn('test@example.com', 'password123');
      });

      expect(mockedSupabase.auth.signInWithPassword).toHaveBeenCalledWith({
        email: 'test@example.com',
        password: 'password123',
      });
    });

    it('should throw error on signin failure', async () => {
      mockedSupabase.auth.getSession.mockResolvedValue({
        data: { session: null },
        error: null,
      });
      mockedSupabase.auth.onAuthStateChange.mockReturnValue({
        data: { subscription: { unsubscribe: jest.fn() } },
      } as any);
      mockedSupabase.auth.signInWithPassword.mockResolvedValue({
        data: { user: null, session: null },
        error: { message: 'Invalid credentials' },
      });
      mockedSpotifyService.isAuthenticated.mockResolvedValue(false);

      const { result } = renderHook(() => useAuth(), { wrapper });

      await waitFor(() => {
        expect(result.current.loading).toBe(false);
      });

      await expect(
        act(async () => {
          await result.current.signIn('test@example.com', 'wrongpassword');
        })
      ).rejects.toBeDefined();
    });
  });

  describe('signOut', () => {
    it('should successfully sign out', async () => {
      mockedSupabase.auth.getSession.mockResolvedValue({
        data: { session: null },
        error: null,
      });
      mockedSupabase.auth.onAuthStateChange.mockReturnValue({
        data: { subscription: { unsubscribe: jest.fn() } },
      } as any);
      mockedSupabase.auth.signOut.mockResolvedValue({ error: null });
      mockedSpotifyService.logout.mockResolvedValue();
      mockedSpotifyService.isAuthenticated.mockResolvedValue(false);

      const { result } = renderHook(() => useAuth(), { wrapper });

      await waitFor(() => {
        expect(result.current.loading).toBe(false);
      });

      await act(async () => {
        await result.current.signOut();
      });

      expect(mockedSupabase.auth.signOut).toHaveBeenCalled();
      expect(mockedSpotifyService.logout).toHaveBeenCalled();
    });
  });

  describe('connectSpotify', () => {
    it('should successfully connect Spotify', async () => {
      mockedSupabase.auth.getSession.mockResolvedValue({
        data: { session: null },
        error: null,
      });
      mockedSupabase.auth.onAuthStateChange.mockReturnValue({
        data: { subscription: { unsubscribe: jest.fn() } },
      } as any);
      mockedSpotifyService.loginWithSpotify.mockResolvedValue('code-123');
      mockedSpotifyService.isAuthenticated
        .mockResolvedValueOnce(false)
        .mockResolvedValueOnce(true);

      const { result } = renderHook(() => useAuth(), { wrapper });

      await waitFor(() => {
        expect(result.current.loading).toBe(false);
      });

      await act(async () => {
        await result.current.connectSpotify();
      });

      expect(mockedSpotifyService.loginWithSpotify).toHaveBeenCalled();
      expect(result.current.isSpotifyConnected).toBe(true);
    });
  });

  describe('disconnectSpotify', () => {
    it('should successfully disconnect Spotify', async () => {
      mockedSupabase.auth.getSession.mockResolvedValue({
        data: { session: null },
        error: null,
      });
      mockedSupabase.auth.onAuthStateChange.mockReturnValue({
        data: { subscription: { unsubscribe: jest.fn() } },
      } as any);
      mockedSpotifyService.logout.mockResolvedValue();
      mockedSpotifyService.isAuthenticated.mockResolvedValue(true);

      const { result } = renderHook(() => useAuth(), { wrapper });

      await waitFor(() => {
        expect(result.current.loading).toBe(false);
      });

      await act(async () => {
        await result.current.disconnectSpotify();
      });

      expect(mockedSpotifyService.logout).toHaveBeenCalled();
      expect(result.current.isSpotifyConnected).toBe(false);
    });
  });

  describe('useAuth hook', () => {
    it('should throw error if used outside AuthProvider', () => {
      // Suppress console.error for this test
      const consoleSpy = jest.spyOn(console, 'error').mockImplementation(() => {});

      expect(() => {
        renderHook(() => useAuth());
      }).toThrow('useAuth must be used within an AuthProvider');

      consoleSpy.mockRestore();
    });
  });
});

