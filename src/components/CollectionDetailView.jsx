import React, { useRef, useState } from 'react';
import {
  ArrowLeft,
  Calendar,
  Camera,
  Check,
  Download,
  Edit3,
  ImagePlus,
  LayoutGrid,
  LayoutList,
  Loader2,
  MapPin,
  MessageSquareText,
  Pin,
  Sparkles,
  Star,
  Trash2,
} from 'lucide-react';
import { api } from '../utils/api';
import { computeBabyAge, formatBytes, formatDateRange, MOOD_OPTIONS } from '../utils/date';

const MOOD_EMOJI = Object.fromEntries(MOOD_OPTIONS.map((m) => [m.value, m.emoji]));

export default function CollectionDetailView({
  entry,
  currentUser,
  settings,
  onBack,
  onUpdated,
  onEdit,
  onDelete,
  onSelectTag,
  onOpenLightbox,
  onToast,
}) {
  const [viewMode, setViewMode] = useState('story'); // 'story' (album book with captions) | 'grid'
  const [keepOriginal, setKeepOriginal] = useState(Boolean(settings?.defaultKeepOriginal));
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);

  // Inline caption editor state
  const [editingCaptionId, setEditingCaptionId] = useState(null);
  const [captionDraft, setCaptionDraft] = useState('');
  const [savingCaption, setSavingCaption] = useState(false);

  const cameraRef = useRef(null);
  const galleryRef = useRef(null);

  const canModify =
    currentUser &&
    currentUser.role !== 'viewer' &&
    (currentUser.id === entry.authorId ||
      currentUser.role === 'admin' ||
      (entry.notebookScope === 'shared' && currentUser.role === 'member'));

  const canDelete =
    currentUser &&
    currentUser.role !== 'viewer' &&
    (currentUser.id === entry.authorId || currentUser.role === 'admin');

  const babyAgeLabel =
    entry.isBabyBook && settings?.babyBirthday
      ? computeBabyAge(settings.babyBirthday, entry.entryDate, settings.babyName || '宝宝')
      : '';

  const photos = entry.photos || [];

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
        onToast(`已追加 ${newIds.length} 张高清照片到本合集 ✨`);
      }
    } catch (err) {
      onToast(err.message || '追加照片失败', 'error');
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

  async function handleSaveCaption(photoId) {
    if (savingCaption) return;
    setSavingCaption(true);
    try {
      await api.updatePhotoCaption(photoId, captionDraft);
      const refreshed = await api.getEntry(entry.id);
      onUpdated(refreshed.entry);
      setEditingCaptionId(null);
      onToast('照片细节备注已保存');
    } catch (err) {
      onToast(err.message, 'error');
    } finally {
      setSavingCaption(false);
    }
  }

  async function handleRemovePhoto(photo) {
    if (!window.confirm('确定从本合集中删除这张照片吗？')) return;
    try {
      await api.deletePhoto(photo.id);
      const refreshed = await api.getEntry(entry.id);
      onUpdated(refreshed.entry);
      onToast('照片已移除');
    } catch (err) {
      onToast(err.message, 'error');
    }
  }

  return (
    <div className="space-y-5 pb-10">
      {/* Top Sticky Action Bar */}
      <div className="sticky top-[57px] lg:top-0 z-20 -mx-4 sm:-mx-6 px-4 sm:px-6 py-3 bg-paper/92 backdrop-blur-md border-b border-borderWarm/70 flex items-center justify-between gap-2">
        <button
          onClick={onBack}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white border border-borderWarm hover:border-accent text-xs sm:text-sm font-medium text-ink transition"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>返回合集</span>
        </button>

        <div className="flex items-center gap-1.5 sm:gap-2">
          {canModify && (
            <>
              <button
                onClick={() => galleryRef.current?.click()}
                disabled={uploading}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-accent hover:bg-accent-hover disabled:opacity-50 text-white text-xs sm:text-sm font-medium shadow-sm transition"
              >
                <ImagePlus className="w-3.5 h-3.5" />
                <span>追加照片</span>
              </button>
              <button
                onClick={() => onEdit(entry)}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-white border border-borderWarm hover:border-accent text-xs sm:text-sm text-ink transition"
                title="编辑合集信息"
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">编辑</span>
              </button>
            </>
          )}
          {canDelete && (
            <button
              onClick={() => onDelete(entry)}
              className="p-2 rounded-full bg-white border border-borderWarm text-muted hover:text-red-600 hover:border-red-200 transition"
              title="删除整个合集"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Hidden inputs for quick-append */}
      <input
        ref={cameraRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => handleAppendFiles(e.target.files)}
      />
      <input
        ref={galleryRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => handleAppendFiles(e.target.files)}
      />

      {/* Upload Progress Banner */}
      {uploading && (
        <div className="bg-white rounded-2xl border border-accent/30 p-4 space-y-2 shadow-sm">
          <div className="flex items-center justify-between text-xs text-accent font-medium">
            <span className="flex items-center gap-1.5">
              <Loader2 className="w-4 h-4 animate-spin" />
              正在上传并追加高清照片到此合集...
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

      {/* Collection Story Header Card */}
      <section className="bg-white rounded-3xl border border-borderWarm p-5 sm:p-8 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-paper border border-borderWarm text-ink font-medium">
            <span>{entry.notebookIcon}</span>
            <span>{entry.notebookName}</span>
          </span>
          {babyAgeLabel && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-sage-soft text-sage font-medium">
              🍼 {babyAgeLabel}
            </span>
          )}
          {entry.isPinned && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-accent-soft text-accent font-medium">
              <Pin className="w-3 h-3" />
              精选置顶
            </span>
          )}
        </div>

        <h1 className="font-serif text-2xl sm:text-3xl font-bold text-ink leading-snug">
          {entry.title?.trim() || formatDateRange(entry.entryDate, entry.endDate)}
        </h1>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs sm:text-sm text-muted">
          <span className="inline-flex items-center gap-1.5 text-ink/80 font-medium">
            <Calendar className="w-4 h-4 text-accent" />
            {formatDateRange(entry.entryDate, entry.endDate)}
          </span>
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
          <span className="inline-flex items-center gap-1.5">
            <span
              className="w-5 h-5 rounded-full text-white text-[10px] font-semibold flex items-center justify-center"
              style={{ backgroundColor: entry.authorColor || '#D96B43' }}
            >
              {(entry.authorName || '家').slice(0, 1)}
            </span>
            <span>由 {entry.authorName} 创建</span>
          </span>
        </div>

        {entry.content && (
          <div className="pt-3 border-t border-borderWarm/70 text-[15px] sm:text-base leading-loose text-ink/90 whitespace-pre-wrap break-words">
            {entry.content}
          </div>
        )}

        {entry.tags && entry.tags.length > 0 && (
          <div className="flex flex-wrap gap-1.5 pt-1">
            {entry.tags.map((tag) => (
              <button
                key={tag}
                onClick={() => onSelectTag(tag)}
                className="px-3 py-1 rounded-full bg-accent-soft/75 hover:bg-accent-soft text-accent text-xs font-medium transition"
              >
                #{tag}
              </button>
            ))}
          </div>
        )}
      </section>

      {/* Photos Header & Layout Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-1">
        <div className="text-sm font-semibold text-ink">
          合集影像 · 共 {photos.length} 张
        </div>
        {photos.length > 0 && (
          <div className="inline-flex items-center bg-white border border-borderWarm rounded-full p-0.5 text-xs">
            <button
              onClick={() => setViewMode('story')}
              className={`inline-flex items-center gap-1 px-3 py-1 rounded-full transition ${
                viewMode === 'story' ? 'bg-ink text-white' : 'text-muted hover:text-ink'
              }`}
            >
              <LayoutList className="w-3.5 h-3.5" />
              <span>画册详情</span>
            </button>
            <button
              onClick={() => setViewMode('grid')}
              className={`inline-flex items-center gap-1 px-3 py-1 rounded-full transition ${
                viewMode === 'grid' ? 'bg-ink text-white' : 'text-muted hover:text-ink'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span>紧凑网格</span>
            </button>
          </div>
        )}
      </div>

      {/* Photos Content */}
      {photos.length === 0 ? (
        <div className="bg-white rounded-3xl border border-dashed border-borderWarm p-10 text-center space-y-3">
          <p className="text-sm text-muted">这个合集目前只有文字记录，还没有放照片</p>
          {canModify && (
            <div className="flex items-center justify-center gap-2.5">
              <button
                onClick={() => cameraRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-accent text-white text-xs font-medium"
              >
                <Camera className="w-3.5 h-3.5" />
                <span>拍照添加</span>
              </button>
              <button
                onClick={() => galleryRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-paper border border-borderWarm text-ink text-xs font-medium"
              >
                <ImagePlus className="w-3.5 h-3.5" />
                <span>从相册追加</span>
              </button>
            </div>
          )}
        </div>
      ) : viewMode === 'grid' ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
          {photos.map((photo, idx) => {
            const isCover = photo.id === entry.coverPhotoId;
            return (
              <div
                key={photo.id}
                className="relative group aspect-square rounded-2xl overflow-hidden bg-white border border-borderWarm/70"
              >
                <button
                  type="button"
                  onClick={() => onOpenLightbox(photos, idx)}
                  className="w-full h-full block"
                >
                  <img
                    src={photo.thumbUrl}
                    alt={photo.caption || photo.originalFilename}
                    loading="lazy"
                    className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
                  />
                </button>
                {isCover && (
                  <span className="absolute top-2 left-2 px-2 py-0.5 rounded-full bg-accent text-white text-[10px] font-medium">
                    ⭐ 封面
                  </span>
                )}
                {photo.caption && (
                  <div className="absolute inset-x-0 bottom-0 p-2 bg-gradient-to-t from-black/70 to-transparent text-[11px] text-white line-clamp-2 pointer-events-none">
                    {photo.caption}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        /* Editorial Album-Book Story Layout */
        <div className="space-y-5">
          {photos.map((photo, idx) => {
            const isCover = photo.id === entry.coverPhotoId;
            const isEditingCap = editingCaptionId === photo.id;

            return (
              <figure
                key={photo.id}
                className="bg-white rounded-3xl border border-borderWarm overflow-hidden shadow-sm"
              >
                <div className="relative bg-paper/50 flex justify-center">
                  <button
                    type="button"
                    onClick={() => onOpenLightbox(photos, idx)}
                    className="block w-full text-center cursor-zoom-in"
                  >
                    <img
                      src={photo.hdUrl}
                      alt={photo.caption || photo.originalFilename}
                      loading="lazy"
                      className="w-full max-h-[72vh] object-contain mx-auto bg-[#F4F0EA]"
                    />
                  </button>
                  {isCover && (
                    <span className="absolute top-3 left-3 px-2.5 py-1 rounded-full bg-accent text-white text-[11px] font-medium shadow">
                      ⭐ 合集封面
                    </span>
                  )}
                  <span className="absolute top-3 right-3 px-2.5 py-1 rounded-full bg-black/50 backdrop-blur-sm text-white text-[11px]">
                    {idx + 1} / {photos.length}
                  </span>
                </div>

                {/* Caption & Actions Bar */}
                <figcaption className="p-4 space-y-2.5">
                  {isEditingCap ? (
                    <div className="space-y-2">
                      <textarea
                        value={captionDraft}
                        onChange={(e) => setCaptionDraft(e.target.value)}
                        rows={2}
                        placeholder="写一句这张照片背后的小故事或细节..."
                        autoFocus
                        className="w-full px-3 py-2 rounded-xl border border-accent bg-paper/40 text-sm text-ink focus:outline-none focus:bg-white"
                      />
                      <div className="flex items-center justify-end gap-2 text-xs">
                        <button
                          type="button"
                          onClick={() => setEditingCaptionId(null)}
                          className="px-3 py-1.5 rounded-lg text-muted hover:text-ink"
                        >
                          取消
                        </button>
                        <button
                          type="button"
                          disabled={savingCaption}
                          onClick={() => handleSaveCaption(photo.id)}
                          className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-lg bg-accent text-white font-medium"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>保存备注</span>
                        </button>
                      </div>
                    </div>
                  ) : photo.caption ? (
                    <p
                      onClick={() => {
                        if (!canModify) return;
                        setEditingCaptionId(photo.id);
                        setCaptionDraft(photo.caption || '');
                      }}
                      className={`text-sm sm:text-[15px] text-ink leading-relaxed ${
                        canModify ? 'cursor-pointer hover:text-accent transition' : ''
                      }`}
                    >
                      {photo.caption}
                    </p>
                  ) : canModify ? (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingCaptionId(photo.id);
                        setCaptionDraft('');
                      }}
                      className="inline-flex items-center gap-1.5 text-xs text-muted hover:text-accent transition"
                    >
                      <MessageSquareText className="w-3.5 h-3.5" />
                      <span>给这张照片补充一句细节备注...</span>
                    </button>
                  ) : null}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-borderWarm/60 text-[11px] text-muted">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      {photo.takenAt && <span>拍摄于 {photo.takenAt}</span>}
                      {photo.cameraModel && <span>{photo.cameraModel}</span>}
                      <span>高清 {formatBytes(photo.hdSize)}</span>
                      {photo.hasOriginal && (
                        <span className="text-accent font-medium">
                          含原图 ({formatBytes(photo.originalSize)})
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      {canModify && !isCover && (
                        <button
                          type="button"
                          onClick={() => handleSetCover(photo.id)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-paper hover:bg-accent-soft hover:text-accent transition"
                        >
                          <Star className="w-3 h-3" />
                          <span>设为封面</span>
                        </button>
                      )}
                      <a
                        href={`${photo.hasOriginal ? photo.originalUrl : photo.hdUrl}?download=1`}
                        download
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-paper hover:bg-borderWarm/60 text-ink transition"
                      >
                        <Download className="w-3 h-3" />
                        <span>{photo.hasOriginal ? '下原图' : '下高清'}</span>
                      </a>
                      {canModify && (
                        <button
                          type="button"
                          onClick={() => handleRemovePhoto(photo)}
                          className="p-1 rounded-lg hover:bg-red-50 hover:text-red-600 transition"
                          title="删除这张照片"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                </figcaption>
              </figure>
            );
          })}
        </div>
      )}

      {/* Bottom Quick-Append Bar inside the Collection */}
      {canModify && (
        <section className="bg-white rounded-3xl border border-borderWarm p-4 sm:p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-ink">继续往这个合集里补充照片</h3>
              <p className="text-xs text-muted mt-0.5">
                后面翻出同一次的漏网照片，随时追加进来，全部收在一起
              </p>
            </div>
            <label className="inline-flex items-center gap-1.5 text-xs text-muted cursor-pointer">
              <Sparkles className="w-3.5 h-3.5 text-accent" />
              <span>保留 100% 原图</span>
              <input
                type="checkbox"
                checked={keepOriginal}
                onChange={(e) => setKeepOriginal(e.target.checked)}
                className="w-4 h-4 accent-accent"
              />
            </label>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              disabled={uploading}
              onClick={() => cameraRef.current?.click()}
              className="flex items-center justify-center gap-2 py-2.5 rounded-2xl bg-accent-soft hover:bg-accent/15 text-accent text-sm font-medium transition"
            >
              <Camera className="w-4 h-4" />
              <span>随手拍照追加</span>
            </button>
            <button
              type="button"
              disabled={uploading}
              onClick={() => galleryRef.current?.click()}
              className="flex items-center justify-center gap-2 py-2.5 rounded-2xl bg-paper hover:bg-borderWarm/60 text-ink border border-borderWarm text-sm font-medium transition"
            >
              <ImagePlus className="w-4 h-4 text-sage" />
              <span>从相册批量追加</span>
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
