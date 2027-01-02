import React from 'react';
import { Calendar, Camera, Film, Lock, MapPin, Pin, Users } from 'lucide-react';
import { computeBabyAge, formatDateRange, MOOD_OPTIONS } from '../utils/date';

const MOOD_EMOJI = Object.fromEntries(MOOD_OPTIONS.map((m) => [m.value, m.emoji]));

export default function CollectionCard({
  entry,
  currentUser,
  settings,
  showAuthorBadge = false,
  onOpen,
  onSelectTag,
  onToggleShare,
}) {
  const coverPhoto =
    entry.coverPhoto ||
    (entry.photos && entry.photos.find((p) => p.id === entry.coverPhotoId)) ||
    (entry.photos && entry.photos[0]) ||
    null;

  const isOwner = currentUser && currentUser.id === entry.authorId;
  const photoCount = entry.photoCount ?? (entry.photos ? entry.photos.length : 0);
  const videoCount = (entry.photos || []).filter((p) => p.mediaType === 'video').length;
  const babyAgeLabel =
    entry.isBabyBook && settings?.babyBirthday
      ? computeBabyAge(settings.babyBirthday, entry.entryDate, settings.babyName || '宝宝')
      : '';

  const displayTitle = entry.title?.trim() || formatDateRange(entry.entryDate, entry.endDate);

  return (
    <article
      onClick={() => onOpen(entry)}
      className="group cursor-pointer bg-white rounded-3xl border border-borderWarm/90 overflow-hidden shadow-[0_2px_12px_rgba(44,38,35,0.035)] hover:shadow-[0_10px_28px_rgba(44,38,35,0.08)] hover:-translate-y-0.5 transition duration-200 flex flex-col"
    >
      {/* Album Cover Area */}
      <div className="relative aspect-[16/10] w-full overflow-hidden bg-gradient-to-br from-[#F4EDE4] to-[#EAE0D3]">
        {coverPhoto ? (
          <>
            <img
              src={coverPhoto.thumbUrl}
              alt={displayTitle}
              loading="lazy"
              className="w-full h-full object-cover group-hover:scale-[1.03] transition duration-500"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/55 via-black/5 to-black/20" />
          </>
        ) : (
          <div className="w-full h-full p-5 flex flex-col justify-between bg-gradient-to-br from-[#FAF3EB] via-[#F6ECE1] to-[#EFE2D3]">
            <div className="text-2xl opacity-75">{entry.notebookIcon || '📖'}</div>
            <p className="font-serif text-sm text-ink/75 line-clamp-3 leading-relaxed">
              {entry.content || '文字随笔合集'}
            </p>
          </div>
        )}

        {/* Top Badges */}
        <div className="absolute top-3 left-3 right-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            {showAuthorBadge ? (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-sage/90 backdrop-blur-sm text-white text-[11px] font-medium truncate shadow-sm">
                <Users className="w-3 h-3 shrink-0" />
                <span className="truncate">{entry.authorName} 共享</span>
              </span>
            ) : entry.isShared ? (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-sage/90 backdrop-blur-sm text-white text-[11px] font-medium shrink-0 shadow-sm">
                <Users className="w-3 h-3" />
                <span>已共享</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-black/45 backdrop-blur-sm text-white text-[11px] font-medium truncate">
                <span>{entry.notebookIcon}</span>
                <span className="truncate">{entry.notebookName}</span>
              </span>
            )}
            {entry.isPinned && (
              <span className="inline-flex items-center gap-0.5 px-2 py-1 rounded-full bg-accent text-white text-[11px] font-medium shrink-0">
                <Pin className="w-3 h-3" />
                精选
              </span>
            )}
          </div>

          {photoCount > 0 && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-black/50 backdrop-blur-sm text-white text-[11px] font-medium shrink-0">
              {videoCount > 0 ? <Film className="w-3 h-3" /> : <Camera className="w-3 h-3" />}
              <span>
                {videoCount > 0 && photoCount > videoCount
                  ? `${photoCount - videoCount}图 ${videoCount}视频`
                  : videoCount > 0
                  ? `${videoCount} 个视频`
                  : `${photoCount} 张`}
              </span>
            </span>
          )}
        </div>

        {/* Bottom Overlay: Baby Age & Extra Thumbnails Strip */}
        <div className="absolute bottom-3 left-3 right-3 flex items-end justify-between gap-2">
          {babyAgeLabel ? (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-sage/90 backdrop-blur-sm text-white text-[11px] font-medium shadow-sm">
              🍼 {babyAgeLabel}
            </span>
          ) : (
            <span />
          )}

          {entry.photos && entry.photos.length > 1 && (
            <div className="flex -space-x-1.5">
              {entry.photos.slice(0, 3).map((p) => (
                <img
                  key={p.id}
                  src={p.thumbUrl}
                  alt=""
                  loading="lazy"
                  className="w-7 h-7 rounded-lg object-cover ring-2 ring-white/85 shadow-sm"
                />
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Card Body */}
      <div className="p-4 sm:p-5 flex-1 flex flex-col justify-between gap-3">
        <div className="space-y-1.5">
          <h3 className="font-serif text-base sm:text-lg font-bold text-ink leading-snug line-clamp-1 group-hover:text-accent transition">
            {displayTitle}
          </h3>

          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-muted">
            <span className="inline-flex items-center gap-1">
              <Calendar className="w-3.5 h-3.5 text-accent/75" />
              {formatDateRange(entry.entryDate, entry.endDate)}
            </span>
            {entry.location && (
              <span className="inline-flex items-center gap-0.5 truncate max-w-[160px]">
                <MapPin className="w-3 h-3 text-accent/75 shrink-0" />
                <span className="truncate">{entry.location}</span>
              </span>
            )}
            {entry.mood && (
              <span>
                {MOOD_EMOJI[entry.mood] || '✨'} {entry.mood}
              </span>
            )}
          </div>

          {entry.content && (
            <p className="text-[13px] text-ink/75 leading-relaxed line-clamp-2 pt-0.5">
              {entry.content}
            </p>
          )}
        </div>

        {/* Footer: Tags + Quick 1-tap Share Button for Owner */}
        <div className="pt-2.5 border-t border-borderWarm/60 flex items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1 min-w-0">
            {entry.tags?.slice(0, 3).map((tag) => (
              <button
                key={tag}
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectTag && onSelectTag(tag);
                }}
                className="px-2 py-0.5 rounded-full bg-accent-soft/70 hover:bg-accent-soft text-accent text-[11px] transition"
              >
                #{tag}
              </button>
            ))}
          </div>

          {isOwner && onToggleShare && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onToggleShare(entry);
              }}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium transition shrink-0 ${
                entry.isShared
                  ? 'bg-sage-soft text-sage border border-sage/30 hover:bg-sage hover:text-white'
                  : 'bg-paper text-muted border border-borderWarm hover:border-sage hover:text-sage'
              }`}
              title={entry.isShared ? '点击收回私密' : '点击共享给家人'}
            >
              {entry.isShared ? (
                <>
                  <Users className="w-3 h-3" />
                  <span>已共享</span>
                </>
              ) : (
                <>
                  <Lock className="w-3 h-3" />
                  <span>去共享</span>
                </>
              )}
            </button>
          )}
        </div>
      </div>
    </article>
  );
}
