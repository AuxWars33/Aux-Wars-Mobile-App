import SpotifyService from '../../lib/spotifyService';
import * as SecureStore from 'expo-secure-store';
import * as WebBrowser from 'expo-web-browser';
import axios from 'axios';

jest.mock('expo-secure-store');
jest.mock('expo-web-browser');
jest.mock('axios');

const mockedSecureStore = SecureStore as jest.Mocked<typeof SecureStore>;
const mockedWebBrowser = WebBrowser as jest.Mocked<typeof WebBrowser>;
const mockedAxios = axios as jest.Mocked<typeof axios>;

describe('SpotifyService', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    process.env.EXPO_PUBLIC_SPOTIFY_CLIENT_ID = 'test-client-id';
    process.env.EXPO_PUBLIC_SPOTIFY_REDIRECT_URI = 'auxwarsrn://spotify-callback';
    process.env.EXPO_PUBLIC_BACKEND_URL = 'http://localhost:3000';
  });

  describe('loginWithSpotify', () => {
    it('should return null if user cancels authentication', async () => {
      mockedWebBrowser.openAuthSessionAsync.mockResolvedValue({
        type: 'cancel',
      } as any);

      const result = await SpotifyService.loginWithSpotify();

      expect(result).toBeNull();
      expect(mockedWebBrowser.openAuthSessionAsync).toHaveBeenCalled();
    });

    it('should successfully exchange code for tokens', async () => {
      const mockUrl = new URL('auxwarsrn://spotify-callback?code=test-code');
      mockedWebBrowser.openAuthSessionAsync.mockResolvedValue({
        type: 'success',
        url: mockUrl.toString(),
      } as any);

      mockedAxios.post.mockResolvedValue({
        data: {
          access_token: 'access-token',
          refresh_token: 'refresh-token',
          expires_in: 3600,
        },
      });

      const result = await SpotifyService.loginWithSpotify();

      expect(result).toBe('test-code');
      expect(mockedAxios.post).toHaveBeenCalledWith(
        'http://localhost:3000/api/spotify/token',
        expect.objectContaining({
          code: 'test-code',
          redirect_uri: 'auxwarsrn://spotify-callback',
        })
      );
      expect(mockedSecureStore.setItemAsync).toHaveBeenCalledTimes(3);
    });

    it('should throw error if code exchange fails', async () => {
      const mockUrl = new URL('auxwarsrn://spotify-callback?code=test-code');
      mockedWebBrowser.openAuthSessionAsync.mockResolvedValue({
        type: 'success',
        url: mockUrl.toString(),
      } as any);

      mockedAxios.post.mockRejectedValue(new Error('Token exchange failed'));

      await expect(SpotifyService.loginWithSpotify()).rejects.toThrow();
    });
  });

  describe('getAccessToken', () => {
    it('should return null if no token stored', async () => {
      mockedSecureStore.getItemAsync.mockResolvedValue(null);

      const result = await SpotifyService.getAccessToken();

      expect(result).toBeNull();
    });

    it('should return token if valid and not expired', async () => {
      const futureTime = Date.now() + 3600000; // 1 hour from now
      mockedSecureStore.getItemAsync
        .mockResolvedValueOnce('valid-access-token')
        .mockResolvedValueOnce(futureTime.toString());

      const result = await SpotifyService.getAccessToken();

      expect(result).toBe('valid-access-token');
    });

    it('should refresh token if expired', async () => {
      const pastTime = Date.now() - 1000; // 1 second ago
      mockedSecureStore.getItemAsync
        .mockResolvedValueOnce('expired-token')
        .mockResolvedValueOnce(pastTime.toString())
        .mockResolvedValueOnce('refresh-token');

      mockedAxios.post.mockResolvedValue({
        data: {
          access_token: 'new-access-token',
          expires_in: 3600,
        },
      });

      const result = await SpotifyService.getAccessToken();

      expect(result).toBe('new-access-token');
      expect(mockedAxios.post).toHaveBeenCalledWith(
        'http://localhost:3000/api/spotify/refresh',
        expect.objectContaining({
          refresh_token: 'refresh-token',
        })
      );
    });

    it('should return null if refresh fails', async () => {
      const pastTime = Date.now() - 1000;
      mockedSecureStore.getItemAsync
        .mockResolvedValueOnce('expired-token')
        .mockResolvedValueOnce(pastTime.toString())
        .mockResolvedValueOnce('refresh-token');

      mockedAxios.post.mockRejectedValue(new Error('Refresh failed'));

      const result = await SpotifyService.getAccessToken();

      expect(result).toBeNull();
    });
  });

  describe('searchArtists', () => {
    it('should throw error if not authenticated', async () => {
      mockedSecureStore.getItemAsync.mockResolvedValue(null);

      await expect(SpotifyService.searchArtists('test')).rejects.toThrow(
        'Not authenticated with Spotify'
      );
    });

    it('should successfully search for artists', async () => {
      const futureTime = Date.now() + 3600000;
      mockedSecureStore.getItemAsync
        .mockResolvedValueOnce('access-token')
        .mockResolvedValueOnce(futureTime.toString());

      const mockArtists = [
        {
          id: 'artist-1',
          name: 'Test Artist',
          images: [],
          genres: [],
          popularity: 50,
        },
      ];

      mockedAxios.get.mockResolvedValue({
        data: {
          artists: {
            items: mockArtists,
          },
        },
      });

      const result = await SpotifyService.searchArtists('test');

      expect(result).toEqual(mockArtists);
      expect(mockedAxios.get).toHaveBeenCalledWith(
        'https://api.spotify.com/v1/search',
        expect.objectContaining({
          params: {
            q: 'test',
            type: 'artist',
            limit: 10,
          },
          headers: {
            Authorization: 'Bearer access-token',
          },
        })
      );
    });
  });

  describe('getArtistTopTracks', () => {
    it('should throw error if not authenticated', async () => {
      mockedSecureStore.getItemAsync.mockResolvedValue(null);

      await expect(SpotifyService.getArtistTopTracks('artist-id')).rejects.toThrow(
        'Not authenticated with Spotify'
      );
    });

    it('should successfully get artist tracks', async () => {
      const futureTime = Date.now() + 3600000;
      mockedSecureStore.getItemAsync
        .mockResolvedValueOnce('access-token')
        .mockResolvedValueOnce(futureTime.toString());

      const mockTracks = [
        {
          id: 'track-1',
          name: 'Test Track',
          artists: [],
          album: { id: 'album-1', name: 'Album', images: [] },
          duration_ms: 200000,
          preview_url: null,
          uri: 'spotify:track:1',
          popularity: 50,
        },
      ];

      mockedAxios.get.mockResolvedValue({
        data: {
          tracks: mockTracks,
        },
      });

      const result = await SpotifyService.getArtistTopTracks('artist-id');

      expect(result).toEqual(mockTracks);
      expect(mockedAxios.get).toHaveBeenCalledWith(
        'https://api.spotify.com/v1/artists/artist-id/top-tracks',
        expect.objectContaining({
          params: {
            market: 'US',
          },
          headers: {
            Authorization: 'Bearer access-token',
          },
        })
      );
    });
  });

  describe('getTracks', () => {
    it('should throw error if not authenticated', async () => {
      mockedSecureStore.getItemAsync.mockResolvedValue(null);

      await expect(SpotifyService.getTracks(['track-1'])).rejects.toThrow(
        'Not authenticated with Spotify'
      );
    });

    it('should successfully get tracks by IDs', async () => {
      const futureTime = Date.now() + 3600000;
      mockedSecureStore.getItemAsync
        .mockResolvedValueOnce('access-token')
        .mockResolvedValueOnce(futureTime.toString());

      const mockTracks = [
        {
          id: 'track-1',
          name: 'Track 1',
          artists: [],
          album: { id: 'album-1', name: 'Album', images: [] },
          duration_ms: 200000,
          preview_url: null,
          uri: 'spotify:track:1',
          popularity: 50,
        },
      ];

      mockedAxios.get.mockResolvedValue({
        data: {
          tracks: mockTracks,
        },
      });

      const result = await SpotifyService.getTracks(['track-1', 'track-2']);

      expect(result).toEqual(mockTracks);
      expect(mockedAxios.get).toHaveBeenCalledWith(
        'https://api.spotify.com/v1/tracks',
        expect.objectContaining({
          params: {
            ids: 'track-1,track-2',
          },
          headers: {
            Authorization: 'Bearer access-token',
          },
        })
      );
    });
  });

  describe('isAuthenticated', () => {
    it('should return false if no token', async () => {
      mockedSecureStore.getItemAsync.mockResolvedValue(null);

      const result = await SpotifyService.isAuthenticated();

      expect(result).toBe(false);
    });

    it('should return true if token exists', async () => {
      mockedSecureStore.getItemAsync.mockResolvedValue('access-token');

      const result = await SpotifyService.isAuthenticated();

      expect(result).toBe(true);
    });
  });

  describe('logout', () => {
    it('should clear all stored tokens', async () => {
      await SpotifyService.logout();

      expect(mockedSecureStore.deleteItemAsync).toHaveBeenCalledTimes(3);
      expect(mockedSecureStore.deleteItemAsync).toHaveBeenCalledWith('spotify_access_token');
      expect(mockedSecureStore.deleteItemAsync).toHaveBeenCalledWith('spotify_refresh_token');
      expect(mockedSecureStore.deleteItemAsync).toHaveBeenCalledWith('spotify_token_expiry');
    });
  });
});

