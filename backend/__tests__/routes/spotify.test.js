const request = require('supertest');
const express = require('express');
const spotifyRoutes = require('../../routes/spotify');
const axios = require('axios');

jest.mock('axios');

const app = express();
app.use(express.json());
app.use('/api/spotify', spotifyRoutes);

describe('Spotify Routes', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    process.env.SPOTIFY_CLIENT_ID = 'test-client-id';
    process.env.SPOTIFY_CLIENT_SECRET = 'test-client-secret';
  });

  describe('POST /api/spotify/token', () => {
    it('should return 400 if code is missing', async () => {
      const response = await request(app)
        .post('/api/spotify/token')
        .send({ redirect_uri: 'http://localhost:3000/callback' });

      expect(response.status).toBe(400);
      expect(response.body.error).toBe('Authorization code is required');
    });

    it('should successfully exchange code for tokens', async () => {
      const mockTokenResponse = {
        data: {
          access_token: 'access-token-123',
          refresh_token: 'refresh-token-123',
          expires_in: 3600,
        },
      };

      axios.post.mockResolvedValue(mockTokenResponse);

      const response = await request(app)
        .post('/api/spotify/token')
        .send({
          code: 'authorization-code-123',
          redirect_uri: 'http://localhost:3000/callback',
        });

      expect(response.status).toBe(200);
      expect(response.body).toEqual(mockTokenResponse.data);
      expect(axios.post).toHaveBeenCalledWith(
        'https://accounts.spotify.com/api/token',
        expect.any(URLSearchParams),
        expect.objectContaining({
          headers: expect.objectContaining({
            'Content-Type': 'application/x-www-form-urlencoded',
            Authorization: expect.stringContaining('Basic'),
          }),
        })
      );
    });

    it('should handle token exchange errors', async () => {
      const mockError = {
        response: {
          data: { error: 'invalid_grant' },
        },
      };

      axios.post.mockRejectedValue(mockError);

      const response = await request(app)
        .post('/api/spotify/token')
        .send({
          code: 'invalid-code',
          redirect_uri: 'http://localhost:3000/callback',
        });

      expect(response.status).toBe(500);
      expect(response.body.error).toBe('Failed to exchange token');
    });
  });

  describe('POST /api/spotify/refresh', () => {
    it('should return 400 if refresh_token is missing', async () => {
      const response = await request(app)
        .post('/api/spotify/refresh')
        .send({});

      expect(response.status).toBe(400);
      expect(response.body.error).toBe('Refresh token is required');
    });

    it('should successfully refresh access token', async () => {
      const mockRefreshResponse = {
        data: {
          access_token: 'new-access-token-123',
          expires_in: 3600,
        },
      };

      axios.post.mockResolvedValue(mockRefreshResponse);

      const response = await request(app)
        .post('/api/spotify/refresh')
        .send({
          refresh_token: 'refresh-token-123',
        });

      expect(response.status).toBe(200);
      expect(response.body).toEqual(mockRefreshResponse.data);
      expect(axios.post).toHaveBeenCalledWith(
        'https://accounts.spotify.com/api/token',
        expect.any(URLSearchParams),
        expect.objectContaining({
          headers: expect.objectContaining({
            'Content-Type': 'application/x-www-form-urlencoded',
            Authorization: expect.stringContaining('Basic'),
          }),
        })
      );
    });
  });

  describe('GET /api/spotify/search/artist', () => {
    it('should return 400 if query is missing', async () => {
      const response = await request(app)
        .get('/api/spotify/search/artist')
        .query({ access_token: 'token-123' });

      expect(response.status).toBe(400);
      expect(response.body.error).toBe('Query and access token are required');
    });

    it('should return 400 if access_token is missing', async () => {
      const response = await request(app)
        .get('/api/spotify/search/artist')
        .query({ q: 'artist name' });

      expect(response.status).toBe(400);
      expect(response.body.error).toBe('Query and access token are required');
    });

    it('should successfully search for artists', async () => {
      const mockSearchResponse = {
        data: {
          artists: {
            items: [
              {
                id: 'artist-1',
                name: 'Artist Name',
                images: [],
              },
            ],
          },
        },
      };

      axios.get.mockResolvedValue(mockSearchResponse);

      const response = await request(app)
        .get('/api/spotify/search/artist')
        .query({
          q: 'artist name',
          access_token: 'token-123',
        });

      expect(response.status).toBe(200);
      expect(response.body).toEqual(mockSearchResponse.data);
      expect(axios.get).toHaveBeenCalledWith(
        'https://api.spotify.com/v1/search',
        expect.objectContaining({
          params: {
            q: 'artist name',
            type: 'artist',
            limit: 10,
          },
          headers: {
            Authorization: 'Bearer token-123',
          },
        })
      );
    });
  });

  describe('GET /api/spotify/artist/:id/tracks', () => {
    it('should return 400 if access_token is missing', async () => {
      const response = await request(app)
        .get('/api/spotify/artist/artist-123/tracks');

      expect(response.status).toBe(400);
      expect(response.body.error).toBe('Access token is required');
    });

    it('should successfully get artist tracks', async () => {
      const mockTracksResponse = {
        data: {
          tracks: [
            {
              id: 'track-1',
              name: 'Track Name',
              artists: [],
            },
          ],
        },
      };

      axios.get.mockResolvedValue(mockTracksResponse);

      const response = await request(app)
        .get('/api/spotify/artist/artist-123/tracks')
        .query({ access_token: 'token-123' });

      expect(response.status).toBe(200);
      expect(response.body).toEqual(mockTracksResponse.data);
      expect(axios.get).toHaveBeenCalledWith(
        'https://api.spotify.com/v1/artists/artist-123/top-tracks',
        expect.objectContaining({
          params: {
            market: 'US',
          },
          headers: {
            Authorization: 'Bearer token-123',
          },
        })
      );
    });
  });
});

