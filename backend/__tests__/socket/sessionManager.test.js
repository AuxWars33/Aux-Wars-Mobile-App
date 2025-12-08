const SessionManager = require('../../socket/sessionManager');

describe('SessionManager', () => {
  let sessionManager;
  let mockIo;
  let mockPrisma;
  let mockSocket;

  beforeEach(() => {
    // Mock Socket.IO
    mockIo = {
      to: jest.fn().mockReturnThis(),
      emit: jest.fn(),
    };

    // Mock Prisma Client
    mockPrisma = {
      session: {
        findUnique: jest.fn(),
        findFirst: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
      },
      sessionParticipant: {
        findUnique: jest.fn(),
        findFirst: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        deleteMany: jest.fn(),
        findMany: jest.fn(),
      },
      round: {
        findFirst: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
      },
      vote: {
        findMany: jest.fn(),
        upsert: jest.fn(),
      },
      song: {
        findUnique: jest.fn(),
      },
    };

    // Mock Socket
    mockSocket = {
      id: 'socket-123',
      join: jest.fn(),
      leave: jest.fn(),
      emit: jest.fn(),
      sessionCode: null,
      sessionId: null,
      userId: null,
    };

    sessionManager = new SessionManager(mockIo, mockPrisma);
  });

  describe('joinSession', () => {
    it('should emit error if sessionCode is missing', async () => {
      await sessionManager.joinSession(mockSocket, { userId: 'user-123' });

      expect(mockSocket.emit).toHaveBeenCalledWith('error', {
        message: 'Session code and User ID are required',
      });
    });

    it('should emit error if userId is missing', async () => {
      await sessionManager.joinSession(mockSocket, { sessionCode: 'ABC123' });

      expect(mockSocket.emit).toHaveBeenCalledWith('error', {
        message: 'Session code and User ID are required',
      });
    });

    it('should emit error if session not found', async () => {
      mockPrisma.session.findUnique.mockResolvedValue(null);

      await sessionManager.joinSession(mockSocket, {
        sessionCode: 'ABC123',
        userId: 'user-123',
      });

      expect(mockSocket.emit).toHaveBeenCalledWith('error', {
        message: 'Session not found',
      });
    });

    it('should emit error if session already started', async () => {
      const mockSession = {
        id: 'session-123',
        code: 'ABC123',
        status: 'active',
        participants: [],
        maxPlayers: 8,
      };

      mockPrisma.session.findUnique.mockResolvedValue(mockSession);

      await sessionManager.joinSession(mockSocket, {
        sessionCode: 'ABC123',
        userId: 'user-123',
      });

      expect(mockSocket.emit).toHaveBeenCalledWith('error', {
        message: 'Session already started',
      });
    });

    it('should emit error if session is full', async () => {
      const mockSession = {
        id: 'session-123',
        code: 'ABC123',
        status: 'waiting',
        participants: Array(8).fill({}), // 8 participants
        maxPlayers: 8,
        host: { id: 'host-123', username: 'host' },
      };

      mockPrisma.session.findUnique.mockResolvedValue(mockSession);

      await sessionManager.joinSession(mockSocket, {
        sessionCode: 'ABC123',
        userId: 'user-123',
      });

      expect(mockSocket.emit).toHaveBeenCalledWith('error', {
        message: 'Session is full',
      });
    });

    it('should successfully join session', async () => {
      const mockSession = {
        id: 'session-123',
        code: 'ABC123',
        status: 'waiting',
        participants: [],
        maxPlayers: 8,
        host: { id: 'host-123', username: 'host' },
      };

      const mockUpdatedSession = {
        ...mockSession,
        participants: [
          {
            id: 'participant-123',
            userId: 'user-123',
            user: { id: 'user-123', username: 'testuser' },
          },
        ],
      };

      mockPrisma.session.findUnique
        .mockResolvedValueOnce(mockSession)
        .mockResolvedValueOnce(mockUpdatedSession);
      mockPrisma.sessionParticipant.findUnique.mockResolvedValue(null);
      mockPrisma.sessionParticipant.create.mockResolvedValue({
        id: 'participant-123',
        userId: 'user-123',
        user: { id: 'user-123', username: 'testuser' },
      });

      await sessionManager.joinSession(mockSocket, {
        sessionCode: 'ABC123',
        userId: 'user-123',
      });

      expect(mockSocket.join).toHaveBeenCalledWith('ABC123');
      expect(mockSocket.sessionCode).toBe('ABC123');
      expect(mockSocket.sessionId).toBe('session-123');
      expect(mockSocket.userId).toBe('user-123');
      expect(mockIo.to).toHaveBeenCalledWith('ABC123');
      expect(mockIo.emit).toHaveBeenCalledWith('session_updated', mockUpdatedSession);
    });

    it('should not create duplicate participant if already exists', async () => {
      const mockSession = {
        id: 'session-123',
        code: 'ABC123',
        status: 'waiting',
        participants: [],
        maxPlayers: 8,
        host: { id: 'host-123', username: 'host' },
      };

      const mockParticipant = {
        id: 'participant-123',
        userId: 'user-123',
        user: { id: 'user-123', username: 'testuser' },
      };

      const mockUpdatedSession = {
        ...mockSession,
        participants: [mockParticipant],
      };

      mockPrisma.session.findUnique
        .mockResolvedValueOnce(mockSession)
        .mockResolvedValueOnce(mockUpdatedSession);
      mockPrisma.sessionParticipant.findUnique.mockResolvedValue(mockParticipant);

      await sessionManager.joinSession(mockSocket, {
        sessionCode: 'ABC123',
        userId: 'user-123',
      });

      expect(mockPrisma.sessionParticipant.create).not.toHaveBeenCalled();
      expect(mockSocket.join).toHaveBeenCalledWith('ABC123');
    });
  });

  describe('leaveSession', () => {
    it('should return early if sessionId or userId is missing', async () => {
      await sessionManager.leaveSession(mockSocket, {});
      await sessionManager.leaveSession(mockSocket, { sessionId: 'session-123' });
      await sessionManager.leaveSession(mockSocket, { userId: 'user-123' });

      expect(mockPrisma.sessionParticipant.deleteMany).not.toHaveBeenCalled();
    });

    it('should successfully leave session', async () => {
      const mockSession = {
        id: 'session-123',
        code: 'ABC123',
      };

      const mockUpdatedSession = {
        ...mockSession,
        participants: [],
        host: { id: 'host-123', username: 'host' },
      };

      mockPrisma.session.findUnique
        .mockResolvedValueOnce(mockSession)
        .mockResolvedValueOnce(mockUpdatedSession);
      mockPrisma.sessionParticipant.deleteMany.mockResolvedValue({ count: 1 });

      await sessionManager.leaveSession(mockSocket, {
        sessionId: 'session-123',
        userId: 'user-123',
      });

      expect(mockPrisma.sessionParticipant.deleteMany).toHaveBeenCalledWith({
        where: {
          sessionId: 'session-123',
          userId: 'user-123',
        },
      });
      expect(mockSocket.leave).toHaveBeenCalledWith('ABC123');
      expect(mockIo.to).toHaveBeenCalledWith('ABC123');
    });
  });

  describe('startMatch', () => {
    beforeEach(() => {
      mockSocket.userId = 'host-123';
      mockSocket.sessionCode = 'ABC123';
    });

    it('should emit error if sessionId is missing', async () => {
      await sessionManager.startMatch(mockSocket, {});

      expect(mockSocket.emit).toHaveBeenCalledWith('error', {
        message: 'Session ID is required',
      });
    });

    it('should emit error if session not found', async () => {
      mockPrisma.session.findUnique.mockResolvedValue(null);

      await sessionManager.startMatch(mockSocket, { sessionId: 'session-123' });

      expect(mockSocket.emit).toHaveBeenCalledWith('error', {
        message: 'Session not found',
      });
    });

    it('should emit error if user is not host', async () => {
      const mockSession = {
        id: 'session-123',
        hostId: 'host-123',
        participants: [{}, {}],
      };

      mockSocket.userId = 'user-456';
      mockPrisma.session.findUnique.mockResolvedValue(mockSession);

      await sessionManager.startMatch(mockSocket, { sessionId: 'session-123' });

      expect(mockSocket.emit).toHaveBeenCalledWith('error', {
        message: 'Only host can start match',
      });
    });

    it('should emit error if less than 2 players', async () => {
      const mockSession = {
        id: 'session-123',
        hostId: 'host-123',
        participants: [{}], // Only 1 participant
      };

      mockPrisma.session.findUnique.mockResolvedValue(mockSession);

      await sessionManager.startMatch(mockSocket, { sessionId: 'session-123' });

      expect(mockSocket.emit).toHaveBeenCalledWith('error', {
        message: 'Minimum 2 players required',
      });
    });

    it('should successfully start match', async () => {
      const mockSession = {
        id: 'session-123',
        hostId: 'host-123',
        participants: [{}, {}], // 2 participants
      };

      const mockRound = {
        id: 'round-123',
        sessionId: 'session-123',
        roundNumber: 1,
        status: 'waiting',
      };

      mockPrisma.session.findUnique.mockResolvedValue(mockSession);
      mockPrisma.session.update.mockResolvedValue(mockSession);
      mockPrisma.round.create.mockResolvedValue(mockRound);

      // Mock setTimeout to execute immediately
      jest.useFakeTimers();
      await sessionManager.startMatch(mockSocket, { sessionId: 'session-123' });

      expect(mockPrisma.session.update).toHaveBeenCalledWith({
        where: { id: 'session-123' },
        data: { status: 'active' },
      });
      expect(mockPrisma.round.create).toHaveBeenCalledWith({
        data: {
          sessionId: 'session-123',
          roundNumber: 1,
          status: 'waiting',
        },
      });
      expect(mockIo.to).toHaveBeenCalledWith('ABC123');
      expect(mockIo.emit).toHaveBeenCalledWith('match_started', {
        sessionId: 'session-123',
      });

      jest.advanceTimersByTime(3000);
      jest.useRealTimers();
    });
  });

  describe('submitVote', () => {
    beforeEach(() => {
      mockSocket.sessionId = 'session-123';
      mockSocket.userId = 'user-123';
    });

    it('should emit error if roundId is missing', async () => {
      await sessionManager.submitVote(mockSocket, { songId: 'song-123' });

      expect(mockSocket.emit).toHaveBeenCalledWith('error', {
        message: 'Round ID and Song ID are required',
      });
    });

    it('should emit error if songId is missing', async () => {
      await sessionManager.submitVote(mockSocket, { roundId: 'round-123' });

      expect(mockSocket.emit).toHaveBeenCalledWith('error', {
        message: 'Round ID and Song ID are required',
      });
    });

    it('should emit error if participant not found', async () => {
      mockPrisma.sessionParticipant.findFirst.mockResolvedValue(null);

      await sessionManager.submitVote(mockSocket, {
        roundId: 'round-123',
        songId: 'song-123',
      });

      expect(mockSocket.emit).toHaveBeenCalledWith('error', {
        message: 'Participant not found',
      });
    });

    it('should successfully submit vote', async () => {
      const mockParticipant = {
        id: 'participant-123',
        sessionId: 'session-123',
        userId: 'user-123',
      };

      const mockVote = {
        id: 'vote-123',
        sessionId: 'session-123',
        userId: 'user-123',
        songId: 'song-123',
        round: 'round-123',
      };

      mockPrisma.sessionParticipant.findFirst.mockResolvedValue(mockParticipant);
      mockPrisma.vote.upsert.mockResolvedValue(mockVote);

      await sessionManager.submitVote(mockSocket, {
        roundId: 'round-123',
        songId: 'song-123',
      });

      expect(mockPrisma.vote.upsert).toHaveBeenCalled();
      expect(mockSocket.emit).toHaveBeenCalledWith('vote_submitted', {
        voteId: 'vote-123',
      });
    });
  });

  describe('endRound', () => {
    it('should calculate winner correctly', async () => {
      const mockSession = {
        id: 'session-123',
        code: 'ABC123',
      };

      const mockRound = {
        id: 'round-123',
        sessionId: 'session-123',
        roundNumber: 1,
        songs: [],
      };

      const mockVotes = [
        { songId: 'song-1', userId: 'user-1' },
        { songId: 'song-1', userId: 'user-2' },
        { songId: 'song-2', userId: 'user-3' },
      ];

      const mockWinningSong = {
        id: 'song-1',
        submittedBy: 'user-123',
      };

      const mockParticipants = [
        { id: 'participant-1', userId: 'user-123', score: 0, user: { username: 'user1' } },
      ];

      mockPrisma.session.findUnique.mockResolvedValue(mockSession);
      mockPrisma.round.findFirst.mockResolvedValue(mockRound);
      mockPrisma.vote.findMany.mockResolvedValue(mockVotes);
      mockPrisma.song.findUnique.mockResolvedValue(mockWinningSong);
      mockPrisma.sessionParticipant.update.mockResolvedValue({});
      mockPrisma.sessionParticipant.findMany.mockResolvedValue(mockParticipants);
      mockPrisma.round.update.mockResolvedValue(mockRound);

      jest.useFakeTimers();
      await sessionManager.endRound('session-123', 1);

      expect(mockPrisma.vote.findMany).toHaveBeenCalledWith({
        where: {
          sessionId: 'session-123',
          round: 1,
        },
      });

      expect(mockPrisma.sessionParticipant.update).toHaveBeenCalledWith({
        where: {
          sessionId_userId: {
            sessionId: 'session-123',
            userId: 'user-123',
          },
        },
        data: {
          score: { increment: 1 },
        },
      });

      expect(mockIo.to).toHaveBeenCalledWith('ABC123');
      expect(mockIo.emit).toHaveBeenCalledWith('round_ended', expect.objectContaining({
        roundNumber: 1,
        winningSongId: 'song-1',
        voteCounts: expect.objectContaining({
          'song-1': 2,
          'song-2': 1,
        }),
      }));

      jest.useRealTimers();
    });
  });

  describe('handleDisconnect', () => {
    it('should call leaveSession when socket disconnects', async () => {
      mockSocket.sessionId = 'session-123';
      mockSocket.userId = 'user-123';

      const leaveSessionSpy = jest.spyOn(sessionManager, 'leaveSession');

      sessionManager.handleDisconnect(mockSocket);

      expect(leaveSessionSpy).toHaveBeenCalledWith(mockSocket, {
        sessionId: 'session-123',
        userId: 'user-123',
      });
    });

    it('should not call leaveSession if socket has no session info', () => {
      const leaveSessionSpy = jest.spyOn(sessionManager, 'leaveSession');

      sessionManager.handleDisconnect(mockSocket);

      expect(leaveSessionSpy).not.toHaveBeenCalled();
    });
  });
});

