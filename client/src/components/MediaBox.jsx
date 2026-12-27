import React, { useState, useRef, useMemo } from 'react';
import { formatBytes } from '../utils/formatBytes.js';
import { isImageMime, isVideoMime, isAudioMime, downloadAllAsZip } from '../utils/fileUtils.js';
import {
  FileText,
  Image as ImageIcon,
  Film,
  Music,
  Archive,
  File,
  Eye,
  Download,
  Upload,
  CheckCircle2,
  AlertTriangle,
  AlertCircle,
  Clock,
  X,
  RotateCw,
  FolderArchive
} from 'lucide-react';
import { FilePreviewModal } from './FilePreviewModal.jsx';

/**
 * Dedicated Media & File Manager Box.
 * Separated tab view for browsing, previewing, and downloading all shared media.
 * @param {{
 *   transfers: Array<any>,
 *   onFilesSelected?: (files: FileList | File[]) => void,
 *   onRetryTransfer?: (tx: any) => void,
 *   onCancelTransfer?: (transferId: string) => void,
 *   disabled?: boolean
 * }} props
 */
export function MediaBox({
  transfers = [],
  onFilesSelected,
  onRetryTransfer,
  onCancelTransfer,
  disabled = false
}) {
  const [filter, setFilter] = useState('all'); // 'all' | 'media' | 'docs'
  const [previewFile, setPreviewFile] = useState(null);
  const [zipProgress, setZipProgress] = useState(null);
  const fileInputRef = useRef(null);

  const completedFiles = useMemo(() => {
    return transfers.filter((t) => t.status === 'completed' && t.downloadUrl);
  }, [transfers]);

  const totalBytes = useMemo(() => {
    return completedFiles.reduce((acc, t) => acc + (t.fileSize || 0), 0);
  }, [completedFiles]);

  const filteredTransfers = useMemo(() => {
    if (filter === 'all') return transfers;
    return transfers.filter((t) => {
      const mime = (t.mimeType || t.fileType || '').toLowerCase();
      const name = (t.fileName || '').toLowerCase();

      if (filter === 'media') {
        return isImageMime(mime, name) || isVideoMime(mime, name) || isAudioMime(mime, name);
      }
      if (filter === 'docs') {
        return mime.includes('pdf') || /\.(pdf|doc|docx|txt|md|csv|xlsx|pptx)$/i.test(name);
      }
      return true;
    });
  }, [transfers, filter]);

  const handleDownloadAllZip = async () => {
    if (completedFiles.length === 0) return;
    const fileList = completedFiles.map((t) => ({
      fileName: t.fileName,
      downloadUrl: t.downloadUrl
    }));

    setZipProgress(0);
    try {
      await downloadAllAsZip(fileList, undefined, (percent) => {
        setZipProgress(percent);
      });
    } finally {
      setTimeout(() => setZipProgress(null), 1500);
    }
  };

  const handleFileInputChange = (e) => {
    if (e.target.files && e.target.files.length > 0) {
      onFilesSelected?.(e.target.files);
      e.target.value = '';
    }
  };

  return (
    <div className="media-box-container" style={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0, overflow: 'hidden' }}>
      {/* Hidden file input */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        style={{ display: 'none' }}
        onChange={handleFileInputChange}
      />

      {/* Top Media Bar: Stats, Filter Pills, Actions */}
      <div
        className="media-box-toolbar"
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '10px',
          padding: '12px 16px',
          borderBottom: '1px solid var(--border-subtle)',
          background: 'var(--color-bg-surface-1)',
          flexShrink: 0
        }}
      >
        {/* Left: Filter Pills */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
          <button
            type="button"
            className={`btn-filter-pill ${filter === 'all' ? 'active' : ''}`}
            onClick={() => setFilter('all')}
          >
            All ({transfers.length})
          </button>
          <button
            type="button"
            className={`btn-filter-pill ${filter === 'media' ? 'active' : ''}`}
            onClick={() => setFilter('media')}
          >
            Photos & Videos
          </button>
          <button
            type="button"
            className={`btn-filter-pill ${filter === 'docs' ? 'active' : ''}`}
            onClick={() => setFilter('docs')}
          >
            Documents
          </button>
        </div>

        {/* Right: Actions */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          {completedFiles.length >= 2 && (
            <button
              type="button"
              onClick={handleDownloadAllZip}
              className="btn btn-secondary"
              style={{ height: '32px', padding: '0 10px', fontSize: '0.8rem', gap: '6px' }}
              title="Download all files bundled into a single ZIP archive"
            >
              <FolderArchive size={14} strokeWidth={2} />
              <span>{zipProgress !== null ? `${zipProgress}%` : `Save ZIP (${completedFiles.length})`}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={disabled}
            className="btn btn-primary"
            style={{ height: '32px', padding: '0 12px', fontSize: '0.8rem', gap: '6px' }}
          >
            <Upload size={14} strokeWidth={2} />
            <span>Send Files</span>
          </button>
        </div>
      </div>

      {/* Media Feed / Grid */}
      <div
        className="media-box-feed"
        style={{
          flex: 1,
          minHeight: 0,
          overflowY: 'auto',
          padding: '14px 16px',
          display: 'flex',
          flexDirection: 'column',
          gap: '10px'
        }}
      >
        {filteredTransfers.length === 0 ? (
          <div
            style={{
              margin: 'auto',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              textAlign: 'center',
              padding: '40px 20px',
              color: 'var(--color-text-secondary)',
              gap: '12px'
            }}
          >
            <div
              style={{
                width: '56px',
                height: '56px',
                borderRadius: '50%',
                background: 'var(--color-bg-surface-2)',
                border: '1px solid var(--border-subtle)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: 'var(--color-text-muted)'
              }}
            >
              <Archive size={26} strokeWidth={1.5} />
            </div>
            <div>
              <div style={{ fontWeight: 600, color: 'var(--color-text-primary)', marginBottom: '4px' }}>
                No files shared yet
              </div>
              <div style={{ fontSize: '0.85rem' }}>
                Tap "Send Files" or drag & drop files here to beam them instantly.
              </div>
            </div>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={disabled}
              className="btn btn-secondary"
              style={{ marginTop: '8px', padding: '0 16px', height: '36px', gap: '6px' }}
            >
              <Upload size={15} />
              <span>Select files to send</span>
            </button>
          </div>
        ) : (
          filteredTransfers.map((tx) => {
            const isCompleted = tx.status === 'completed';
            const isTransferring = tx.status === 'transferring';
            const mime = (tx.mimeType || tx.fileType || '').toLowerCase();
            const name = (tx.fileName || '').toLowerCase();
            const downloadUrl = tx.downloadUrl || tx.url || null;

            const isImage = isImageMime(mime, name);
            const isVideo = isVideoMime(mime, name);
            const isAudio = isAudioMime(mime, name);
            const isPdf = mime.includes('pdf') || /\.pdf$/i.test(name);
            const canPreview = isCompleted && downloadUrl && (isImage || isVideo || isAudio || isPdf);

            return (
              <div
                key={tx.transferId || tx.id}
                className="media-item-card"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '12px',
                  padding: '10px 14px',
                  background: 'var(--color-bg-surface-2)',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: 'var(--radius-md, 10px)',
                  transition: 'border-color var(--duration-fast) ease'
                }}
              >
                {/* Visual Thumbnail or Icon */}
                <div
                  style={{
                    width: '46px',
                    height: '46px',
                    borderRadius: 'var(--radius-sm, 6px)',
                    overflow: 'hidden',
                    background: 'var(--color-bg-surface-3, rgba(0,0,0,0.2))',
                    border: '1px solid var(--border-medium)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                    cursor: canPreview ? 'pointer' : 'default'
                  }}
                  onClick={() => canPreview && setPreviewFile({ fileName: tx.fileName, fileSize: tx.fileSize, downloadUrl, mimeType: mime })}
                  title={canPreview ? 'Click to preview' : ''}
                >
                  {isImage && downloadUrl ? (
                    <img src={downloadUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                  ) : isPdf ? (
                    <FileText size={22} style={{ color: '#f87171' }} />
                  ) : isVideo ? (
                    <Film size={22} style={{ color: '#38bdf8' }} />
                  ) : isAudio ? (
                    <Music size={22} style={{ color: '#a855f7' }} />
                  ) : (
                    <File size={22} style={{ color: 'var(--color-text-secondary)' }} />
                  )}
                </div>

                {/* Details */}
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div
                    style={{
                      fontWeight: 600,
                      fontSize: '0.875rem',
                      color: 'var(--color-text-primary)',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis'
                    }}
                    title={tx.fileName}
                  >
                    {tx.fileName}
                  </div>

                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                      fontSize: '0.75rem',
                      color: 'var(--color-text-secondary)',
                      marginTop: '3px'
                    }}
                  >
                    <span>{formatBytes(tx.fileSize)}</span>
                    <span>•</span>
                    {isCompleted && (
                      <span style={{ color: 'var(--color-status-direct)', display: 'inline-flex', alignItems: 'center', gap: '3px', fontWeight: 500 }}>
                        <CheckCircle2 size={12} strokeWidth={2} />
                        <span>Verified</span>
                      </span>
                    )}
                    {isTransferring && (
                      <span style={{ color: 'var(--accent-primary)', fontWeight: 500 }}>
                        {tx.isWaitingForAck ? 'Waiting for peer...' : `${tx.progress || tx.percent || 0}%`}
                      </span>
                    )}
                    {tx.status === 'queued' && (
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                        <Clock size={12} />
                        <span>Queued</span>
                      </span>
                    )}
                    {tx.status === 'interrupted' && (
                      <span style={{ color: 'var(--color-status-relay, #f59e0b)', display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                        <AlertTriangle size={12} />
                        <span>Interrupted</span>
                      </span>
                    )}
                    {tx.status === 'cancelled' && (
                      <span style={{ color: 'var(--color-text-muted)', display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                        <X size={12} />
                        <span>Cancelled</span>
                      </span>
                    )}
                    {(tx.status === 'failed' || tx.status === 'error') && (
                      <span style={{ color: 'var(--color-status-error, #f87171)', display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                        <AlertTriangle size={12} />
                        <span>Failed</span>
                      </span>
                    )}
                  </div>

                  {/* Transfer Progress Bar */}
                  {isTransferring && (
                    <div style={{ width: '100%', height: '4px', background: 'rgba(255,255,255,0.1)', borderRadius: '2px', marginTop: '6px', overflow: 'hidden' }}>
                      <div
                        style={{
                          width: `${Math.min(100, Math.max(0, tx.progress || tx.percent || 0))}%`,
                          height: '100%',
                          background: 'var(--accent-gradient, #6366f1)',
                          transition: 'width 0.1s ease'
                        }}
                      />
                    </div>
                  )}
                </div>

                {/* Right Actions */}
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
                  {canPreview && (
                    <button
                      type="button"
                      onClick={() => setPreviewFile({ fileName: tx.fileName, fileSize: tx.fileSize, downloadUrl, mimeType: mime })}
                      className="btn btn-secondary"
                      style={{ height: '32px', padding: '0 10px', fontSize: '0.78rem', gap: '5px' }}
                      title="Preview file full-screen"
                      aria-label={`Preview ${tx.fileName}`}
                    >
                      <Eye size={13} strokeWidth={2} />
                      <span className="btn-label-desktop">Preview</span>
                    </button>
                  )}

                  {isCompleted && downloadUrl && (
                    <a
                      href={downloadUrl}
                      download={tx.fileName}
                      rel="noopener"
                      className="btn btn-primary"
                      style={{ height: '32px', padding: '0 10px', fontSize: '0.78rem', gap: '5px' }}
                      aria-label={`Save ${tx.fileName}`}
                    >
                      <Download size={13} strokeWidth={2} />
                      <span>Save</span>
                    </a>
                  )}

                  {isTransferring && (
                    <button
                      type="button"
                      onClick={() => onCancelTransfer && onCancelTransfer(tx.transferId)}
                      className="btn btn-ghost"
                      style={{ width: '32px', height: '32px', padding: 0 }}
                      aria-label="Cancel transfer"
                    >
                      <X size={14} />
                    </button>
                  )}

                  {(tx.status === 'interrupted' || tx.status === 'failed' || tx.status === 'error' || (tx.status === 'cancelled' && tx.file)) && (
                    <button
                      type="button"
                      onClick={() => onRetryTransfer && onRetryTransfer(tx)}
                      className="btn btn-secondary"
                      style={{ height: '32px', padding: '0 8px', fontSize: '0.75rem', gap: '4px' }}
                      aria-label="Retry transfer"
                    >
                      <RotateCw size={13} />
                      <span>Retry</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Universal File Preview Lightbox Modal */}
      <FilePreviewModal
        isOpen={Boolean(previewFile)}
        onClose={() => setPreviewFile(null)}
        file={previewFile}
      />
    </div>
  );
}
