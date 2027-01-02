import React, { useRef, useState } from 'react';
import {
  ArrowLeft,
  Calendar,
  Camera,
  Edit3,
  ImagePlus,
  LayoutGrid,
  Loader2,
  Lock,
  MapPin,
  Pin,
  Play,
  Rows3,
  SlidersHorizontal,
  Sparkles,
  Star,
  Trash2,
  Users,
  Zap,
} from 'lucide-react';
import { api } from '../utils/api';
import { computeBabyAge, formatDateRange, formatDuration, MOOD_OPTIONS } from '../utils/date';

const MOOD_EMOJI = Object.fromEntries(MOOD_OPTIONS.map((m) => [m.value, m.emoji]));

export default function CollectionDetailView({
  entry,
  currentUser,
  settings,
  viewQuality = 'std',
  onChangeViewQuality,
  onBack,
  onUpdated,
  onEdit,
  onDelete,
  onSelectTag,
  onOpenLightbox,
  onToast,
}) {
  const [viewMode, setViewMode] = useState('seamless'); // 'seamless' | 'grid'
  const [managePhotos, setManagePhotos] = useState(false);
  const [keepOriginal, setKeepOriginal] = useState(Boolean(settings?.defaultKeepOriginal));
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [togglingShare, setTogglingShare] = useState(false);

  const cameraRef = useRef(null);
  const galleryRef = useRef(null);
  const edgeSwipeStart = useRef(null);

  const isOwner = currentUser && currentUser.id === entry.authorId;
  const canModify = Boolean(isOwner);
  const canDelete = Boolean(isOwner);

  const babyAgeLabel =
    entry.isBabyBook && settings?.babyBirthday
      ? computeBabyAge(settings.babyBirthday, entry.entryDate, settings.babyName || '宝宝')
      : '';

  const photos = entry.photos || [];
  const videoCount = photos.filter((p) => p.mediaType === 'video').length;
  const imageCount = photos.length - videoCount;

  async function handleToggleShare() {
    if (!isOwner || togglingShare) return;
    setTogglingShare(true);
    try {
      const next = !entry.isShared;
      const res = await api.setEntryShare(entry.id, next);
      onUpdated(res.entry);
      onToast(next ? '已开启共享 👨‍👩‍👧 家人现在可以在「家人共享」看到' : '已收回为仅自己可见 🔒');
    } catch (err) {
      onToast(err.message, 'error');
    } finally {
      setTogglingShare(false);
    }
  }

  async function handleAppendFiles(fileList) {
    const files = Array.from(fileList || []);
    if (files.length === 0) return;
    setUploading(true);
    setUploadProgress(5);
    try {
      const up = await api.uploadPhotos(files, keepOriginal, (pct) => {
        setUploadProgress(Math.min(95, pct));
      });
      const newIds = (up.photos || []).map((p) => p.id);
      if (newIds.length > 0) {
        const res = await api.appendEntryPhotos(entry.id, newIds);
        onUpdated(res.entry);
        onToast(`已追加 ${newIds.length} 项照片/视频到本合集 ✨`);
      }
    } catch (err) {
      onToast(err.message || '追加失败', 'error');
    } finally {
      setUploading(false);
      setUploadProgress(0);
      if (cameraRef.current) cameraRef.current.value = '';
      if (galleryRef.current) galleryRef.current.value = '';
    }
  }

  async function handleSetCover(photoId) {
    try {
      const res = await api.setEntryCover(entry.id, photoId);
      onUpdated(res.entry);
      onToast('已设为合集封面 ⭐');
    } catch (err) {
      onToast(err.message, 'error');
    }
  }

  async function handleRemovePhoto(photo) {
    if (!window.confirm('确定从本合集中删除这项内容吗？')) return;
    try {
      await api.deletePhoto(photo.id);
      const refreshed = await api.getEntry(entry.id);
      onUpdated(refreshed.entry);
      onToast('已移除');
    } catch (err) {
      onToast(err.message, 'error');
    }
  }

  // Left-edge right-swipe gesture to go back smoothly on mobile screens
  function handleTouchStart(e) {
    if (e.touches.length !== 1) return;
    const t = e.touches[0];
    if (t.clientX <= 42) {
      edgeSwipeStart.current = { x: t.clientX, y: t.clientY };
    } else {
      edgeSwipeStart.current = null;
    }
  }

  function handleTouchEnd(e) {
    if (!edgeSwipeStart.current) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - edgeSwipeStart.current.x;
    const dy = Math.abs(t.clientY - edgeSwipeStart.current.y);
    edgeSwipeStart.current = null;
    if (dx > 70 && dy < 55) {
      onBack();
    }
  }

  return (
    <div
      className="space-y-4 pb-10"
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
    >
      {/* Sticky Minimal Top Bar */}
      <div className="sticky top-[57px] lg:top-0 z-20 -mx-4 sm:-mx-6 px-4 sm:px-6 py-2.5 bg-paper/92 backdrop-blur-md border-b border-borderWarm/70 flex items-center justify-between gap-2">
        <button
          onClick={onBack}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white border border-borderWarm hover:border-accent text-xs sm:text-sm font-medium text-ink transition shrink-0"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>返回</span>
        </button>

        <div className="flex items-center gap-1.5 flex-wrap justify-end">
          {/* Quick SD / HD viewing toggle */}
          {imageCount > 0 && onChangeViewQuality && (
            <button
              onClick={() => onChangeViewQuality(viewQuality === 'hd' ? 'std' : 'hd')}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full border text-xs font-medium transition ${
                viewQuality === 'hd'
                  ? 'bg-accent-soft border-accent/40 text-accent'
                  : 'bg-white border-borderWarm text-ink hover:border-sage'
              }`}
              title="切换浏览画质（标清秒开 / 高清原画）"
            >
              {viewQuality === 'hd' ? (
                <>
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>高清</span>
                </>
              ) : (
                <>
                  <Zap className="w-3.5 h-3.5 text-sage" />
                  <span>标清</span>
                </>
              )}
            </button>
          )}

          {photos.length > 0 && (
            <button
              onClick={() => setViewMode((m) => (m === 'seamless' ? 'grid' : 'seamless'))}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-white border border-borderWarm hover:border-accent text-xs text-ink transition"
              title={viewMode === 'seamless' ? '切换紧凑网格' : '切换长图浏览'}
            >
              {viewMode === 'seamless' ? (
                <>
                  <LayoutGrid className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">网格</span>
                </>
              ) : (
                <>
                  <Rows3 className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">长图</span>
                </>
              )}
            </button>
          )}

          {canModify && (
            <>
              <button
                onClick={() => galleryRef.current?.click()}
                disabled={uploading}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-accent hover:bg-accent-hover disabled:opacity-50 text-white text-xs sm:text-sm font-medium shadow-sm transition"
              >
                <ImagePlus className="w-3.5 h-3.5" />
                <span>追加</span>
              </button>
              {photos.length > 0 && (
                <button
                  onClick={() => setManagePhotos((v) => !v)}
                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full border text-xs transition ${
                    managePhotos
                      ? 'bg-ink text-white border-ink'
                      : 'bg-white border-borderWarm hover:border-accent text-ink'
                  }`}
                  title="管理封面/删除"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">{managePhotos ? '完成' : '管理'}</span>
                </button>
              )}
              <button
                onClick={() => onEdit(entry)}
                className="p-2 rounded-full bg-white border border-borderWarm hover:border-accent text-ink transition"
                title="编辑合集文字和日期"
              >
                <Edit3 className="w-3.5 h-3.5" />
              </button>
            </>
          )}

          {canDelete && (
            <button
              onClick={() => onDelete(entry)}
              className="p-2 rounded-full bg-white border border-borderWarm text-muted hover:text-red-600 hover:border-red-200 transition"
              title="删除整个合集"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Hidden inputs supporting BOTH photos & videos */}
      <input
        ref={cameraRef}
        type="file"
        accept="image/*,video/*"
        capture="environment"
        className="hidden"
        onChange={(e) => handleAppendFiles(e.target.files)}
      />
      <input
        ref={galleryRef}
        type="file"
        accept="image/*,video/*"
        multiple
        className="hidden"
        onChange={(e) => handleAppendFiles(e.target.files)}
      />

      {/* Upload Progress Banner */}
      {uploading && (
        <div className="bg-white rounded-2xl border border-accent/30 p-3.5 space-y-2 shadow-sm">
          <div className="flex items-center justify-between text-xs text-accent font-medium">
            <span className="flex items-center gap-1.5">
              <Loader2 className="w-4 h-4 animate-spin" />
              正在上传并处理（视频转码约需几秒）...
            </span>
            <span>{uploadProgress}%</span>
          </div>
          <div className="h-1.5 bg-paper rounded-full overflow-hidden">
            <div
              className="h-full bg-accent transition-all duration-200"
              style={{ width: `${uploadProgress}%` }}
            />
          </div>
        </div>
      )}

      {/* Clean Collection Header (Date + Title + Story) */}
      <section className="px-1 sm:px-2 pt-1 space-y-3">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white border border-borderWarm text-ink font-medium">
            <span>{entry.notebookIcon}</span>
            <span>{entry.notebookName}</span>
          </span>
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white border border-borderWarm text-ink font-medium">
            <Calendar className="w-3.5 h-3.5 text-accent" />
            {formatDateRange(entry.entryDate, entry.endDate)}
          </span>
          {babyAgeLabel && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-sage-soft text-sage font-medium">
              🍼 {babyAgeLabel}
            </span>
          )}
          {entry.isPinned && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-accent-soft text-accent font-medium">
              <Pin className="w-3 h-3" />
              精选
            </span>
          )}
        </div>

        <h1 className="font-serif text-2xl sm:text-3xl font-bold text-ink leading-snug">
          {entry.title?.trim() || formatDateRange(entry.entryDate, entry.endDate)}
        </h1>

        <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1 text-xs text-muted">
          {entry.location && (
            <span className="inline-flex items-center gap-1">
              <MapPin className="w-3.5 h-3.5 text-accent/80" />
              {entry.location}
            </span>
          )}
          {entry.weather && <span>{entry.weather}</span>}
          {entry.mood && (
            <span>
              {MOOD_EMOJI[entry.mood] || '✨'} {entry.mood}
            </span>
          )}
          <span>
            {videoCount > 0 && imageCount > 0
              ? `共 ${imageCount} 张照片 · ${videoCount} 个视频`
              : videoCount > 0
              ? `共 ${videoCount} 个视频`
              : `共 ${imageCount} 张照片`}
          </span>
        </div>

        {entry.content && (
          <p className="text-[15px] leading-relaxed text-ink/90 whitespace-pre-wrap break-words pt-1">
            {entry.content}
          </p>
        )}

        {entry.tags && entry.tags.length > 0 && (
          <div className="flex flex-wrap gap-1.5 pt-0.5">
            {entry.tags.map((tag) => (
              <button
                key={tag}
                onClick={() => onSelectTag(tag)}
                className="px-2.5 py-0.5 rounded-full bg-accent-soft/75 hover:bg-accent-soft text-accent text-xs transition"
              >
                #{tag}
              </button>
            ))}
          </div>
        )}

        {/* Prominent One-Tap Share Toggle Button (Owner) OR Shared-By Banner (Spouse) */}
        {isOwner ? (
          <button
            type="button"
            disabled={togglingShare}
            onClick={handleToggleShare}
            className={`w-full mt-2 px-4 py-3.5 rounded-2xl border flex items-center justify-between gap-3 transition active:scale-[0.99] ${
              entry.isShared
                ? 'bg-sage text-white border-sage shadow-md shadow-sage/20'
                : 'bg-white text-ink border-borderWarm hover:border-sage/60 shadow-sm'
            }`}
          >
            <div className="flex items-center gap-3 text-left min-w-0">
              <div
                className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                  entry.isShared ? 'bg-white/20 text-white' : 'bg-paper text-muted'
                }`}
              >
                {entry.isShared ? <Users className="w-5 h-5" /> : <Lock className="w-5 h-5" />}
              </div>
              <div className="min-w-0">
                <div className="text-sm font-semibold">
                  {entry.isShared ? '已共享给家人' : '当前仅自己可见'}
                </div>
                <div
                  className={`text-xs truncate ${
                    entry.isShared ? 'text-white/85' : 'text-muted'
                  }`}
                >
                  {entry.isShared
                    ? '另一半在「家人共享」里可以看到本合集'
                    : '点这里一键共享，另一半就能看到这个合集'}
                </div>
              </div>
            </div>
            <span
              className={`px-3.5 py-1.5 rounded-full text-xs font-semibold shrink-0 ${
                entry.isShared ? 'bg-white/20 text-white' : 'bg-sage text-white'
              }`}
            >
              {togglingShare ? '切换中...' : entry.isShared ? '取消共享' : '一键共享'}
            </span>
          </button>
        ) : (
          <div className="mt-2 px-4 py-3 rounded-2xl bg-sage-soft border border-sage/25 text-sage flex items-center gap-2.5 text-xs sm:text-sm font-medium">
            <Users className="w-4 h-4 shrink-0" />
            <span>由「{entry.authorName}」共享给家人的合集（仅浏览与下载）</span>
          </div>
        )}
      </section>

      {/* Airy Distraction-Free Photo & Video Stream */}
      {photos.length === 0 ? (
        <div className="bg-white rounded-3xl border border-dashed border-borderWarm p-10 text-center space-y-3">
          <p className="text-sm text-muted">这个合集还没有放照片或视频</p>
          {canModify && (
            <div className="flex items-center justify-center gap-2.5">
              <button
                onClick={() => cameraRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-accent text-white text-xs font-medium"
              >
                <Camera className="w-3.5 h-3.5" />
                <span>拍照/录视频</span>
              </button>
              <button
                onClick={() => galleryRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-paper border border-borderWarm text-ink text-xs font-medium"
              >
                <ImagePlus className="w-3.5 h-3.5" />
                <span>从相册选择</span>
              </button>
            </div>
          )}
        </div>
      ) : viewMode === 'grid' ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 sm:gap-2.5">
          {photos.map((photo, idx) => {
            const isCover = photo.id === entry.coverPhotoId;
            const isVideo = photo.mediaType === 'video';
            return (
              <div
                key={photo.id}
                className="relative group aspect-square rounded-2xl overflow-hidden bg-white shadow-[0_2px_10px_rgba(44,38,35,0.05)]"
              >
                <button
                  type="button"
                  onClick={() => onOpenLightbox(photos, idx)}
                  className="w-full h-full block overflow-hidden"
                >
                  <img
                    src={photo.thumbUrl}
                    alt=""
                    loading="lazy"
                    className="w-full h-full object-cover group-hover:scale-[1.03] transition duration-300"
                  />
                  {isVideo && (
                    <span className="absolute bottom-2 right-2 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-black/65 text-white text-[11px] font-medium">
                      <Play className="w-3 h-3 fill-current" />
                      {photo.duration > 0 ? formatDuration(photo.duration) : '视频'}
                    </span>
                  )}
                </button>
                {managePhotos && canModify && (
                  <div className="absolute top-2 right-2 flex items-center gap-1">
                    {!isCover && (
                      <button
                        type="button"
                        onClick={() => handleSetCover(photo.id)}
                        className="p-1.5 rounded-full bg-black/65 text-white hover:bg-accent transition"
                        title="设为合集封面"
                      >
                        <Star className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleRemovePhoto(photo)}
                      className="p-1.5 rounded-full bg-black/65 text-white hover:bg-red-600 transition"
                      title="删除"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
                {managePhotos && isCover && (
                  <span className="absolute top-2 left-2 px-2 py-0.5 rounded-full bg-accent text-white text-[10px]">
                    ⭐ 封面
                  </span>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        /* Airy Magazine-Style Photo & Video Roll */
        <div className="flex flex-col gap-3.5 sm:gap-5">
          {photos.map((photo, idx) => {
            const isCover = photo.id === entry.coverPhotoId;
            const isVideo = photo.mediaType === 'video' || Boolean(photo.videoUrl);
            const imgUrl = viewQuality === 'hd' ? photo.hdUrl : photo.stdUrl || photo.hdUrl;

            return (
              <div
                key={photo.id}
                className="relative group rounded-2xl sm:rounded-3xl overflow-hidden bg-white shadow-[0_3px_16px_rgba(44,38,35,0.06)]"
              >
                {isVideo ? (
                  <video
                    src={photo.videoUrl}
                    poster={photo.hdUrl}
                    controls
                    playsInline
                    preload="metadata"
                    className="w-full max-h-[75vh] bg-black block"
                  />
                ) : (
                  <img
                    src={imgUrl}
                    alt=""
                    loading={idx < 2 ? 'eager' : 'lazy'}
                    onClick={() => onOpenLightbox(photos, idx)}
                    className="w-full h-auto block cursor-zoom-in select-none"
                  />
                )}

                {canModify && (
                  <div
                    className={`absolute top-3 right-3 flex items-center gap-1.5 transition-opacity ${
                      managePhotos
                        ? 'opacity-100'
                        : 'opacity-0 pointer-events-none sm:group-hover:opacity-100 sm:group-hover:pointer-events-auto'
                    }`}
                  >
                    {isCover ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-accent/90 text-white text-[11px] font-medium backdrop-blur-sm">
                        <Star className="w-3 h-3 fill-current" />
                        当前封面
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleSetCover(photo.id);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-black/60 hover:bg-accent text-white text-[11px] backdrop-blur-sm transition"
                      >
                        <Star className="w-3 h-3" />
                        设为封面
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleRemovePhoto(photo);
                      }}
                      className="p-1.5 rounded-full bg-black/60 hover:bg-red-600 text-white backdrop-blur-sm transition"
                      title="删除"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Subtle Bottom Quick-Append Bar */}
      {canModify && (
        <section className="pt-2 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 bg-white rounded-3xl border border-borderWarm p-4">
          <label className="inline-flex items-center gap-1.5 text-xs text-muted cursor-pointer">
            <Sparkles className="w-3.5 h-3.5 text-accent" />
            <span>追加时保留 100% 原文件</span>
            <input
              type="checkbox"
              checked={keepOriginal}
              onChange={(e) => setKeepOriginal(e.target.checked)}
              className="w-4 h-4 accent-accent ml-1"
            />
          </label>
          <div className="grid grid-cols-2 sm:flex items-center gap-2">
            <button
              type="button"
              disabled={uploading}
              onClick={() => cameraRef.current?.click()}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-full bg-accent-soft hover:bg-accent/15 text-accent text-xs sm:text-sm font-medium transition"
            >
              <Camera className="w-4 h-4" />
              <span>拍图/录视频</span>
            </button>
            <button
              type="button"
              disabled={uploading}
              onClick={() => galleryRef.current?.click()}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-full bg-paper hover:bg-borderWarm/60 text-ink border border-borderWarm text-xs sm:text-sm font-medium transition"
            >
              <ImagePlus className="w-4 h-4 text-sage" />
              <span>相册追加</span>
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
