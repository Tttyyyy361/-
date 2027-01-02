import React, { useEffect, useMemo, useState } from 'react';
import { Camera, Loader2, Play } from 'lucide-react';
import { api } from '../utils/api';
import { formatDuration } from '../utils/date';

export default function GalleryView({ notebookId, onOpenLightbox, refreshKey }) {
  const [photos, setPhotos] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setPage(1);
    api
      .getPhotos({ notebook_id: notebookId, page: 1, limit: 48 })
      .then((res) => {
        if (!active) return;
        setPhotos(res.photos || []);
        setTotal(res.total || 0);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [notebookId, refreshKey]);

  async function loadMore() {
    if (loadingMore) return;
    const nextPage = page + 1;
    setLoadingMore(true);
    try {
      const res = await api.getPhotos({ notebook_id: notebookId, page: nextPage, limit: 48 });
      setPhotos((prev) => [...prev, ...(res.photos || [])]);
      setTotal(res.total || 0);
      setPage(nextPage);
    } finally {
      setLoadingMore(false);
    }
  }

  // Group photos by YYYY-MM
  const groups = useMemo(() => {
    const map = new Map();
    photos.forEach((photo, globalIndex) => {
      const ym = (photo.entryDate || photo.createdAt || '').slice(0, 7) || '未分类';
      if (!map.has(ym)) map.set(ym, []);
      map.get(ym).push({ photo, globalIndex });
    });
    return [...map.entries()];
  }, [photos]);

  if (loading) {
    return (
      <div className="py-16 flex flex-col items-center justify-center text-muted text-sm gap-2">
        <Loader2 className="w-5 h-5 animate-spin text-accent" />
        <span>正在加载照片墙...</span>
      </div>
    );
  }

  if (photos.length === 0) {
    return (
      <div className="bg-white rounded-3xl border border-dashed border-borderWarm p-12 text-center">
        <div className="w-14 h-14 rounded-2xl bg-accent-soft text-accent flex items-center justify-center mx-auto mb-3">
          <Camera className="w-7 h-7" />
        </div>
        <h3 className="font-serif text-lg font-bold text-ink">照片墙还是空的</h3>
        <p className="text-sm text-muted mt-1">发一篇带照片的日记，这里会自动按月份整理出高清照片墙</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between text-xs text-muted px-1">
        <span>共珍藏 {total} 张照片（点击看高清大图与原图下载）</span>
      </div>

      {groups.map(([ym, items]) => {
        const label = /^\d{4}-\d{2}$/.test(ym)
          ? `${ym.slice(0, 4)}年 ${Number(ym.slice(5, 7))}月`
          : ym;

        return (
          <section key={ym} className="space-y-2.5">
            <div className="flex items-baseline justify-between px-1">
              <h3 className="font-serif text-base font-bold text-ink">{label}</h3>
              <span className="text-xs text-muted">{items.length} 张</span>
            </div>
            <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-1.5 sm:gap-2.5">
              {items.map(({ photo, globalIndex }) => (
                <button
                  key={photo.id}
                  type="button"
                  onClick={() => onOpenLightbox(photos, globalIndex)}
                  className="relative group aspect-square rounded-xl sm:rounded-2xl overflow-hidden bg-white border border-borderWarm/60"
                >
                  <img
                    src={photo.thumbUrl}
                    alt={photo.entryTitle || photo.originalFilename}
                    loading="lazy"
                    className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
                  />
                  <div className="absolute inset-x-0 bottom-0 p-1.5 bg-gradient-to-t from-black/55 to-transparent opacity-0 group-hover:opacity-100 transition text-left">
                    <p className="text-[10px] text-white truncate">{photo.entryDate}</p>
                  </div>
                  {photo.mediaType === 'video' && (
                    <span className="absolute bottom-1.5 right-1.5 inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-black/65 text-white text-[10px]">
                      <Play className="w-2.5 h-2.5 fill-current" />
                      {photo.duration > 0 ? formatDuration(photo.duration) : '视频'}
                    </span>
                  )}
                  {photo.hasOriginal && photo.mediaType !== 'video' && (
                    <span className="absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded bg-black/50 text-white text-[9px]">
                      原图
                    </span>
                  )}
                </button>
              ))}
            </div>
          </section>
        );
      })}

      {photos.length < total && (
        <div className="text-center pt-2">
          <button
            onClick={loadMore}
            disabled={loadingMore}
            className="px-6 py-2.5 rounded-full bg-white border border-borderWarm hover:border-accent text-sm text-ink transition"
          >
            {loadingMore ? '加载中...' : `加载更多（还有 ${total - photos.length} 张）`}
          </button>
        </div>
      )}
    </div>
  );
}
