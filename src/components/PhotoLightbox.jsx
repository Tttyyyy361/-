import React, { useEffect, useRef, useState } from 'react';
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

export default function PhotoLightbox({
  photos,
  index,
  viewQuality = 'std',
  onClose,
  onChangeIndex,
  onOpenEntry,
}) {
  const touchStartX = useRef(null);
  const [forceHdIds, setForceHdIds] = useState(() => new Set());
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

  const isVideo = photo.mediaType === 'video' || Boolean(photo.videoUrl);
  const showHd = viewQuality === 'hd' || forceHdIds.has(photo.id);
  const imgSrc = showHd ? photo.hdUrl : photo.stdUrl || photo.hdUrl;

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

  function loadHdForCurrent() {
    setForceHdIds((prev) => {
      const next = new Set(prev);
      next.add(photo.id);
      return next;
    });
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-black/95 flex flex-col justify-between select-none"
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
    >
      {/* Top Bar */}
      <div className="flex items-center justify-between px-4 py-3 text-white/90 bg-gradient-to-b from-black/75 to-transparent gap-2">
        <div className="text-sm font-medium shrink-0">
          {index + 1} / {photos.length}
        </div>
        <div className="flex items-center gap-1.5 flex-wrap justify-end">
          {onOpenEntry && photo.entryId && (
            <button
              onClick={() => onOpenEntry(photo.entryId)}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-white/10 hover:bg-white/20 text-xs text-white transition"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>打开合集</span>
            </button>
          )}
          {!isVideo && !showHd && (
            <button
              onClick={loadHdForCurrent}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-sage hover:bg-sage/90 text-xs text-white font-medium transition"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>看高清 ({formatBytes(photo.hdSize)})</span>
            </button>
          )}
          {isVideo ? (
            <a
              href={`${photo.videoUrl}?download=1`}
              download
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-white/10 hover:bg-white/20 text-xs text-white transition"
            >
              <Download className="w-3.5 h-3.5" />
              <span>下载视频 ({formatBytes(photo.videoSize)})</span>
            </a>
          ) : (
            <a
              href={`${photo.hdUrl}?download=1`}
              download
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-white/10 hover:bg-white/20 text-xs text-white transition"
            >
              <Download className="w-3.5 h-3.5" />
              <span>下高清 ({formatBytes(photo.hdSize)})</span>
            </a>
          )}
          {photo.hasOriginal && photo.originalUrl && (
            <a
              href={`${photo.originalUrl}?download=1`}
              download
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-accent hover:bg-accent-hover text-xs text-white transition"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>原件 ({formatBytes(photo.originalSize)})</span>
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

      {/* Main Media Area */}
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
            aria-label="上一个"
          >
            <ChevronLeft className="w-6 h-6" />
          </button>
        )}

        {isVideo ? (
          <video
            key={photo.id}
            src={photo.videoUrl}
            poster={photo.hdUrl}
            controls
            playsInline
            autoPlay
            className="max-h-full max-w-full rounded-lg shadow-2xl bg-black"
          />
        ) : (
          <img
            key={`${photo.id}-${showHd ? 'hd' : 'std'}`}
            src={imgSrc}
            alt={photo.originalFilename || '照片'}
            className="max-h-full max-w-full object-contain rounded-lg shadow-2xl"
          />
        )}

        {index < photos.length - 1 && (
          <button
            onClick={() => onChangeIndex(index + 1)}
            className="hidden sm:flex absolute right-4 z-10 w-11 h-11 rounded-full bg-white/10 hover:bg-white/25 text-white items-center justify-center transition"
            aria-label="下一个"
          >
            <ChevronRight className="w-6 h-6" />
          </button>
        )}
      </div>

      {/* Bottom Metadata Bar */}
      <div className="px-4 py-3 text-xs text-white/75 bg-gradient-to-t from-black/85 to-transparent space-y-1 safe-bottom">
        <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-1">
          {photo.entryTitle && <span className="text-white/90 font-medium">{photo.entryTitle}</span>}
          {!isVideo && (
            <span className="px-2 py-0.5 rounded-full bg-white/10 text-[11px]">
              {showHd ? '当前：高清原画' : '当前：极速标清'}
            </span>
          )}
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
        </div>
      </div>
    </div>
  );
}
