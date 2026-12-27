import React, { useEffect, useRef, useState } from 'react';
import { Camera, X } from 'lucide-react';
import './qrScanner.css';

/**
 * In-page QR code scanner modal for mobile devices.
 * Uses getUserMedia (rear camera) + native BarcodeDetector API (zero new deps).
 * Stops all camera tracks immediately on close, scan success, or unmount.
 *
 * @param {{
 *   isOpen: boolean,
 *   onClose: () => void,
 *   onScan: (decodedText: string) => void
 * }} props
 */
export function QrScannerModal({ isOpen, onClose, onScan }) {
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const rafRef = useRef(null);
  const handledRef = useRef(false);

  const [status, setStatus] = useState('starting'); // starting | scanning | unsupported | error
  const [errorText, setErrorText] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    handledRef.current = false;
    setErrorText('');

    const hasMedia = typeof navigator !== 'undefined' && navigator.mediaDevices && typeof navigator.mediaDevices.getUserMedia === 'function';
    const hasDetector = typeof window !== 'undefined' && 'BarcodeDetector' in window;

    if (!hasMedia) {
      setStatus('error');
      setErrorText('Camera access is not available in this browser. Open your phone camera app to scan the QR code.');
      return;
    }

    if (!hasDetector) {
      setStatus('unsupported');
      setErrorText('Direct QR scanning is not supported in this browser. Point your phone camera app at the QR code instead.');
      return;
    }

    let cancelled = false;
    let detector = null;

    const stopAll = () => {
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      if (streamRef.current) {
        for (const track of streamRef.current.getTracks()) {
          track.stop();
        }
        streamRef.current = null;
      }
      if (videoRef.current) {
        videoRef.current.srcObject = null;
      }
    };

    const startCamera = async () => {
      try {
        setStatus('starting');
        detector = new window.BarcodeDetector({ formats: ['qr_code'] });

        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false
        });

        if (cancelled) {
          for (const track of stream.getTracks()) track.stop();
          return;
        }

        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
        setStatus('scanning');

        const scanLoop = async () => {
          if (cancelled || handledRef.current) return;
          const video = videoRef.current;
          if (video && video.readyState >= 2) {
            try {
              const codes = await detector.detect(video);
              if (codes && codes.length > 0 && codes[0].rawValue) {
                handledRef.current = true;
                const value = codes[0].rawValue;
                stopAll();
                onScan(value);
                return;
              }
            } catch {
              // Ignore transient frame detection errors
            }
          }
          rafRef.current = requestAnimationFrame(scanLoop);
        };

        rafRef.current = requestAnimationFrame(scanLoop);
      } catch (err) {
        if (cancelled) return;
        setStatus('error');
        if (err?.name === 'NotAllowedError') {
          setErrorText('Camera permission denied. Allow camera access in your browser settings or paste the invite link.');
        } else {
          setErrorText('Could not open the camera. You can still scan with your phone camera app or paste the link.');
        }
      }
    };

    startCamera();

    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        stopAll();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      cancelled = true;
      window.removeEventListener('keydown', onKeyDown);
      stopAll();
    };
  }, [isOpen, onClose, onScan]);

  if (!isOpen) return null;

  return (
    <div
      className="qr-scanner-backdrop"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Scan QR code"
    >
      <div className="qr-scanner-card" onClick={(e) => e.stopPropagation()}>
        <div className="qr-scanner-header">
          <h3 className="qr-scanner-title">
            <Camera size={18} strokeWidth={2} aria-hidden="true" />
            <span>Scan room QR</span>
          </h3>
          <button
            type="button"
            className="qd-icon-btn"
            onClick={onClose}
            aria-label="Close scanner"
          >
            <X size={18} strokeWidth={2} />
          </button>
        </div>

        <div className="qr-scanner-viewport">
          {(status === 'starting' || status === 'scanning') ? (
            <>
              <video ref={videoRef} className="qr-scanner-video" playsInline muted />
              <div className="qr-scanner-reticle" aria-hidden="true" />
            </>
          ) : (
            <div className="qr-scanner-message">
              {errorText}
            </div>
          )}
        </div>

        {status === 'scanning' && (
          <p className="qr-scanner-hint">Point your camera at the QuickDrop QR code on the other device.</p>
        )}

        {status === 'starting' && (
          <p className="qr-scanner-hint">Opening camera…</p>
        )}

        {errorText && (status === 'error' || status === 'unsupported') && (
          <button type="button" className="qd-btn-secondary" onClick={onClose} style={{ width: '100%' }}>
            Close
          </button>
        )}
      </div>
    </div>
  );
}
