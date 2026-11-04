import React, { useEffect, useState } from 'react';
import { X, Download, FileText, Film, Music, ZoomIn, ZoomOut, RotateCcw } from 'lucide-react';
import { formatBytes } from '../utils/formatBytes.js';
import { isImageMime, isVideoMime, isAudioMime } from '../utils/fileUtils.js';

/**
 * Universal Modal Preview for Images, PDFs, Audio, Video, and Text.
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

    if (isText && file.fileSize && file.fileSize < 500000) { // < 500 KB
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
        zIndex: 1200,
        backgroundColor: 'rgba(0, 0, 0, 0.88)',
        backdropFilter: 'blur(16px)',
        WebkitBackdropFilter: 'blur(16px)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '16px',
        animation: 'fadeIn 0.15s ease'
      }}
    >
      {/* Pinned Top Bar */}
      <div
        className="preview-header-bar"
        onClick={(e) => e.stopPropagation()}
        style={{
          position: 'absolute',
          top: '16px',
          left: '16px',
          right: '16px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '12px',
          background: 'rgba(20, 22, 30, 0.75)',
          backdropFilter: 'blur(12px)',
          WebkitBackdropFilter: 'blur(12px)',
          border: '1px solid rgba(255, 255, 255, 0.1)',
          borderRadius: 'var(--radius-lg, 12px)',
          padding: '8px 14px',
          zIndex: 10,
          color: '#fff'
        }}
      >
        <div style={{ minWidth: 0, flex: 1 }}>
          <div
            style={{
              fontWeight: 600,
              fontSize: '0.9rem',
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
            <div style={{ fontSize: '0.75rem', color: 'rgba(255, 255, 255, 0.65)' }}>
              {formatBytes(file.fileSize)}
            </div>
          )}
        </div>

        {/* Action Controls */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
          {isImage && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '4px', marginRight: '4px' }}>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(z + 0.25, 3))}
                className="btn-icon"
                style={{ width: '32px', height: '32px', color: '#fff', background: 'rgba(255,255,255,0.1)' }}
                title="Zoom in"
                aria-label="Zoom in"
              >
                <ZoomIn size={16} />
              </button>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(z - 0.25, 0.5))}
                className="btn-icon"
                style={{ width: '32px', height: '32px', color: '#fff', background: 'rgba(255,255,255,0.1)' }}
                title="Zoom out"
                aria-label="Zoom out"
              >
                <ZoomOut size={16} />
              </button>
              {zoom !== 1 && (
                <button
                  type="button"
                  onClick={() => setZoom(1)}
                  className="btn-icon"
                  style={{ width: '32px', height: '32px', color: '#fff', background: 'rgba(255,255,255,0.1)' }}
                  title="Reset zoom"
                  aria-label="Reset zoom"
                >
                  <RotateCcw size={14} />
                </button>
              )}
            </div>
          )}

          <a
            href={file.downloadUrl}
            download={file.fileName}
            className="btn btn-primary"
            style={{ height: '32px', padding: '0 12px', fontSize: '0.8rem', gap: '6px' }}
            aria-label={`Save ${file.fileName}`}
          >
            <Download size={14} strokeWidth={2} />
            <span>Save</span>
          </a>

          <button
            type="button"
            onClick={onClose}
            className="btn-icon"
            style={{ width: '32px', height: '32px', color: '#fff', background: 'rgba(255,255,255,0.15)' }}
            aria-label="Close preview"
          >
            <X size={18} strokeWidth={2} />
          </button>
        </div>
      </div>

      {/* Main Content Viewer */}
      <div
        className="preview-content-box"
        onClick={(e) => e.stopPropagation()}
        style={{
          marginTop: '60px',
          maxWidth: '92vw',
          maxHeight: '82vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          overflow: isImage ? 'auto' : 'hidden',
          borderRadius: 'var(--radius-lg, 12px)',
          boxShadow: '0 24px 60px rgba(0,0,0,0.6)'
        }}
      >
        {isImage && (
          <img
            src={file.downloadUrl}
            alt={file.fileName}
            style={{
              maxWidth: '90vw',
              maxHeight: '80vh',
              transform: `scale(${zoom})`,
              transformOrigin: 'center center',
              transition: 'transform 0.15s ease',
              borderRadius: 'var(--radius-md, 8px)',
              objectFit: 'contain'
            }}
          />
        )}

        {isPdf && (
          <div style={{ width: '88vw', height: '80vh', maxWidth: '1000px', background: '#222', borderRadius: 'var(--radius-md, 8px)', overflow: 'hidden' }}>
            <iframe
              src={file.downloadUrl}
              title={file.fileName}
              style={{ width: '100%', height: '100%', border: 'none', background: '#fff' }}
            />
          </div>
        )}

        {isVideo && (
          <video
            controls
            autoPlay
            src={file.downloadUrl}
            style={{
              maxWidth: '90vw',
              maxHeight: '78vh',
              borderRadius: 'var(--radius-md, 8px)',
              background: '#000'
            }}
          />
        )}

        {isAudio && (
          <div
            style={{
              background: 'rgba(24, 26, 36, 0.95)',
              padding: '32px',
              borderRadius: 'var(--radius-xl, 16px)',
              border: '1px solid rgba(255,255,255,0.15)',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: '18px',
              minWidth: '320px'
            }}
          >
            <div
              style={{
                width: '64px',
                height: '64px',
                borderRadius: '50%',
                background: 'var(--accent-gradient, linear-gradient(135deg, #6366f1, #8b5cf6))',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#fff',
                boxShadow: '0 8px 24px rgba(99, 102, 241, 0.35)'
              }}
            >
              <Music size={32} />
            </div>
            <div style={{ textAlign: 'center', color: '#fff' }}>
              <div style={{ fontWeight: 600, fontSize: '1rem' }}>{file.fileName}</div>
              {file.fileSize && <div style={{ fontSize: '0.8rem', color: 'rgba(255,255,255,0.6)', marginTop: '4px' }}>{formatBytes(file.fileSize)}</div>}
            </div>
            <audio controls autoPlay src={file.downloadUrl} style={{ width: '100%', marginTop: '6px' }} />
          </div>
        )}

        {!isImage && !isPdf && !isVideo && !isAudio && textContent !== null && (
          <div
            style={{
              width: '85vw',
              maxWidth: '800px',
              maxHeight: '75vh',
              background: 'rgba(16, 18, 26, 0.95)',
              border: '1px solid rgba(255,255,255,0.15)',
              borderRadius: 'var(--radius-lg, 12px)',
              padding: '20px',
              overflow: 'auto',
              color: '#e2e8f0',
              fontFamily: 'var(--font-mono, monospace)',
              fontSize: '0.85rem',
              whiteSpace: 'pre-wrap',
              wordBreak: 'break-word'
            }}
          >
            {textContent}
          </div>
        )}

        {!isImage && !isPdf && !isVideo && !isAudio && textContent === null && (
          <div
            style={{
              background: 'rgba(24, 26, 36, 0.95)',
              padding: '36px',
              borderRadius: 'var(--radius-xl, 16px)',
              border: '1px solid rgba(255,255,255,0.15)',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: '16px',
              textAlign: 'center',
              color: '#fff',
              maxWidth: '380px'
            }}
          >
            <FileText size={48} strokeWidth={1.5} style={{ color: 'var(--color-text-secondary, #94a3b8)' }} />
            <div>
              <div style={{ fontWeight: 600, fontSize: '1.05rem', marginBottom: '6px' }}>{file.fileName}</div>
              <div style={{ fontSize: '0.85rem', color: 'rgba(255,255,255,0.65)' }}>
                {textLoading ? 'Loading preview...' : 'Direct inline preview is not supported for this file type. You can save and open it on your device.'}
              </div>
            </div>
            <a
              href={file.downloadUrl}
              download={file.fileName}
              className="btn btn-primary"
              style={{ marginTop: '8px', padding: '0 20px', height: '38px', gap: '8px' }}
            >
              <Download size={16} strokeWidth={2} />
              <span>Download File</span>
            </a>
          </div>
        )}
      </div>
    </div>
  );
}
