import React, { useEffect, useRef } from 'react';
import {
  Calendar,
  Camera,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  Sparkles,
  X,
} from 'lucide-react';
import { formatBytes } from '../utils/date';

export default function PhotoLightbox({ photos, index, onClose, onChangeIndex, onOpenEntry }) {
  const touchStartX = useRef(null);
  const photo = photos[index];

  useEffect(() => {
    const handleKey = (e) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowLeft' && index > 0) onChangeIndex(index - 1);
      if (e.key === 'ArrowRight' && index < photos.length - 1) onChangeIndex(index + 1);
    };
    window.addEventListener('keydown', handleKey);
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', handleKey);
      document.body.style.overflow = '';
    };
  }, [index, photos.length, onClose, onChangeIndex]);

  if (!photo) return null;

  function handleTouchStart(e) {
    touchStartX.current = e.touches[0].clientX;
  }

  function handleTouchEnd(e) {
    if (touchStartX.current === null) return;
    const dx = e.changedTouches[0].clientX - touchStartX.current;
    touchStartX.current = null;
    if (dx > 50 && index > 0) onChangeIndex(index - 1);
    if (dx < -50 && index < photos.length - 1) onChangeIndex(index + 1);
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-black/95 flex flex-col justify-between select-none"
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
    >
      {/* Top Bar */}
      <div className="flex items-center justify-between px-4 py-3 text-white/90 bg-gradient-to-b from-black/70 to-transparent">
        <div className="text-sm font-medium">
          {index + 1} / {photos.length}
          {photo.notebookName && (
            <span className="ml-2.5 text-xs text-white/60">{photo.notebookName}</span>
          )}
        </div>
        <div className="flex items-center gap-2">
          {onOpenEntry && photo.entryId && (
            <button
              onClick={() => onOpenEntry(photo.entryId)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/10 hover:bg-white/20 text-xs text-white transition"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>打开所属合集</span>
            </button>
          )}
          <a
            href={`${photo.hdUrl}?download=1`}
            download
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/10 hover:bg-white/20 text-xs text-white transition"
          >
            <Download className="w-3.5 h-3.5" />
            <span>高清图 ({formatBytes(photo.hdSize)})</span>
          </a>
          {photo.hasOriginal && photo.originalUrl && (
            <a
              href={`${photo.originalUrl}?download=1`}
              download
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-accent hover:bg-accent-hover text-xs text-white transition"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>原图 ({formatBytes(photo.originalSize)})</span>
            </a>
          )}
          <button
            onClick={onClose}
            className="p-2 rounded-full bg-white/10 hover:bg-white/20 text-white transition"
            aria-label="关闭"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Main Image Area */}
      <div
        className="relative flex-1 flex items-center justify-center p-2 sm:p-6 overflow-hidden"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        {index > 0 && (
          <button
            onClick={() => onChangeIndex(index - 1)}
            className="hidden sm:flex absolute left-4 z-10 w-11 h-11 rounded-full bg-white/10 hover:bg-white/25 text-white items-center justify-center transition"
            aria-label="上一张"
          >
            <ChevronLeft className="w-6 h-6" />
          </button>
        )}

        <img
          key={photo.id}
          src={photo.hdUrl}
          alt={photo.originalFilename || '高清照片'}
          className="max-h-full max-w-full object-contain rounded-lg shadow-2xl"
        />

        {index < photos.length - 1 && (
          <button
            onClick={() => onChangeIndex(index + 1)}
            className="hidden sm:flex absolute right-4 z-10 w-11 h-11 rounded-full bg-white/10 hover:bg-white/25 text-white items-center justify-center transition"
            aria-label="下一张"
          >
            <ChevronRight className="w-6 h-6" />
          </button>
        )}
      </div>

      {/* Bottom EXIF & Caption Bar */}
      <div className="px-4 py-3 text-xs text-white/75 bg-gradient-to-t from-black/85 to-transparent space-y-1.5 safe-bottom">
        {photo.caption && (
          <p className="text-center text-sm text-white font-medium max-w-2xl mx-auto">
            {photo.caption}
          </p>
        )}
        <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-1">
          {photo.entryTitle && <span className="text-white/90 font-medium">{photo.entryTitle}</span>}
          {(photo.takenAt || photo.entryDate) && (
            <span className="inline-flex items-center gap-1">
              <Calendar className="w-3.5 h-3.5 text-white/60" />
              {photo.takenAt ? `拍摄于 ${photo.takenAt}` : `合集日期 ${photo.entryDate}`}
            </span>
          )}
          {photo.cameraModel && (
            <span className="inline-flex items-center gap-1">
              <Camera className="w-3.5 h-3.5 text-white/60" />
              {photo.cameraModel}
            </span>
          )}
          {photo.width > 0 && photo.height > 0 && (
            <span>
              {photo.width} × {photo.height}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
