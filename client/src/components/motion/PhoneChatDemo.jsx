import React, { useState, useEffect, useRef } from 'react';
import { DeviceAvatar } from '../avatar/DeviceAvatar.jsx';
import { Check, Send, Archive } from 'lucide-react';
import './phoneDemo.css';

/**
 * PhoneChatDemo Component
 * Scripted generic phone chat demonstration displaying real-time file sharing,
 * verified transfer progress, responsive bubbles and typing indicators.
 * Pauses when tab is hidden or off-screen. Completely accessible via text alternative.
 */
export function PhoneChatDemo() {
  const containerRef = useRef(null);
  const messagesScrollRef = useRef(null);
  const [isVisible, setIsVisible] = useState(false);
  const [isTabActive, setIsTabActive] = useState(true);

  // Scripted conversation timeline step:
  // 0: Initial
  // 1: Sent file "trip-photos.zip" (progress 0..100%)
  // 2: Received reply "Got it, thanks!"
  // 3: Sent message "Sending design specs too"
  // 4: Peer typing dots indicator
  // 5: Received message "Looks super crisp on iPad"
  // 6: Loop pause (3s) -> resets to 0
  const [step, setStep] = useState(1);
  const [fileProgress, setFileProgress] = useState(0);
  const [isVerified, setIsVerified] = useState(false);

  // Track IntersectionObserver visibility
  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setIsVisible(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        setIsVisible(entry.isIntersecting);
      },
      { threshold: 0.15 }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Track tab visibility
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const handleVisibility = () => {
      setIsTabActive(!document.hidden);
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, []);

  // Auto-scroll chat messages when conversation advances
  useEffect(() => {
    if (messagesScrollRef.current) {
      messagesScrollRef.current.scrollTo({
        top: messagesScrollRef.current.scrollHeight,
        behavior: 'smooth'
      });
    }
  }, [step, fileProgress]);

  // Scripted timeline execution engine
  useEffect(() => {
    if (!isVisible || !isTabActive) return;

    let timer;

    if (step === 0) {
      // Short reset pause
      setFileProgress(0);
      setIsVerified(false);
      timer = setTimeout(() => setStep(1), 600);
    } else if (step === 1) {
      // Progress bar fill from 0 to 100% over 1.4s
      const interval = setInterval(() => {
        setFileProgress((prev) => {
          if (prev >= 100) {
            clearInterval(interval);
            setIsVerified(true);
            timer = setTimeout(() => setStep(2), 600);
            return 100;
          }
          return prev + 10;
        });
      }, 130);

      return () => {
        clearInterval(interval);
        clearTimeout(timer);
      };
    } else if (step === 2) {
      // Received reply: "Got it"
      timer = setTimeout(() => setStep(3), 1100);
    } else if (step === 3) {
      // Sent bubble: "Sending design specs too"
      timer = setTimeout(() => setStep(4), 1000);
    } else if (step === 4) {
      // Peer typing indicator
      timer = setTimeout(() => setStep(5), 1500);
    } else if (step === 5) {
      // Received bubble: "Looks super crisp on iPad"
      // Wait 3 seconds per specification, then loop back
      timer = setTimeout(() => setStep(0), 3200);
    }

    return () => clearTimeout(timer);
  }, [step, isVisible, isTabActive]);

  return (
    <div ref={containerRef} className="phone-demo-wrapper">
      {/* Screen reader text alternative describing the entire scripted demo */}
      <div className="sr-only">
        Example conversation demonstrating file transfer and chat between a PC and phone.
        A 24 MB file named trip-photos.zip is sent, verified chunk-by-chunk, followed by
        instant messaging with typing indicators.
      </div>

      {/* Visual generic phone frame (no notch or brand lookalike) */}
      <div className="phone-demo-frame" aria-hidden="true">
        <div className="phone-demo-screen">
          {/* Subtle speaker pill */}
          <div className="phone-demo-notch-bar">
            <div className="phone-demo-speaker" />
          </div>

          {/* Header with peer device avatar & status */}
          <div className="phone-demo-header">
            <div className="phone-demo-peer-info">
              <DeviceAvatar name="MacBook Pro" size={32} mood="happy" alt="MacBook Pro" />
              <div className="phone-demo-peer-meta">
                <span className="phone-demo-peer-name">MacBook Pro</span>
                <span className="phone-demo-peer-status">
                  <span className="phone-demo-status-dot" />
                  Direct P2P
                </span>
              </div>
            </div>
            <div className="chat-day-chip" style={{ margin: 0, fontSize: '0.64rem', padding: '2px 8px' }}>
              Today
            </div>
          </div>

          {/* Messages timeline */}
          <div ref={messagesScrollRef} className="phone-demo-messages">
            {/* Step 1+: Sent file bubble */}
            {step >= 1 && (
              <div className="phone-demo-file-bubble phone-demo-bubble-enter">
                <div className="phone-demo-file-row">
                  <div className="phone-demo-file-icon">
                    <Archive size={18} strokeWidth={2} />
                  </div>
                  <div className="phone-demo-file-details">
                    <span className="phone-demo-file-name">trip-photos.zip</span>
                    <span className="phone-demo-file-size">24.0 MB</span>
                  </div>
                </div>

                {/* Transfer Progress bar */}
                <div className="phone-demo-progress-track">
                  <div
                    className="phone-demo-progress-fill"
                    style={{ width: `${fileProgress}%` }}
                  />
                </div>

                {isVerified && (
                  <div className="phone-demo-verified-chip">
                    <Check size={12} strokeWidth={2.5} />
                    <span>Verified chunk-by-chunk</span>
                  </div>
                )}
              </div>
            )}

            {/* Step 2+: Received reply "Got it" */}
            {step >= 2 && (
              <div className="chat-bubble-base chat-bubble-received phone-demo-bubble-enter">
                Got it, thanks!
              </div>
            )}

            {/* Step 3+: Sent message */}
            {step >= 3 && (
              <div className="chat-bubble-base chat-bubble-sent phone-demo-bubble-enter">
                Sending design specs too
              </div>
            )}

            {/* Step 4: Typing dots indicator */}
            {step === 4 && (
              <div className="chat-typing-dots phone-demo-bubble-enter">
                <span className="chat-typing-dot" />
                <span className="chat-typing-dot" />
                <span className="chat-typing-dot" />
              </div>
            )}

            {/* Step 5+: Received message */}
            {step >= 5 && (
              <div className="chat-bubble-base chat-bubble-received phone-demo-bubble-enter">
                Looks super crisp on iPad
              </div>
            )}
          </div>

          {/* Bottom Composer Mock */}
          <div className="phone-demo-composer">
            <div className="phone-demo-composer-input">
              Type a message...
            </div>
            <div className="phone-demo-composer-btn">
              <Send size={14} strokeWidth={2.2} />
            </div>
          </div>
        </div>
      </div>

      {/* Honest UI Caption */}
      <div className="phone-demo-caption" aria-hidden="true">
        <span style={{ fontSize: '0.85rem' }}>✨</span>
        <span>Example conversation</span>
      </div>
    </div>
  );
}
