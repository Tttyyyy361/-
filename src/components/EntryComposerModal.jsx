import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Calendar,
  Camera,
  Check,
  ImagePlus,
  Loader2,
  Lock,
  MapPin,
  Pin,
  Play,
  Sparkles,
  Star,
  Tag,
  Users,
  X,
} from 'lucide-react';
import { api } from '../utils/api';
import {
  computeBabyAge,
  formatDuration,
  getTodayStr,
  MOOD_OPTIONS,
  WEATHER_OPTIONS,
} from '../utils/date';

export default function EntryComposerModal({
  notebooks,
  defaultNotebookId,
  defaultDate,
  editingEntry,
  existingTags = [],
  settings,
  onClose,
  onSaved,
}) {
  const writableNotebooks = notebooks || [];
  const initialNbId =
    editingEntry?.notebookId ||
    (defaultNotebookId && defaultNotebookId !== 'all' ? Number(defaultNotebookId) : null) ||
    writableNotebooks[0]?.id ||
    '';

  const [notebookId, setNotebookId] = useState(initialNbId);
  const [title, setTitle] = useState(editingEntry?.title || '');
  const [entryDate, setEntryDate] = useState(editingEntry?.entryDate || defaultDate || getTodayStr());
  const [endDate, setEndDate] = useState(editingEntry?.endDate || '');
  const [showEndDate, setShowEndDate] = useState(Boolean(editingEntry?.endDate));
  const [content, setContent] = useState(editingEntry?.content || '');
  const [mood, setMood] = useState(editingEntry?.mood || '');
  const [weather, setWeather] = useState(editingEntry?.weather || '');
  const [location, setLocation] = useState(editingEntry?.location || '');
  const [tags, setTags] = useState(editingEntry?.tags || []);
  const [tagInput, setTagInput] = useState('');
  const [isPinned, setIsPinned] = useState(Boolean(editingEntry?.isPinned));
  const [isShared, setIsShared] = useState(Boolean(editingEntry?.isShared));
  const [photos, setPhotos] = useState(editingEntry?.photos || []);
  const [coverPhotoId, setCoverPhotoId] = useState(
    editingEntry?.coverPhotoId || editingEntry?.photos?.[0]?.id || null
  );
  const [captions, setCaptions] = useState(() => {
    const map = {};
    for (const p of editingEntry?.photos || []) {
      if (p.caption) map[p.id] = p.caption;
    }
    return map;
  });
  const [keepOriginal, setKeepOriginal] = useState(Boolean(settings?.defaultKeepOriginal));

  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [suggestedDate, setSuggestedDate] = useState('');

  const cameraInputRef = useRef(null);
  const galleryInputRef = useRef(null);

  const selectedNotebook = useMemo(
    () => writableNotebooks.find((n) => Number(n.id) === Number(notebookId)),
    [writableNotebooks, notebookId]
  );

  const babyAgePreview =
    selectedNotebook?.isBabyBook && settings?.babyBirthday
      ? computeBabyAge(settings.babyBirthday, entryDate, settings.babyName || '宝宝')
      : '';

  async function handleFilesSelected(fileList) {
    const files = Array.from(fileList || []);
    if (files.length === 0) return;

    setError('');
    setUploading(true);
    setUploadProgress(5);
    try {
      const res = await api.uploadPhotos(files, keepOriginal, (pct) => {
        setUploadProgress(Math.min(95, pct));
      });
      const newPhotos = res.photos || [];
      setPhotos((prev) => {
        const merged = [...prev, ...newPhotos];
        if (!coverPhotoId && merged[0]) {
          setCoverPhotoId(merged[0].id);
        }
        return merged;
      });

      const firstExif = newPhotos.find((p) => p.takenAt)?.takenAt;
      if (firstExif) {
        const exifYmd = firstExif.slice(0, 10);
        if (/^\d{4}-\d{2}-\d{2}$/.test(exifYmd) && exifYmd !== entryDate) {
          setSuggestedDate(exifYmd);
        }
      }
      if (res.failed?.length) {
        setError(`有 ${res.failed.length} 张文件无法识别为图片，已跳过`);
      }
    } catch (err) {
      setError(err.message || '图片上传失败');
    } finally {
      setUploading(false);
      setUploadProgress(0);
      if (cameraInputRef.current) cameraInputRef.current.value = '';
      if (galleryInputRef.current) galleryInputRef.current.value = '';
    }
  }

  function removePhoto(photo) {
    setPhotos((prev) => {
      const next = prev.filter((p) => p.id !== photo.id);
      if (coverPhotoId === photo.id) {
        setCoverPhotoId(next[0]?.id || null);
      }
      return next;
    });
    if (!photo.entryId) {
      api.deletePhoto(photo.id).catch(() => {});
    }
  }

  function movePhoto(idx, dir) {
    setPhotos((prev) => {
      const target = idx + dir;
      if (target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      [next[idx], next[target]] = [next[target], next[idx]];
      return next;
    });
  }

  function addTagFromInput() {
    const cleaned = tagInput.trim().replace(/^#/, '');
    if (!cleaned) return;
    if (!tags.includes(cleaned) && tags.length < 15) {
      setTags([...tags, cleaned]);
    }
    setTagInput('');
  }

  async function handleSave() {
    if (uploading || saving) return;
    setError('');
    if (!notebookId) {
      setError('请先选择一个笔记本');
      return;
    }
    if (!title.trim() && !content.trim() && photos.length === 0) {
      setError('请给合集起个名字，或者先拍几张照片吧');
      return;
    }

    let finalTags = [...tags];
    const pendingTag = tagInput.trim().replace(/^#/, '');
    if (pendingTag && !finalTags.includes(pendingTag)) {
      finalTags.push(pendingTag);
    }

    setSaving(true);
    try {
      const payload = {
        notebookId: Number(notebookId),
        title,
        content,
        entryDate,
        endDate: showEndDate && endDate && endDate >= entryDate ? endDate : '',
        coverPhotoId: coverPhotoId || photos[0]?.id || null,
        mood,
        weather,
        location,
        tags: finalTags,
        isPinned,
        isShared,
        photoIds: photos.map((p) => p.id),
        photoCaptions: captions,
      };
      const res = editingEntry
        ? await api.updateEntry(editingEntry.id, payload)
        : await api.createEntry(payload);
      onSaved(res.entry, Boolean(editingEntry));
    } catch (err) {
      setError(err.message || '保存失败');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-40 bg-black/50 backdrop-blur-[2px] flex items-end sm:items-center justify-center sm:p-4">
      <div className="w-full sm:max-w-2xl bg-paper sm:rounded-3xl rounded-t-3xl max-h-[94vh] flex flex-col shadow-2xl border border-borderWarm overflow-hidden">
        {/* Top Action Bar */}
        <div className="flex items-center justify-between px-4 sm:px-6 py-3.5 bg-white border-b border-borderWarm shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="text-sm text-muted hover:text-ink px-2 py-1 rounded-lg transition"
          >
            取消
          </button>

          <select
            value={notebookId}
            onChange={(e) => setNotebookId(Number(e.target.value))}
            className="text-sm font-medium text-ink bg-paper border border-borderWarm rounded-full px-3.5 py-1.5 focus:outline-none focus:border-accent"
          >
            {writableNotebooks.map((nb) => (
              <option key={nb.id} value={nb.id}>
                {nb.icon} {nb.name}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={handleSave}
            disabled={saving || uploading}
            className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-accent hover:bg-accent-hover disabled:opacity-50 text-white text-sm font-medium transition shadow-sm"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
            <span>{editingEntry ? '保存合集' : '创建合集'}</span>
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
          {error && (
            <div className="bg-red-50 border border-red-200 text-red-700 text-xs sm:text-sm px-4 py-2.5 rounded-xl">
              {error}
            </div>
          )}

          {/* Collection Title & Details */}
          <div className="bg-white rounded-2xl border border-borderWarm p-4 space-y-3">
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="合集名称（如：深圳湾看海鸥 / 宝宝1岁生日 / 三亚亲子游）"
              className="w-full text-base sm:text-lg font-serif font-bold text-ink placeholder:text-muted/60 focus:outline-none border-b border-borderWarm/70 pb-2.5"
            />
            <textarea
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="记录这次的点滴细节、趣事、对话或心情，以后翻看合集一眼就能回想起来..."
              rows={4}
              className="w-full text-[15px] leading-relaxed text-ink placeholder:text-muted/60 focus:outline-none resize-y min-h-[100px]"
            />
          </div>

          {/* Photo Capture & Batch Upload Panel */}
          <div className="bg-white rounded-2xl border border-borderWarm p-4 space-y-3">
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => cameraInputRef.current?.click()}
                disabled={uploading}
                className="flex items-center justify-center gap-2 py-3 rounded-xl bg-accent-soft hover:bg-accent/15 text-accent font-medium text-sm transition"
              >
                <Camera className="w-4 h-4" />
                <span>拍照 / 录视频</span>
              </button>
              <button
                type="button"
                onClick={() => galleryInputRef.current?.click()}
                disabled={uploading}
                className="flex items-center justify-center gap-2 py-3 rounded-xl bg-paper hover:bg-borderWarm/50 text-ink font-medium text-sm border border-borderWarm transition"
              >
                <ImagePlus className="w-4 h-4 text-sage" />
                <span>选照片 / 视频</span>
              </button>
            </div>

            <input
              ref={cameraInputRef}
              type="file"
              accept="image/*,video/*"
              capture="environment"
              className="hidden"
              onChange={(e) => handleFilesSelected(e.target.files)}
            />
            <input
              ref={galleryInputRef}
              type="file"
              accept="image/*,video/*"
              multiple
              className="hidden"
              onChange={(e) => handleFilesSelected(e.target.files)}
            />

            <label className="flex items-center justify-between gap-2 text-xs text-muted cursor-pointer pt-0.5">
              <span className="flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-accent" />
                <span>
                  保留 100% 原始大文件
                  <span className="hidden sm:inline text-muted/80">
                    （默认自动省空间优化：照片约 250KB、视频转 720p 秒播）
                  </span>
                </span>
              </span>
              <input
                type="checkbox"
                checked={keepOriginal}
                onChange={(e) => setKeepOriginal(e.target.checked)}
                className="w-4 h-4 rounded accent-accent"
              />
            </label>

            {uploading && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs text-accent">
                  <span className="flex items-center gap-1.5">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    正在上传并优化画质（视频转码约需几秒）...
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

            {/* Clean Compact Photo Grid with Cover Star & Reorder */}
            {photos.length > 0 && (
              <div className="space-y-2 pt-1">
                <div className="text-xs text-muted">
                  已选 {photos.length} 张（点 ⭐ 设为合集封面，箭头调整顺序）
                </div>
                <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                  {photos.map((photo, idx) => {
                    const isCover = (coverPhotoId || photos[0]?.id) === photo.id;
                    return (
                      <div
                        key={photo.id}
                        className={`relative aspect-square rounded-xl overflow-hidden bg-paper border ${
                          isCover ? 'border-accent ring-2 ring-accent/25' : 'border-borderWarm'
                        }`}
                      >
                        <img
                          src={photo.thumbUrl}
                          alt=""
                          className="w-full h-full object-cover"
                        />
                        {photo.mediaType === 'video' && (
                          <span className="absolute bottom-1 left-1 inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-black/65 text-white text-[9px]">
                            <Play className="w-2.5 h-2.5 fill-current" />
                            {photo.duration > 0 ? formatDuration(photo.duration) : '视频'}
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => setCoverPhotoId(photo.id)}
                          className={`absolute top-1 left-1 px-1.5 py-0.5 rounded-full text-[10px] flex items-center gap-0.5 transition ${
                            isCover
                              ? 'bg-accent text-white font-medium'
                              : 'bg-black/55 text-white/90 hover:bg-accent'
                          }`}
                          title="设为封面"
                        >
                          <Star className={`w-3 h-3 ${isCover ? 'fill-current' : ''}`} />
                          {isCover && <span>封面</span>}
                        </button>
                        <button
                          type="button"
                          onClick={() => removePhoto(photo)}
                          className="absolute top-1 right-1 w-6 h-6 rounded-full bg-black/60 hover:bg-red-600 text-white flex items-center justify-center transition"
                          title="移除"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                        {photos.length > 1 && (
                          <div className="absolute bottom-1 right-1 flex gap-0.5">
                            {idx > 0 && (
                              <button
                                type="button"
                                onClick={() => movePhoto(idx, -1)}
                                className="w-5 h-5 rounded bg-black/55 text-white flex items-center justify-center"
                              >
                                <ArrowLeft className="w-3 h-3" />
                              </button>
                            )}
                            {idx < photos.length - 1 && (
                              <button
                                type="button"
                                onClick={() => movePhoto(idx, 1)}
                                className="w-5 h-5 rounded bg-black/55 text-white flex items-center justify-center"
                              >
                                <ArrowRight className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {suggestedDate && suggestedDate !== entryDate && (
              <div className="flex items-center justify-between gap-2 bg-sage-soft border border-sage/25 text-sage px-3 py-2 rounded-xl text-xs">
                <span>📷 检测到照片拍摄于 {suggestedDate}，要把合集日期改成那天吗？</span>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setEntryDate(suggestedDate);
                      setSuggestedDate('');
                    }}
                    className="px-2.5 py-1 rounded-lg bg-sage text-white font-medium"
                  >
                    改为当天
                  </button>
                  <button
                    type="button"
                    onClick={() => setSuggestedDate('')}
                    className="p-1 text-sage/70 hover:text-sage"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Date Range, Location, Mood, Weather, Tags */}
          <div className="bg-white rounded-2xl border border-borderWarm p-4 space-y-3.5 text-sm">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="flex items-center gap-1.5 text-xs text-muted">
                    <Calendar className="w-3.5 h-3.5" />
                    {showEndDate ? '开始日期' : '记录日期'}
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setShowEndDate((v) => !v);
                      if (showEndDate) setEndDate('');
                    }}
                    className="text-[11px] text-accent hover:underline"
                  >
                    {showEndDate ? '改为单天' : '+ 多日行程区间'}
                  </button>
                </div>
                <div className={showEndDate ? 'grid grid-cols-2 gap-2' : ''}>
                  <input
                    type="date"
                    value={entryDate}
                    onChange={(e) => setEntryDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-borderWarm bg-paper/50 focus:bg-white focus:outline-none focus:border-accent text-sm"
                  />
                  {showEndDate && (
                    <input
                      type="date"
                      value={endDate}
                      min={entryDate}
                      onChange={(e) => setEndDate(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-borderWarm bg-paper/50 focus:bg-white focus:outline-none focus:border-accent text-sm"
                    />
                  )}
                </div>
                {babyAgePreview && (
                  <p className="text-xs text-sage mt-1 font-medium">🍼 {babyAgePreview}</p>
                )}
              </div>

              <div>
                <label className="flex items-center gap-1.5 text-xs text-muted mb-1.5">
                  <MapPin className="w-3.5 h-3.5" />
                  地点（选填）
                </label>
                <input
                  type="text"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="例如：深圳湾公园 / 家里客厅"
                  className="w-full px-3 py-2 rounded-xl border border-borderWarm bg-paper/50 focus:bg-white focus:outline-none focus:border-accent text-sm"
                />
              </div>
            </div>

            <div>
              <span className="block text-xs text-muted mb-1.5">氛围 / 心情</span>
              <div className="flex flex-wrap gap-1.5">
                {MOOD_OPTIONS.map((m) => {
                  const active = mood === m.value;
                  return (
                    <button
                      key={m.value}
                      type="button"
                      onClick={() => setMood(active ? '' : m.value)}
                      className={`px-2.5 py-1 rounded-full text-xs border transition ${
                        active
                          ? 'bg-accent text-white border-accent'
                          : 'bg-paper text-ink/80 border-borderWarm hover:border-accent/40'
                      }`}
                    >
                      {m.emoji} {m.value}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <span className="block text-xs text-muted mb-1.5">天气</span>
              <div className="flex flex-wrap gap-1.5">
                {WEATHER_OPTIONS.map((w) => {
                  const active = weather === w;
                  return (
                    <button
                      key={w}
                      type="button"
                      onClick={() => setWeather(active ? '' : w)}
                      className={`px-2.5 py-1 rounded-full text-xs border transition ${
                        active
                          ? 'bg-sage text-white border-sage'
                          : 'bg-paper text-ink/80 border-borderWarm hover:border-sage/40'
                      }`}
                    >
                      {w}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="flex items-center gap-1.5 text-xs text-muted mb-1.5">
                <Tag className="w-3.5 h-3.5" />
                分类标签（回车添加，方便以后秒找合集）
              </label>
              <div className="flex flex-wrap items-center gap-1.5 mb-2">
                {tags.map((t) => (
                  <span
                    key={t}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-accent-soft text-accent text-xs"
                  >
                    #{t}
                    <button
                      type="button"
                      onClick={() => setTags(tags.filter((x) => x !== t))}
                      className="hover:text-ink"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
                <input
                  type="text"
                  value={tagInput}
                  onChange={(e) => setTagInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ',' || e.key === '，') {
                      e.preventDefault();
                      addTagFromInput();
                    }
                  }}
                  onBlur={addTagFromInput}
                  placeholder="如：亲子游 / 生日 / 里程碑 / 美食"
                  className="flex-1 min-w-[160px] px-2.5 py-1 rounded-lg bg-paper/60 text-xs focus:outline-none focus:bg-white border border-transparent focus:border-borderWarm"
                />
              </div>
              {existingTags.length > 0 && (
                <div className="flex flex-wrap gap-1">
                  {existingTags
                    .filter((t) => !tags.includes(t.name))
                    .slice(0, 8)
                    .map((t) => (
                      <button
                        key={t.name}
                        type="button"
                        onClick={() => setTags([...tags, t.name])}
                        className="px-2 py-0.5 rounded-full bg-paper hover:bg-borderWarm/60 text-[11px] text-muted"
                      >
                        + #{t.name}
                      </button>
                    ))}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => setIsShared((v) => !v)}
              className={`w-full px-3.5 py-3 rounded-2xl border flex items-center justify-between gap-3 transition ${
                isShared
                  ? 'bg-sage-soft border-sage/40 text-sage'
                  : 'bg-paper/60 border-borderWarm text-ink'
              }`}
            >
              <div className="flex items-center gap-2.5 text-left">
                {isShared ? (
                  <Users className="w-4 h-4 text-sage shrink-0" />
                ) : (
                  <Lock className="w-4 h-4 text-muted shrink-0" />
                )}
                <div>
                  <div className="text-xs sm:text-sm font-semibold">
                    {isShared ? '同时共享给家人' : '仅自己可见（默认）'}
                  </div>
                  <div className="text-[11px] opacity-75">
                    {isShared
                      ? '发布后另一半可在「家人共享」看到'
                      : '只有你自己能看到，发布后也能随时一键开启共享'}
                  </div>
                </div>
              </div>
              <span
                className={`px-3 py-1 rounded-full text-xs font-semibold shrink-0 ${
                  isShared ? 'bg-sage text-white' : 'bg-white border border-borderWarm text-muted'
                }`}
              >
                {isShared ? '已开启' : '未共享'}
              </span>
            </button>

            <label className="flex items-center gap-2 text-xs text-muted cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={isPinned}
                onChange={(e) => setIsPinned(e.target.checked)}
                className="w-4 h-4 rounded accent-accent"
              />
              <Pin className="w-3.5 h-3.5 text-accent" />
              <span>标为精选置顶合集（如周岁礼、毕业旅行等特别珍贵的回忆）</span>
            </label>
          </div>
        </div>
      </div>
    </div>
  );
}
