import React, { useEffect, useState } from 'react';
import { X, Download, FileText, Film, Music, ZoomIn, ZoomOut, RotateCcw } from 'lucide-react';
import { formatBytes } from '../utils/formatBytes.js';
import { isImageMime, isVideoMime, isAudioMime } from '../utils/fileUtils.js';

/**
 * Universal Mobile-Native Modal Preview for Images, PDFs, Audio, Video, and Text.
 * - Prominent, safe-area-aware Cancel/Close buttons (top floating + bottom mobile dock)
 * - Backdrop click to dismiss
 * - Escape key to dismiss
 * - Zoom controls for images
 * - Mobile thumb-friendly actions
 * 
 * @param {{
 *   isOpen: boolean,
 *   onClose: () => void,
 *   file: { fileName: string, fileSize?: number, downloadUrl?: string, mimeType?: string } | null
 * }} props
 */
export function FilePreviewModal({ isOpen, onClose, file }) {
  const [zoom, setZoom] = useState(1);
  const [textContent, setTextContent] = useState(null);
  const [textLoading, setTextLoading] = useState(false);

  useEffect(() => {
    setZoom(1);
    setTextContent(null);
    setTextLoading(false);

    if (!isOpen || !file || !file.downloadUrl) return;

    const mime = (file.mimeType || '').toLowerCase();
    const name = (file.fileName || '').toLowerCase();
    const isText = mime.startsWith('text/') || /\.(txt|md|json|csv|log|js|html|css|py|rs)$/i.test(name);

    if (isText && file.fileSize && file.fileSize < 500000) {
      setTextLoading(true);
      fetch(file.downloadUrl)
        .then((res) => res.text())
        .then((text) => {
          setTextContent(text);
          setTextLoading(false);
        })
        .catch(() => {
          setTextLoading(false);
        });
    }
  }, [isOpen, file]);

  // Escape key closes modal
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || !file || !file.downloadUrl) return null;

  const mime = (file.mimeType || '').toLowerCase();
  const name = (file.fileName || '').toLowerCase();

  const isImage = isImageMime(mime, name);
  const isVideo = isVideoMime(mime, name);
  const isAudio = isAudioMime(mime, name);
  const isPdf = mime.includes('pdf') || /\.pdf$/i.test(name);

  return (
    <div
      className="file-preview-backdrop"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`Preview of ${file.fileName}`}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 2500,
        backgroundColor: 'rgba(0, 0, 0, 0.92)',
        backdropFilter: 'blur(20px)',
        WebkitBackdropFilter: 'blur(20px)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 'max(16px, env(safe-area-inset-top, 16px)) 16px max(16px, env(safe-area-inset-bottom, 16px))',
        animation: 'fadeIn 0.15s ease',
        boxSizing: 'border-box',
        overflow: 'hidden'
      }}
    >
      {/* 1. Dedicated Floating Cancel / Close Button (Always visible at top-right with safe-area spacing) */}
      <button
        type="button"
        onClick={onClose}
        className="preview-floating-close-btn"
        aria-label="Cancel preview and close"
        title="Cancel and close preview (Esc)"
        style={{
          position: 'fixed',
          top: 'max(14px, env(safe-area-inset-top, 14px))',
          right: 'max(14px, env(safe-area-inset-right, 14px))',
          zIndex: 2600,
          display: 'inline-flex',
          alignItems: 'center',
          gap: '6px',
          height: '40px',
          padding: '0 14px',
          borderRadius: '20px',
          background: 'rgba(239, 68, 68, 0.22)',
          border: '1px solid rgba(239, 68, 68, 0.5)',
          color: '#ffffff',
          fontWeight: 600,
          fontSize: '0.85rem',
          cursor: 'pointer',
          backdropFilter: 'blur(12px)',
          WebkitBackdropFilter: 'blur(12px)',
          boxShadow: '0 4px 16px rgba(0, 0, 0, 0.4)',
          transition: 'all 0.15s ease',
          userSelect: 'none'
        }}
      >
        <X size={18} strokeWidth={2.5} />
        <span>Cancel</span>
      </button>

      {/* 2. Pinned Top Info Bar (Filename & Zoom Controls) */}
      <div
        className="preview-header-bar"
        onClick={(e) => e.stopPropagation()}
        style={{
          position: 'absolute',
          top: 'max(14px, env(safe-area-inset-top, 14px))',
          left: 'max(14px, env(safe-area-inset-left, 14px))',
          right: 'calc(100px + max(14px, env(safe-area-inset-right, 14px)))',
          display: 'flex',
          alignItems: 'center',
          gap: '10px',
          background: 'rgba(20, 22, 30, 0.85)',
          backdropFilter: 'blur(16px)',
          WebkitBackdropFilter: 'blur(16px)',
          border: '1px solid rgba(255, 255, 255, 0.12)',
          borderRadius: '20px',
          padding: '6px 14px',
          zIndex: 2550,
          color: '#fff',
          maxWidth: 'calc(100vw - 140px)',
          boxSizing: 'border-box'
        }}
      >
        <div style={{ minWidth: 0, flex: 1 }}>
          <div
            style={{
              fontWeight: 600,
              fontSize: '0.85rem',
              color: '#fff',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis'
            }}
            title={file.fileName}
          >
            {file.fileName}
          </div>
          {file.fileSize && (
            <div style={{ fontSize: '0.72rem', color: 'rgba(255, 255, 255, 0.65)' }}>
              {formatBytes(file.fileSize)}
            </div>
          )}
        </div>

        {/* Zoom Controls for Images */}
        {isImage && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexShrink: 0 }}>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(z + 0.25, 3))}
              className="btn-icon"
              style={{ width: '30px', height: '30px', color: '#fff', background: 'rgba(255,255,255,0.1)', borderRadius: '50%' }}
              title="Zoom in"
              aria-label="Zoom in"
            >
              <ZoomIn size={15} />
            </button>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(z - 0.25, 0.5))}
              className="btn-icon"
              style={{ width: '30px', height: '30px', color: '#fff', background: 'rgba(255,255,255,0.1)', borderRadius: '50%' }}
              title="Zoom out"
              aria-label="Zoom out"
            >
              <ZoomOut size={15} />
            </button>
            {zoom !== 1 && (
              <button
                type="button"
                onClick={() => setZoom(1)}
                className="btn-icon"
                style={{ width: '30px', height: '30px', color: '#fff', background: 'rgba(255,255,255,0.1)', borderRadius: '50%' }}
                title="Reset zoom"
                aria-label="Reset zoom"
              >
                <RotateCcw size={13} />
              </button>
            )}
          </div>
        )}
      </div>

      {/* 3. Main Content Viewer Area */}
      <div
        className="preview-content-box"
        onClick={(e) => e.stopPropagation()}
        style={{
          flex: 1,
          width: '100%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          overflow: isImage ? 'auto' : 'hidden',
          margin: '64px 0 74px',
          minHeight: 0
        }}
      >
        {isImage && (
          <img
            src={file.downloadUrl}
            alt={file.fileName}
            style={{
              maxWidth: '92vw',
              maxHeight: 'calc(100vh - 160px)',
              transform: `scale(${zoom})`,
              transformOrigin: 'center center',
              transition: 'transform 0.15s ease',
              borderRadius: '8px',
              objectFit: 'contain',
              boxShadow: '0 20px 60px rgba(0,0,0,0.6)'
            }}
          />
        )}

        {isPdf && (
          <div
            style={{
              background: 'rgba(24, 26, 36, 0.95)',
              padding: '36px 28px',
              borderRadius: '16px',
              border: '1px solid rgba(255,255,255,0.15)',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: '16px',
              width: 'min(380px, 90vw)',
              boxShadow: '0 20px 60px rgba(0,0,0,0.6)',
              textAlign: 'center'
            }}
          >
            <div
              style={{
                width: '64px',
                height: '64px',
                borderRadius: '50%',
                background: 'linear-gradient(135deg, #ef4444, #dc2626)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#fff',
                boxShadow: '0 8px 24px rgba(239, 68, 68, 0.35)'
              }}
            >
              <FileText size={32} />
            </div>
            <div>
              <div style={{ fontWeight: 600, fontSize: '1rem', color: '#fff', wordBreak: 'break-all' }}>{file.fileName}</div>
              {file.fileSize && <div style={{ fontSize: '0.8rem', color: 'rgba(255,255,255,0.65)', marginTop: '4px' }}>{formatBytes(file.fileSize)}</div>}
            </div>
            <a
              href={file.downloadUrl}
              download={file.fileName}
              rel="noopener"
              className="btn btn-primary"
              style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', padding: '10px 20px', borderRadius: '12px', marginTop: '8px', textDecoration: 'none' }}
            >
              <Download size={16} />
              <span>Save PDF to device</span>
            </a>
          </div>
        )}

        {isVideo && (
          <video
            controls
            autoPlay
            src={file.downloadUrl}
            style={{
              maxWidth: '92vw',
              maxHeight: 'calc(100vh - 170px)',
              borderRadius: '12px',
              background: '#000',
              boxShadow: '0 20px 60px rgba(0,0,0,0.6)'
            }}
          />
        )}

        {isAudio && (
          <div
            style={{
              background: 'rgba(24, 26, 36, 0.95)',
              padding: '28px 24px',
              borderRadius: '16px',
              border: '1px solid rgba(255,255,255,0.15)',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: '16px',
              width: 'min(360px, 90vw)',
              boxShadow: '0 20px 60px rgba(0,0,0,0.6)'
            }}
          >
            <div
              style={{
                width: '60px',
                height: '60px',
                borderRadius: '50%',
                background: 'linear-gradient(135deg, #6366f1, #8b5cf6)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#fff',
                boxShadow: '0 8px 24px rgba(99, 102, 241, 0.35)'
              }}
            >
              <Music size={30} />
            </div>
            <div style={{ textAlign: 'center', color: '#fff' }}>
              <div style={{ fontWeight: 600, fontSize: '0.95rem' }}>{file.fileName}</div>
              {file.fileSize && <div style={{ fontSize: '0.78rem', color: 'rgba(255,255,255,0.6)', marginTop: '4px' }}>{formatBytes(file.fileSize)}</div>}
            </div>
            <audio controls autoPlay src={file.downloadUrl} style={{ width: '100%', marginTop: '6px' }} />
          </div>
        )}

        {!isImage && !isPdf && !isVideo && !isAudio && textContent !== null && (
          <div
            style={{
              width: '92vw',
              maxWidth: '800px',
              maxHeight: 'calc(100vh - 170px)',
              background: 'rgba(16, 18, 26, 0.95)',
              border: '1px solid rgba(255,255,255,0.15)',
              borderRadius: '12px',
              padding: '16px',
              overflow: 'auto',
              color: '#e2e8f0',
              fontFamily: 'var(--font-mono, monospace)',
              fontSize: '0.82rem',
              whiteSpace: 'pre-wrap',
              wordBreak: 'break-word',
              boxShadow: '0 20px 60px rgba(0,0,0,0.6)'
            }}
          >
            {textContent}
          </div>
        )}

        {!isImage && !isPdf && !isVideo && !isAudio && textContent === null && (
          <div
            style={{
              background: 'rgba(24, 26, 36, 0.95)',
              padding: '32px 24px',
              borderRadius: '16px',
              border: '1px solid rgba(255,255,255,0.15)',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: '14px',
              textAlign: 'center',
              color: '#fff',
              maxWidth: '360px',
              boxShadow: '0 20px 60px rgba(0,0,0,0.6)'
            }}
          >
            <FileText size={44} strokeWidth={1.5} style={{ color: 'var(--color-text-secondary, #94a3b8)' }} />
            <div>
              <div style={{ fontWeight: 600, fontSize: '1rem', marginBottom: '4px' }}>{file.fileName}</div>
              <div style={{ fontSize: '0.82rem', color: 'rgba(255,255,255,0.65)' }}>
                {textLoading ? 'Loading preview...' : 'Direct preview is not available for this format. You can download and view it on your device.'}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* 4. Bottom Thumb Action Bar (Cancel Preview & Save File) */}
      <div
        className="preview-bottom-dock"
        onClick={(e) => e.stopPropagation()}
        style={{
          position: 'fixed',
          bottom: 'max(14px, env(safe-area-inset-bottom, 14px))',
          left: '50%',
          transform: 'translateX(-50%)',
          display: 'flex',
          alignItems: 'center',
          gap: '12px',
          width: 'min(380px, calc(100vw - 28px))',
          zIndex: 2600
        }}
      >
        <button
          type="button"
          onClick={onClose}
          className="btn btn-secondary"
          style={{
            flex: 1,
            height: '44px',
            borderRadius: '22px',
            fontSize: '0.88rem',
            fontWeight: 600,
            gap: '8px',
            background: 'rgba(30, 32, 44, 0.9)',
            borderColor: 'rgba(255, 255, 255, 0.18)',
            color: '#ffffff',
            boxShadow: '0 8px 24px rgba(0,0,0,0.5)',
            backdropFilter: 'blur(12px)',
            WebkitBackdropFilter: 'blur(12px)'
          }}
        >
          <X size={18} strokeWidth={2.5} />
          <span>Cancel Preview</span>
        </button>

        <a
          href={file.downloadUrl}
          download={file.fileName}
          rel="noopener"
          className="btn btn-primary"
          style={{
            flex: 1,
            height: '44px',
            borderRadius: '22px',
            fontSize: '0.88rem',
            fontWeight: 600,
            gap: '8px',
            boxShadow: '0 8px 24px rgba(0,0,0,0.5)'
          }}
        >
          <Download size={18} strokeWidth={2} />
          <span>Save File</span>
        </a>
      </div>
    </div>
  );
}
