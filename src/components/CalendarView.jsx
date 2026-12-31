import React, { useEffect, useState } from 'react';
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight, Plus, Sparkles } from 'lucide-react';
import { api } from '../utils/api';
import { formatChineseDate, getCurrentMonthStr, getTodayStr } from '../utils/date';
import EntryCard from './EntryCard';

const WEEK_HEADERS = ['日', '一', '二', '三', '四', '五', '六'];

export default function CalendarView({
  notebookId,
  currentUser,
  settings,
  focusDate,
  onCreateForDate,
  onEditEntry,
  onDeleteEntry,
  onSelectTag,
  onOpenLightbox,
  refreshKey,
}) {
  const [month, setMonth] = useState(
    focusDate && /^\d{4}-\d{2}/.test(focusDate) ? focusDate.slice(0, 7) : getCurrentMonthStr()
  );
  const [daysMap, setDaysMap] = useState({});
  const [onThisDay, setOnThisDay] = useState([]);
  const [selectedDate, setSelectedDate] = useState(focusDate || getTodayStr());
  const [dayEntries, setDayEntries] = useState([]);
  const [loadingDay, setLoadingDay] = useState(false);

  useEffect(() => {
    if (focusDate && /^\d{4}-\d{2}-\d{2}$/.test(focusDate)) {
      setMonth(focusDate.slice(0, 7));
      setSelectedDate(focusDate);
    }
  }, [focusDate]);

  const [yearNum, monthNum] = month.split('-').map(Number);

  useEffect(() => {
    let active = true;
    api
      .getCalendar({ month, notebook_id: notebookId })
      .then((res) => {
        if (!active) return;
        setDaysMap(res.days || {});
        setOnThisDay(res.onThisDay || []);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [month, notebookId, refreshKey]);

  useEffect(() => {
    if (!selectedDate) return;
    let active = true;
    setLoadingDay(true);
    api
      .getEntries({ date: selectedDate, notebook_id: notebookId, limit: 50 })
      .then((res) => {
        if (!active) return;
        setDayEntries(res.entries || []);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoadingDay(false);
      });
    return () => {
      active = false;
    };
  }, [selectedDate, notebookId, refreshKey]);

  function shiftMonth(delta) {
    const d = new Date(yearNum, monthNum - 1 + delta, 1);
    const next = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    setMonth(next);
  }

  // Build calendar grid cells
  const firstDayWeekday = new Date(yearNum, monthNum - 1, 1).getDay();
  const daysInMonth = new Date(yearNum, monthNum, 0).getDate();
  const cells = [];
  for (let i = 0; i < firstDayWeekday; i++) cells.push(null);
  for (let day = 1; day <= daysInMonth; day++) {
    const ymd = `${month}-${String(day).padStart(2, '0')}`;
    cells.push({ day, ymd, info: daysMap[ymd] || null });
  }

  const todayStr = getTodayStr();
  const monthEntryCount = Object.values(daysMap).reduce((sum, item) => sum + item.count, 0);

  return (
    <div className="space-y-6">
      {/* On This Day Memories */}
      {onThisDay.length > 0 && (
        <div className="bg-gradient-to-br from-sage-soft to-white rounded-3xl border border-sage/20 p-5">
          <div className="flex items-center gap-2 text-sage font-semibold text-sm mb-3">
            <Sparkles className="w-4 h-4" />
            <span>那年今日 · 往年回忆</span>
          </div>
          <div className="space-y-3">
            {onThisDay.map((e) => (
              <EntryCard
                key={e.id}
                entry={e}
                currentUser={currentUser}
                settings={settings}
                onEdit={onEditEntry}
                onDelete={onDeleteEntry}
                onSelectTag={onSelectTag}
                onOpenLightbox={onOpenLightbox}
              />
            ))}
          </div>
        </div>
      )}

      {/* Calendar Card */}
      <div className="bg-white rounded-3xl border border-borderWarm p-4 sm:p-6 shadow-sm">
        <div className="flex items-center justify-between mb-5">
          <div>
            <h2 className="font-serif text-xl font-bold text-ink">
              {yearNum}年 {monthNum}月
            </h2>
            <p className="text-xs text-muted mt-0.5">本月共记录 {monthEntryCount} 篇日记</p>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              onClick={() => shiftMonth(-1)}
              className="p-2 rounded-xl border border-borderWarm hover:bg-paper transition"
              aria-label="上个月"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              onClick={() => {
                setMonth(getCurrentMonthStr());
                setSelectedDate(getTodayStr());
              }}
              className="px-3 py-1.5 rounded-xl border border-borderWarm text-xs font-medium hover:bg-paper transition"
            >
              今天
            </button>
            <button
              onClick={() => shiftMonth(1)}
              className="p-2 rounded-xl border border-borderWarm hover:bg-paper transition"
              aria-label="下个月"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Week Headers */}
        <div className="grid grid-cols-7 gap-1.5 text-center text-xs text-muted mb-2">
          {WEEK_HEADERS.map((w) => (
            <div key={w} className="py-1 font-medium">
              {w}
            </div>
          ))}
        </div>

        {/* Days Grid */}
        <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
          {cells.map((cell, idx) => {
            if (!cell) return <div key={`empty-${idx}`} />;
            const isSelected = cell.ymd === selectedDate;
            const isToday = cell.ymd === todayStr;
            const hasEntry = Boolean(cell.info);

            return (
              <button
                key={cell.ymd}
                type="button"
                onClick={() => setSelectedDate(cell.ymd)}
                className={`relative aspect-square rounded-2xl overflow-hidden flex flex-col items-center justify-center border transition ${
                  isSelected
                    ? 'border-accent ring-2 ring-accent/25 bg-accent-soft/50'
                    : isToday
                    ? 'border-sage/50 bg-sage-soft/40'
                    : hasEntry
                    ? 'border-borderWarm bg-paper/60 hover:border-accent/50'
                    : 'border-transparent hover:bg-paper/80'
                }`}
              >
                {cell.info?.coverPhotoId && (
                  <>
                    <img
                      src={`/api/photos/${cell.info.coverPhotoId}/thumb`}
                      alt=""
                      loading="lazy"
                      className="absolute inset-0 w-full h-full object-cover opacity-85"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/55 via-black/15 to-black/25" />
                  </>
                )}

                <span
                  className={`relative z-10 text-xs sm:text-sm font-semibold ${
                    cell.info?.coverPhotoId
                      ? 'text-white drop-shadow'
                      : isSelected
                      ? 'text-accent'
                      : isToday
                      ? 'text-sage'
                      : 'text-ink'
                  }`}
                >
                  {cell.day}
                </span>

                {hasEntry && (
                  <span
                    className={`relative z-10 mt-0.5 text-[10px] px-1.5 rounded-full ${
                      cell.info.coverPhotoId
                        ? 'bg-black/45 text-white'
                        : 'bg-accent text-white'
                    }`}
                  >
                    {cell.info.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Selected Day's Entries */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-semibold text-ink">
            <CalendarIcon className="w-4 h-4 text-accent" />
            <span>{formatChineseDate(selectedDate)}</span>
          </div>
          {currentUser?.role !== 'viewer' && (
            <button
              onClick={() => onCreateForDate(selectedDate)}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-accent-soft hover:bg-accent text-accent hover:text-white text-xs font-medium transition"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>记录这一天</span>
            </button>
          )}
        </div>

        {loadingDay ? (
          <div className="text-center py-10 text-sm text-muted">加载当天记录...</div>
        ) : dayEntries.length === 0 ? (
          <div className="bg-white rounded-3xl border border-dashed border-borderWarm p-8 text-center">
            <p className="text-sm text-muted">这一天还没有留下记录</p>
            {currentUser?.role !== 'viewer' && (
              <button
                onClick={() => onCreateForDate(selectedDate)}
                className="mt-3 inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-accent text-white text-xs font-medium hover:bg-accent-hover transition"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>补记 {selectedDate}</span>
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            {dayEntries.map((entry) => (
              <EntryCard
                key={entry.id}
                entry={entry}
                currentUser={currentUser}
                settings={settings}
                onEdit={onEditEntry}
                onDelete={onDeleteEntry}
                onSelectTag={onSelectTag}
                onOpenLightbox={onOpenLightbox}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
