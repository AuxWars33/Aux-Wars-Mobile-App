const request = require('supertest');
const express = require('express');
const sessionRoutes = require('../../routes/sessions');
const { verifyToken } = require('../../routes/auth');

// Mock Prisma
const mockPrisma = {
  session: {
    findUnique: jest.fn(),
    findMany: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
  },
  sessionParticipant: {
    findFirst: jest.fn(),
    create: jest.fn(),
    deleteMany: jest.fn(),
  },
};

jest.mock('@prisma/client', () => ({
  PrismaClient: jest.fn(() => mockPrisma),
}));

// Mock verifyToken middleware
jest.mock('../../routes/auth', () => ({
  verifyToken: (req, res, next) => {
    req.user = { userId: 'user-123', username: 'testuser' };
    next();
  },
}));

const app = express();
app.use(express.json());
app.use('/api/sessions', sessionRoutes);

describe('Session Routes', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('POST /api/sessions/create', () => {
    it('should return 400 if name is missing', async () => {
      const response = await request(app)
        .post('/api/sessions/create')
        .send({});

      expect(response.status).toBe(400);
      expect(response.body.error).toBe('Session name is required');
    });

    it('should successfully create a session', async () => {
      const mockSession = {
        id: 'session-123',
        name: 'Test Session',
        code: 'ABC123',
        hostId: 'user-123',
        maxPlayers: 8,
        roundDuration: 30,
        status: 'waiting',
        host: {
          id: 'user-123',
          username: 'testuser',
        },
        participants: [
          {
            id: 'participant-123',
            userId: 'user-123',
            isHost: true,
            user: {
              id: 'user-123',
              username: 'testuser',
            },
          },
        ],
      };

      mockPrisma.session.create.mockResolvedValue(mockSession);

      const response = await request(app)
        .post('/api/sessions/create')
        .send({
          name: 'Test Session',
          maxPlayers: 8,
          roundDuration: 30,
        });

      expect(response.status).toBe(201);
      expect(response.body.message).toBe('Session created successfully');
      expect(response.body.session).toEqual(mockSession);
      expect(mockPrisma.session.create).toHaveBeenCalled();
      expect(response.body.session.code).toMatch(/^[A-Z0-9]{6}$/); // 6 character code
    });

    it('should use default values for maxPlayers and roundDuration', async () => {
      const mockSession = {
        id: 'session-123',
        name: 'Test Session',
        code: 'ABC123',
        hostId: 'user-123',
        maxPlayers: 8,
        roundDuration: 30,
        status: 'waiting',
        host: { id: 'user-123', username: 'testuser' },
        participants: [],
      };

      mockPrisma.session.create.mockResolvedValue(mockSession);

      const response = await request(app)
        .post('/api/sessions/create')
        .send({ name: 'Test Session' });

      expect(response.status).toBe(201);
      expect(mockPrisma.session.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            maxPlayers: 8,
            roundDuration: 30,
          }),
        })
      );
    });
  });

  describe('POST /api/sessions/join', () => {
    it('should return 400 if code is missing', async () => {
      const response = await request(app)
        .post('/api/sessions/join')
        .send({});

      expect(response.status).toBe(400);
      expect(response.body.error).toBe('Session code is required');
    });

    it('should return 404 if session not found', async () => {
      mockPrisma.session.findUnique.mockResolvedValue(null);

      const response = await request(app)
        .post('/api/sessions/join')
        .send({ code: 'INVALID' });

      expect(response.status).toBe(404);
      expect(response.body.error).toBe('Session not found');
    });

    it('should return 400 if session is full', async () => {
      const mockSession = {
        id: 'session-123',
        code: 'ABC123',
        maxPlayers: 2,
        participants: [{}, {}], // Already 2 participants
      };

      mockPrisma.session.findUnique.mockResolvedValue(mockSession);

      const response = await request(app)
        .post('/api/sessions/join')
        .send({ code: 'ABC123' });

      expect(response.status).toBe(400);
      expect(response.body.error).toBe('Session is full');
    });

    it('should return 400 if user already in session', async () => {
      const mockSession = {
        id: 'session-123',
        code: 'ABC123',
        maxPlayers: 8,
        participants: [{ userId: 'user-123' }],
      };

      mockPrisma.session.findUnique.mockResolvedValue(mockSession);

      const response = await request(app)
        .post('/api/sessions/join')
        .send({ code: 'ABC123' });

      expect(response.status).toBe(400);
      expect(response.body.error).toBe('You are already in this session');
    });

    it('should successfully join a session', async () => {
      const mockSession = {
        id: 'session-123',
        code: 'ABC123',
        maxPlayers: 8,
        participants: [],
      };

      const mockUpdatedSession = {
        ...mockSession,
        host: {
          id: 'host-123',
          username: 'hostuser',
        },
        participants: [
          {
            id: 'participant-123',
            userId: 'user-123',
            isHost: false,
            user: {
              id: 'user-123',
              username: 'testuser',
            },
          },
        ],
      };

      mockPrisma.session.findUnique
        .mockResolvedValueOnce(mockSession)
        .mockResolvedValueOnce(mockUpdatedSession);
      mockPrisma.sessionParticipant.create.mockResolvedValue({
        id: 'participant-123',
        userId: 'user-123',
      });

      const response = await request(app)
        .post('/api/sessions/join')
        .send({ code: 'ABC123' });

      expect(response.status).toBe(200);
      expect(response.body.message).toBe('Joined session successfully');
      expect(response.body.session).toEqual(mockUpdatedSession);
      expect(mockPrisma.sessionParticipant.create).toHaveBeenCalledWith({
        data: {
          sessionId: 'session-123',
          userId: 'user-123',
          isHost: false,
        },
      });
    });
  });

  describe('GET /api/sessions/:sessionId', () => {
    it('should return 404 if session not found', async () => {
      mockPrisma.session.findUnique.mockResolvedValue(null);

      const response = await request(app).get('/api/sessions/session-123');

      expect(response.status).toBe(404);
      expect(response.body.error).toBe('Session not found');
    });

    it('should return session details', async () => {
      const mockSession = {
        id: 'session-123',
        name: 'Test Session',
        code: 'ABC123',
        host: {
          id: 'host-123',
          username: 'hostuser',
        },
        participants: [],
        rounds: [],
      };

      mockPrisma.session.findUnique.mockResolvedValue(mockSession);

      const response = await request(app).get('/api/sessions/session-123');

      expect(response.status).toBe(200);
      expect(response.body.session).toEqual(mockSession);
      expect(mockPrisma.session.findUnique).toHaveBeenCalledWith({
        where: { id: 'session-123' },
        include: expect.objectContaining({
          host: true,
          participants: true,
          rounds: true,
        }),
      });
    });
  });

  describe('GET /api/sessions', () => {
    it('should return all active sessions', async () => {
      const mockSessions = [
        {
          id: 'session-1',
          name: 'Session 1',
          status: 'waiting',
          host: { id: 'host-1', username: 'host1' },
          participants: [],
        },
        {
          id: 'session-2',
          name: 'Session 2',
          status: 'active',
          host: { id: 'host-2', username: 'host2' },
          participants: [],
        },
      ];

      mockPrisma.session.findMany.mockResolvedValue(mockSessions);

      const response = await request(app).get('/api/sessions');

      expect(response.status).toBe(200);
      expect(response.body.sessions).toEqual(mockSessions);
      expect(mockPrisma.session.findMany).toHaveBeenCalledWith({
        where: {
          status: {
            in: ['waiting', 'active'],
          },
        },
        include: expect.objectContaining({
          host: true,
          participants: true,
        }),
        orderBy: {
          createdAt: 'desc',
        },
      });
    });
  });

  describe('POST /api/sessions/:sessionId/leave', () => {
    it('should successfully leave a session', async () => {
      mockPrisma.sessionParticipant.deleteMany.mockResolvedValue({ count: 1 });

      const response = await request(app)
        .post('/api/sessions/session-123/leave');

      expect(response.status).toBe(200);
      expect(response.body.message).toBe('Left session successfully');
      expect(mockPrisma.sessionParticipant.deleteMany).toHaveBeenCalledWith({
        where: {
          sessionId: 'session-123',
          userId: 'user-123',
        },
      });
    });
  });

  describe('DELETE /api/sessions/:sessionId', () => {
    it('should return 404 if session not found', async () => {
      mockPrisma.session.findUnique.mockResolvedValue(null);

      const response = await request(app)
        .delete('/api/sessions/session-123');

      expect(response.status).toBe(404);
      expect(response.body.error).toBe('Session not found');
    });

    it('should return 403 if user is not host', async () => {
      mockPrisma.session.findUnique.mockResolvedValue({
        id: 'session-123',
        hostId: 'host-456', // Different from req.user.userId
      });

      const response = await request(app)
        .delete('/api/sessions/session-123');

      expect(response.status).toBe(403);
      expect(response.body.error).toBe('Only the host can delete the session');
    });

    it('should successfully delete session if user is host', async () => {
      mockPrisma.session.findUnique.mockResolvedValue({
        id: 'session-123',
        hostId: 'user-123', // Same as req.user.userId
      });
      mockPrisma.session.delete.mockResolvedValue({});

      const response = await request(app)
        .delete('/api/sessions/session-123');

      expect(response.status).toBe(200);
      expect(response.body.message).toBe('Session deleted successfully');
      expect(mockPrisma.session.delete).toHaveBeenCalledWith({
        where: { id: 'session-123' },
      });
    });
  });
});

