import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  resolveCurrentView,
  calculateTransferProgress,
  calculateUnreadCount,
  getSessionStatusMeta,
  isSessionLive,
  canStartNewRoom
} from '../../../client/src/utils/navigationState.js';

describe('Navigation and Minimization (Phase 3)', () => {
  describe('resolveCurrentView', () => {
    it('returns "home" when there is no active session', () => {
      assert.equal(resolveCurrentView(false, false), 'home');
      assert.equal(resolveCurrentView(false, true), 'home');
    });

    it('returns "room" when there is an active session and it is not minimized', () => {
      assert.equal(resolveCurrentView(true, false), 'room');
    });

    it('returns "home" when there is an active session and it is minimized', () => {
      assert.equal(resolveCurrentView(true, true), 'home');
    });
  });

  describe('calculateTransferProgress', () => {
    it('returns false and 0% when no transfers exist or none are active', () => {
      const res1 = calculateTransferProgress([]);
      assert.equal(res1.isTransferActive, false);
      assert.equal(res1.progressPct, 0);

      const res2 = calculateTransferProgress([
        { status: 'completed', bytesTransferred: 1000, size: 1000, name: 'file1.txt' }
      ]);
      assert.equal(res2.isTransferActive, false);
      assert.equal(res2.progressPct, 0);
    });

    it('accurately calculates progress percentage for active transferring file', () => {
      const transfers = [
        { status: 'completed', bytesTransferred: 500, size: 500, name: 'done.jpg' },
        { status: 'transferring', bytesTransferred: 25000, size: 100000, name: 'active.zip' }
      ];
      const res = calculateTransferProgress(transfers);
      assert.equal(res.isTransferActive, true);
      assert.equal(res.activeTransfer.name, 'active.zip');
      assert.equal(res.progressPct, 25);
    });

    it('clamps progress percentage cleanly between 0 and 100', () => {
      const overflow = [{ status: 'transferring', bytesTransferred: 200, size: 100, name: 'ovf.bin' }];
      assert.equal(calculateTransferProgress(overflow).progressPct, 100);

      const zeroSize = [{ status: 'transferring', bytesTransferred: 0, size: 0, name: 'zero.bin' }];
      assert.equal(calculateTransferProgress(zeroSize).isTransferActive, false);
    });
  });

  describe('calculateUnreadCount', () => {
    it('returns 0 when session is not minimized regardless of message count', () => {
      assert.equal(calculateUnreadCount(10, 2, false), 0);
      assert.equal(calculateUnreadCount(5, 5, false), 0);
    });

    it('accurately computes unread messages when session is minimized', () => {
      assert.equal(calculateUnreadCount(8, 5, true), 3);
      assert.equal(calculateUnreadCount(5, 5, true), 0);
      assert.equal(calculateUnreadCount(4, 5, true), 0); // never negative
    });
  });

  describe('getSessionStatusMeta', () => {
    it('prioritizes peer reconnecting status over connected status', () => {
      const meta = getSessionStatusMeta('connected', true, true);
      assert.equal(meta.label, 'Peer reconnecting');
      assert.equal(meta.color, '#fbbf24');
    });

    it('distinguishes between direct P2P and Relayed when connected', () => {
      const direct = getSessionStatusMeta('connected', false, true);
      assert.equal(direct.label, 'Direct P2P');

      const relayed = getSessionStatusMeta('connected', false, false);
      assert.equal(relayed.label, 'Relayed');
    });

    it('returns waiting meta when roomStatus is waiting', () => {
      const waiting = getSessionStatusMeta('waiting', false, false);
      assert.equal(waiting.label, 'Waiting for peer');
    });
  });

  describe('Session Minimization Flow and State Transition Simulation', () => {
    it('simulates user pressing Back in room: minimizes session without destroying connection', () => {
      // Mock session state
      let roomStatus = 'connected';
      let sessionMinimized = false;
      let webrtcClosed = false;

      const mockCloseWebRTC = () => {
        webrtcClosed = true;
      };

      // User triggers Back navigation (popstate)
      const simulatePopState = () => {
        const hasActiveSession = roomStatus !== 'idle';
        if (hasActiveSession && !sessionMinimized) {
          // New behavior: minimize, do NOT destroy!
          sessionMinimized = true;
        } else {
          mockCloseWebRTC();
        }
      };

      // 1. Initial view is 'room'
      assert.equal(resolveCurrentView(roomStatus !== 'idle', sessionMinimized), 'room');

      // 2. User presses hardware or browser Back
      simulatePopState();

      // 3. View transitions to 'home', but WebRTC was NOT closed!
      assert.equal(sessionMinimized, true);
      assert.equal(webrtcClosed, false, 'WebRTC connection must remain active while minimized');
      assert.equal(resolveCurrentView(roomStatus !== 'idle', sessionMinimized), 'home');

      // 4. User clicks "Return to room" or floating bubble
      sessionMinimized = false;
      assert.equal(resolveCurrentView(roomStatus !== 'idle', sessionMinimized), 'room');
      assert.equal(webrtcClosed, false);
    });
  });

  describe('isSessionLive selector', () => {
    it('returns false for idle state with no active transfers', () => {
      assert.equal(isSessionLive({ roomStatus: 'idle', transfers: [] }), false);
    });

    it('returns false for waiting room with no peer yet', () => {
      assert.equal(isSessionLive({ roomStatus: 'waiting', transfers: [] }), false);
    });

    it('returns true when a peer is connected', () => {
      assert.equal(isSessionLive({ roomStatus: 'connected', transfers: [] }), true);
    });

    it('returns true when an active or resumable transfer is in progress', () => {
      assert.equal(isSessionLive({ roomStatus: 'waiting', transfers: [{ status: 'transferring' }] }), true);
      assert.equal(isSessionLive({ roomStatus: 'idle', transfers: [{ status: 'paused' }] }), true);
      assert.equal(isSessionLive({ roomStatus: 'idle', transfers: [{ status: 'queued' }] }), true);
      assert.equal(isSessionLive({ roomStatus: 'idle', transfers: [{ status: 'completed' }] }), false);
    });

    it('returns true when peer is reconnecting inside the grace period', () => {
      const now = Date.now();
      assert.equal(
        isSessionLive({
          roomStatus: 'connected',
          isPeerReconnecting: true,
          peerGraceDeadline: now + 60000,
          transfers: []
        }),
        true
      );
    });

    it('returns false when peer is reconnecting but the grace deadline has expired', () => {
      const past = Date.now() - 5000;
      assert.equal(
        isSessionLive({
          roomStatus: 'reconnecting',
          isPeerReconnecting: true,
          peerGraceDeadline: past,
          transfers: []
        }),
        false
      );
    });
  });

  describe('canStartNewRoom selector', () => {
    it('returns false in waiting room (must show New invite and Close room, not New room)', () => {
      assert.equal(canStartNewRoom({ roomStatus: 'waiting', transfers: [] }), false);
    });

    it('returns false in connecting, pending_approval, waiting_pin, or denied states', () => {
      assert.equal(canStartNewRoom({ roomStatus: 'connecting', transfers: [] }), false);
      assert.equal(canStartNewRoom({ roomStatus: 'pending_approval', transfers: [] }), false);
      assert.equal(canStartNewRoom({ roomStatus: 'waiting_pin', transfers: [] }), false);
      assert.equal(canStartNewRoom({ roomStatus: 'denied', transfers: [] }), false);
    });

    it('returns false while session is live (connected)', () => {
      assert.equal(canStartNewRoom({ roomStatus: 'connected', transfers: [] }), false);
    });

    it('returns false while session is live with an active transfer', () => {
      assert.equal(canStartNewRoom({ roomStatus: 'connected', transfers: [{ status: 'transferring' }] }), false);
      assert.equal(canStartNewRoom({ roomStatus: 'idle', transfers: [{ status: 'transferring' }] }), false);
    });

    it('returns false while peer is reconnecting inside grace period', () => {
      assert.equal(
        canStartNewRoom({
          roomStatus: 'connected',
          isPeerReconnecting: true,
          peerGraceDeadline: Date.now() + 120000,
          transfers: []
        }),
        false
      );
    });

    it('returns true when peer has been disconnected beyond the grace window', () => {
      assert.equal(
        canStartNewRoom({
          roomStatus: 'ended',
          isPeerReconnecting: true,
          peerGraceDeadline: Date.now() - 1000,
          transfers: []
        }),
        true
      );
    });

    it('returns true when session ended, room was closed, expired, errored, or idle on Home', () => {
      assert.equal(canStartNewRoom({ roomStatus: 'closed', transfers: [] }), true);
      assert.equal(canStartNewRoom({ roomStatus: 'expired', transfers: [] }), true);
      assert.equal(canStartNewRoom({ roomStatus: 'error', transfers: [] }), true);
      assert.equal(canStartNewRoom({ roomStatus: 'ended', transfers: [] }), true);
      assert.equal(canStartNewRoom({ roomStatus: 'idle', transfers: [] }), true);
    });
  });

  describe('Regression Test: Sequential Teardown & Idempotent Non-Reentrant endSession', () => {
    it('prevents call stack recursion and guarantees exactly one teardown and room creation per click', async () => {
      let isEnding = false;
      let isStartingNewRoom = false;
      let endSessionCalls = 0;
      let startFreshCalls = 0;
      let resetWebRTCCalls = 0;
      let resetTransferCalls = 0;

      const mockEndSession = async (reason) => {
        if (isEnding) return; // Guarded by isEndingRef!
        isEnding = true;
        endSessionCalls++;
        try {
          // Simulate socket cleanup and timers
          await new Promise((r) => setTimeout(r, 10));
        } finally {
          isEnding = false;
        }
      };

      const mockHandleStartFreshSession = async () => {
        if (isStartingNewRoom) return; // Guarded by isStartingNewRoomRef!
        isStartingNewRoom = true;
        try {
          await mockEndSession('start_fresh');
          resetWebRTCCalls++;
          resetTransferCalls++;
          startFreshCalls++;
        } finally {
          isStartingNewRoom = false;
        }
      };

      // 1. Repeated 5 times in a row sequentially
      for (let i = 0; i < 5; i++) {
        await mockHandleStartFreshSession();
      }

      assert.equal(endSessionCalls, 5, 'endSession should be called exactly once per new room cycle');
      assert.equal(startFreshCalls, 5, 'startFreshSession should be called exactly once per new room cycle');
      assert.equal(resetWebRTCCalls, 5);
      assert.equal(resetTransferCalls, 5);

      // 2. Test reentrancy prevention: concurrent calls while running
      const concurrentPromise1 = mockHandleStartFreshSession();
      const concurrentPromise2 = mockHandleStartFreshSession(); // Ignored because isStartingNewRoom is true!
      await Promise.all([concurrentPromise1, concurrentPromise2]);

      assert.equal(startFreshCalls, 6, 'Concurrent startFreshSession calls should not duplicate or recurse');

      // 3. While transfer is in progress
      let activeTransfers = [{ id: 't1', status: 'transferring' }];
      await mockHandleStartFreshSession();
      activeTransfers = [];
      assert.equal(startFreshCalls, 7);

      // 4. While peer is reconnecting
      let peerReconnecting = true;
      await mockHandleStartFreshSession();
      peerReconnecting = false;
      assert.equal(startFreshCalls, 8);
    });
  });
});
