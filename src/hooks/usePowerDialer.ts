/**
 * frontend/src/hooks/usePowerDialer.ts
 *
 * State machine for the High-Velocity Power Dialer.
 * Manages auto-dial countdowns, AMD auto-advance, and in-call vs terminal actions.
 */

import { useState, useEffect, useRef, useCallback } from 'preact/hooks';

interface Lead {
  id: string;
  owner_name: string;
  owner_phone: string;
  address: string;
  list_id: string;
}

interface UsePowerDialerProps {
  queue: Lead[];
  makeCall: (phone: string, options?: any) => Promise<void>;
  hangup: () => void;
  voiceStatus: string; // 'uninitialized' | 'ready' | 'dialing' | 'ringing' | 'connected' | 'error'
}

export function usePowerDialer({ queue, makeCall, hangup, voiceStatus }: UsePowerDialerProps) {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [autoDialEnabled, setAutoDialEnabled] = useState(true);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [inCallActionTaken, setInCallActionTaken] = useState(false);

  const prevVoiceStatusRef = useRef(voiceStatus);
  const countdownTimerRef = useRef<number | null>(null);

  const currentLead = queue[currentIndex] || null;

  // Clear countdown timer
  const clearTimer = () => {
    if (countdownTimerRef.current) {
      clearInterval(countdownTimerRef.current);
      countdownTimerRef.current = null;
    }
    setCountdown(null);
  };

  // 1. Advance to Next Lead in Queue
  const advanceToNext = useCallback(() => {
    clearTimer();
    setInCallActionTaken(false);
    
    if (currentIndex < queue.length - 1) {
      setCurrentIndex((prev) => prev + 1);
    }
  }, [currentIndex, queue.length]);

  // 2. Trigger Auto-Dial Countdown (3 seconds)
  const startAutoAdvanceCountdown = useCallback(() => {
    if (!autoDialEnabled) return;

    clearTimer();
    let secondsLeft = 3;
    setCountdown(secondsLeft);

    countdownTimerRef.current = window.setInterval(() => {
      secondsLeft -= 1;
      if (secondsLeft <= 0) {
        clearTimer();
        advanceToNext();
      } else {
        setCountdown(secondsLeft);
      }
    }, 1000);
  }, [autoDialEnabled, advanceToNext]);

  // 3. Listen for WebRTC Call Disconnection (e.g., AMD VM Drop or Seller Hangup)
  useEffect(() => {
    const prevStatus = prevVoiceStatusRef.current;
    
    // If call transitioned from 'connected' or 'ringing' -> 'ready'
    if ((prevStatus === 'connected' || prevStatus === 'ringing' || prevStatus === 'dialing') && voiceStatus === 'ready') {
      // If no live in-call wrap-up is currently open, trigger auto-advance countdown
      if (!inCallActionTaken) {
        startAutoAdvanceCountdown();
      }
    }

    prevVoiceStatusRef.current = voiceStatus;
  }, [voiceStatus, inCallActionTaken, startAutoAdvanceCountdown]);

  // 4. Auto-dial current lead when index changes (if autoDial is ON and line is ready)
  useEffect(() => {
    if (autoDialEnabled && currentLead && voiceStatus === 'ready' && countdown === null) {
      makeCall(currentLead.owner_phone, { leadId: currentLead.id });
    }
  }, [currentIndex]);

  // Actions
  const handleInCallActionComplete = () => {
    // Keeps call alive, marks that an action was taken, and displays "Next Lead" button
    setInCallActionTaken(true);
  };

  const handleNextLeadClick = () => {
    // Executed when operator clicks "Next Lead ➔" after an in-call action
    hangup();
    advanceToNext();
  };

  const handleTerminalDisposition = (disposition: string) => {
    // Executed for Qualify, Dead, or manual No Answer
    hangup();
    // (Database update fetch call executed here)
    startAutoAdvanceCountdown();
  };

  return {
    currentLead,
    currentIndex,
    totalLeads: queue.length,
    autoDialEnabled,
    setAutoDialEnabled,
    countdown,
    inCallActionTaken,
    clearTimer,
    advanceToNext,
    handleInCallActionComplete,
    handleNextLeadClick,
    handleTerminalDisposition,
  };
}