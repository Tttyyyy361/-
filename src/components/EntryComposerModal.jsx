import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Calendar,
  Camera,
  Check,
  ImagePlus,
  Loader2,
  MapPin,
  Pin,
  Sparkles,
  Tag,
  X,
} from 'lucide-react';
import { api } from '../utils/api';
import {
  computeBabyAge,
  formatBytes,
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
  const [entryDate, setEntryDate] = useState(editingEntry?.entryDate || defaultDate || getTodayStr());
  const [title, setTitle] = useState(editingEntry?.title || '');
  const [content, setContent] = useState(editingEntry?.content || '');
  const [mood, setMood] = useState(editingEntry?.mood || '');
  const [weather, setWeather] = useState(editingEntry?.weather || '');
  const [location, setLocation] = useState(editingEntry?.location || '');
  const [tags, setTags] = useState(editingEntry?.tags || []);
  const [tagInput, setTagInput] = useState('');
  const [isPinned, setIsPinned] = useState(Boolean(editingEntry?.isPinned));
  const [photos, setPhotos] = useState(editingEntry?.photos || []);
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
      setPhotos((prev) => [...prev, ...newPhotos]);

      // Offer smart EXIF date suggestion if a photo was taken on another day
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
    setPhotos((prev) => prev.filter((p) => p.id !== photo.id));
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
      setError('写几句话或至少拍一张照片再保存吧');
      return;
    }

    // Flush any unfinished tag text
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
        mood,
        weather,
        location,
        tags: finalTags,
        isPinned,
        photoIds: photos.map((p) => p.id),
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

          <div className="flex items-center gap-2">
            <select
              value={notebookId}
              onChange={(e) => setNotebookId(Number(e.target.value))}
              className="text-sm font-medium text-ink bg-paper border border-borderWarm rounded-full px-3.5 py-1.5 focus:outline-none focus:border-accent"
            >
              {writableNotebooks.map((nb) => (
                <option key={nb.id} value={nb.id}>
                  {nb.icon} {nb.name} ({nb.scope === 'shared' ? '家庭共享' : '私密'})
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={handleSave}
            disabled={saving || uploading}
            className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-accent hover:bg-accent-hover disabled:opacity-50 text-white text-sm font-medium transition shadow-sm"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
            <span>{editingEntry ? '保存' : '发布'}</span>
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
          {error && (
            <div className="bg-red-50 border border-red-200 text-red-700 text-xs sm:text-sm px-4 py-2.5 rounded-xl">
              {error}
            </div>
          )}

          {/* Photo Capture & Upload Panel */}
          <div className="bg-white rounded-2xl border border-borderWarm p-4 space-y-3">
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => cameraInputRef.current?.click()}
                disabled={uploading}
                className="flex items-center justify-center gap-2 py-3 rounded-xl bg-accent-soft hover:bg-accent/15 text-accent font-medium text-sm transition"
              >
                <Camera className="w-4 h-4" />
                <span>随手拍照</span>
              </button>
              <button
                type="button"
                onClick={() => galleryInputRef.current?.click()}
                disabled={uploading}
                className="flex items-center justify-center gap-2 py-3 rounded-xl bg-paper hover:bg-borderWarm/50 text-ink font-medium text-sm border border-borderWarm transition"
              >
                <ImagePlus className="w-4 h-4 text-sage" />
                <span>相册多选</span>
              </button>
            </div>

            {/* Hidden Native File Inputs */}
            <input
              ref={cameraInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={(e) => handleFilesSelected(e.target.files)}
            />
            <input
              ref={galleryInputRef}
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              onChange={(e) => handleFilesSelected(e.target.files)}
            />

            {/* Keep-Original Toggle */}
            <label className="flex items-center justify-between gap-2 text-xs text-muted cursor-pointer pt-0.5">
              <span className="flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-accent" />
                <span>
                  保留 100% 未压缩原图
                  <span className="hidden sm:inline text-muted/80">
                    （默认自动存 2048px 高清省空间图约 250KB）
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

            {/* Upload Progress */}
            {uploading && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs text-accent">
                  <span className="flex items-center gap-1.5">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    正在上传并生成高清图...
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

            {/* Uploaded Photos Preview Grid */}
            {photos.length > 0 && (
              <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5 pt-1">
                {photos.map((photo, idx) => (
                  <div
                    key={photo.id}
                    className="relative group aspect-square rounded-xl overflow-hidden bg-paper border border-borderWarm"
                  >
                    <img
                      src={photo.thumbUrl}
                      alt={photo.originalFilename}
                      className="w-full h-full object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => removePhoto(photo)}
                      className="absolute top-1 right-1 w-6 h-6 rounded-full bg-black/65 text-white flex items-center justify-center hover:bg-red-600 transition"
                      title="移除"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                    <div className="absolute bottom-1 left-1 right-1 flex items-center justify-between">
                      <span className="px-1.5 py-0.5 rounded bg-black/55 text-white text-[10px]">
                        {photo.hasOriginal ? '原图' : formatBytes(photo.hdSize)}
                      </span>
                      {photos.length > 1 && (
                        <div className="flex gap-0.5">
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
                  </div>
                ))}
              </div>
            )}

            {/* Smart EXIF Date Suggestion */}
            {suggestedDate && suggestedDate !== entryDate && (
              <div className="flex items-center justify-between gap-2 bg-sage-soft border border-sage/25 text-sage px-3 py-2 rounded-xl text-xs">
                <span>📷 检测到照片拍摄于 {suggestedDate}，要改成当天日期吗？</span>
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

          {/* Diary Text Editor */}
          <div className="bg-white rounded-2xl border border-borderWarm p-4 space-y-3">
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="标题（选填，例如：宝宝今天第一次叫爸爸！）"
              className="w-full text-base font-serif font-bold text-ink placeholder:text-muted/60 focus:outline-none border-b border-borderWarm/60 pb-2.5"
            />
            <textarea
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="记下此刻的心情、对话或小细节..."
              rows={5}
              className="w-full text-[15px] leading-relaxed text-ink placeholder:text-muted/60 focus:outline-none resize-y min-h-[120px]"
            />
          </div>

          {/* Date, Mood, Weather, Location, Tags */}
          <div className="bg-white rounded-2xl border border-borderWarm p-4 space-y-3.5 text-sm">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="flex items-center gap-1.5 text-xs text-muted mb-1.5">
                  <Calendar className="w-3.5 h-3.5" />
                  日记日期
                </label>
                <input
                  type="date"
                  value={entryDate}
                  onChange={(e) => setEntryDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-borderWarm bg-paper/50 focus:bg-white focus:outline-none focus:border-accent text-sm"
                />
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

            {/* Mood */}
            <div>
              <span className="block text-xs text-muted mb-1.5">心情</span>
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

            {/* Weather */}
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

            {/* Tags */}
            <div>
              <label className="flex items-center gap-1.5 text-xs text-muted mb-1.5">
                <Tag className="w-3.5 h-3.5" />
                标签（回车添加，方便以后检索）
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
                  placeholder="输入标签，如 辅食 / 里程碑"
                  className="flex-1 min-w-[140px] px-2.5 py-1 rounded-lg bg-paper/60 text-xs focus:outline-none focus:bg-white border border-transparent focus:border-borderWarm"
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

            <label className="flex items-center gap-2 text-xs text-muted cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={isPinned}
                onChange={(e) => setIsPinned(e.target.checked)}
                className="w-4 h-4 rounded accent-accent"
              />
              <Pin className="w-3.5 h-3.5 text-accent" />
              <span>置顶这篇重要日记（如百日、周岁、重要里程碑）</span>
            </label>
          </div>
        </div>
      </div>
    </div>
  );
}
