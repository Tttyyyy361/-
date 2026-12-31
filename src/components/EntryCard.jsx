import React from 'react';
import { Edit3, MapPin, Pin, Trash2 } from 'lucide-react';
import { computeBabyAge, formatChineseDate, MOOD_OPTIONS } from '../utils/date';

const MOOD_EMOJI = Object.fromEntries(MOOD_OPTIONS.map((m) => [m.value, m.emoji]));

export default function EntryCard({
  entry,
  currentUser,
  settings,
  onEdit,
  onDelete,
  onSelectTag,
  onOpenLightbox,
}) {
  const canModify =
    currentUser &&
    currentUser.role !== 'viewer' &&
    (currentUser.id === entry.authorId || currentUser.role === 'admin');

  const babyAgeLabel =
    entry.isBabyBook && settings?.babyBirthday
      ? computeBabyAge(settings.babyBirthday, entry.entryDate, settings.babyName || '宝宝')
      : '';

  const photos = entry.photos || [];
  const visiblePhotos = photos.slice(0, 9);
  const extraCount = photos.length - 9;

  return (
    <article className="bg-white rounded-3xl border border-borderWarm/90 shadow-[0_2px_12px_rgba(44,38,35,0.03)] hover:shadow-[0_6px_24px_rgba(44,38,35,0.06)] transition p-5 sm:p-6">
      {/* Header */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div
            className="w-10 h-10 rounded-full flex items-center justify-center text-white font-semibold text-sm shrink-0 shadow-sm"
            style={{ backgroundColor: entry.authorColor || '#D96B43' }}
          >
            {(entry.authorName || '家').slice(0, 1)}
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold text-sm text-ink">{entry.authorName}</span>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-paper text-[11px] text-muted border border-borderWarm/80">
                <span>{entry.notebookIcon}</span>
                <span>{entry.notebookName}</span>
              </span>
              {entry.isPinned && (
                <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-accent-soft text-accent text-[11px] font-medium">
                  <Pin className="w-3 h-3" />
                  置顶
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2 mt-0.5 text-xs text-muted">
              <span>{formatChineseDate(entry.entryDate)}</span>
              {entry.weather && <span>· {entry.weather}</span>}
              {babyAgeLabel && (
                <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-sage-soft text-sage font-medium text-[11px]">
                  🍼 {babyAgeLabel}
                </span>
              )}
            </div>
          </div>
        </div>

        {canModify && (
          <div className="flex items-center gap-1 shrink-0">
            <button
              onClick={() => onEdit(entry)}
              className="p-2 rounded-xl text-muted hover:text-ink hover:bg-paper transition"
              title="编辑日记"
            >
              <Edit3 className="w-4 h-4" />
            </button>
            <button
              onClick={() => onDelete(entry)}
              className="p-2 rounded-xl text-muted hover:text-red-600 hover:bg-red-50 transition"
              title="删除日记"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>

      {/* Title & Body */}
      {(entry.title || entry.content) && (
        <div className="mt-4">
          {entry.title && (
            <h3 className="font-serif text-lg font-bold text-ink mb-1.5 leading-snug">
              {entry.title}
            </h3>
          )}
          {entry.content && (
            <p className="text-[15px] leading-relaxed text-ink/90 whitespace-pre-wrap break-words">
              {entry.content}
            </p>
          )}
        </div>
      )}

      {/* Adaptive Photo Grid */}
      {photos.length > 0 && (
        <div className="mt-4">
          {photos.length === 1 ? (
            <button
              type="button"
              onClick={() => onOpenLightbox(photos, 0)}
              className="relative group block overflow-hidden rounded-2xl bg-paper border border-borderWarm/60 max-w-lg"
            >
              <img
                src={photos[0].hdUrl}
                alt={photos[0].originalFilename || '照片'}
                loading="lazy"
                className="w-full max-h-[420px] object-cover group-hover:scale-[1.01] transition duration-300"
              />
              {photos[0].hasOriginal && (
                <span className="absolute bottom-2.5 right-2.5 px-2 py-0.5 rounded-md bg-black/55 text-white text-[10px] backdrop-blur-sm">
                  含原图
                </span>
              )}
            </button>
          ) : (
            <div
              className={`grid gap-2 ${
                photos.length === 2 || photos.length === 4 ? 'grid-cols-2 max-w-xl' : 'grid-cols-3'
              }`}
            >
              {visiblePhotos.map((photo, idx) => {
                const isLastWithMore = idx === 8 && extraCount > 0;
                return (
                  <button
                    key={photo.id}
                    type="button"
                    onClick={() => onOpenLightbox(photos, idx)}
                    className="relative group aspect-square overflow-hidden rounded-xl sm:rounded-2xl bg-paper border border-borderWarm/50"
                  >
                    <img
                      src={photo.thumbUrl}
                      alt={photo.originalFilename || `照片 ${idx + 1}`}
                      loading="lazy"
                      className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
                    />
                    {photo.hasOriginal && !isLastWithMore && (
                      <span className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded bg-black/50 text-white text-[10px]">
                        原图
                      </span>
                    )}
                    {isLastWithMore && (
                      <div className="absolute inset-0 bg-black/50 flex items-center justify-center text-white text-xl font-semibold">
                        +{extraCount}
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Meta Footer */}
      {(entry.mood || entry.location || (entry.tags && entry.tags.length > 0)) && (
        <div className="mt-4 pt-3 border-t border-borderWarm/60 flex flex-wrap items-center gap-2 text-xs">
          {entry.mood && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-paper text-ink/80">
              <span>{MOOD_EMOJI[entry.mood] || '✨'}</span>
              <span>{entry.mood}</span>
            </span>
          )}
          {entry.location && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-paper text-muted">
              <MapPin className="w-3 h-3 text-accent/80" />
              <span>{entry.location}</span>
            </span>
          )}
          {entry.tags?.map((tag) => (
            <button
              key={tag}
              type="button"
              onClick={() => onSelectTag && onSelectTag(tag)}
              className="px-2.5 py-1 rounded-full bg-accent-soft/70 hover:bg-accent-soft text-accent transition"
            >
              #{tag}
            </button>
          ))}
        </div>
      )}
    </article>
  );
}
