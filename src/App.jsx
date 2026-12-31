import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Calendar,
  Camera,
  Image as ImageIcon,
  Loader2,
  Plus,
  Search,
  Settings,
  Sparkles,
  Tag,
  X,
} from 'lucide-react';
import { api } from './utils/api';
import { computeBabyAge, getTodayStr } from './utils/date';
import AuthScreen from './components/AuthScreen';
import EntryCard from './components/EntryCard';
import EntryComposerModal from './components/EntryComposerModal';
import PhotoLightbox from './components/PhotoLightbox';
import CalendarView from './components/CalendarView';
import GalleryView from './components/GalleryView';
import SettingsView from './components/SettingsView';

export default function App() {
  const [booting, setBooting] = useState(true);
  const [initialized, setInitialized] = useState(true);
  const [siteNamePreview, setSiteNamePreview] = useState('小家时光');

  const [user, setUser] = useState(null);
  const [settings, setSettings] = useState(null);
  const [notebooks, setNotebooks] = useState([]);

  // Navigation & filter state
  const [activeTab, setActiveTab] = useState('timeline'); // timeline | calendar | gallery | settings
  const [selectedNotebook, setSelectedNotebook] = useState('all'); // 'all' or notebook id
  const [searchInput, setSearchInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTag, setSelectedTag] = useState('');

  // Timeline data
  const [entries, setEntries] = useState([]);
  const [totalEntries, setTotalEntries] = useState(0);
  const [page, setPage] = useState(1);
  const [loadingEntries, setLoadingEntries] = useState(false);
  const [tags, setTags] = useState([]);
  const [refreshKey, setRefreshKey] = useState(0);

  // Composer & Lightbox
  const [composerOpen, setComposerOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState(null);
  const [composerDate, setComposerDate] = useState('');
  const [calendarFocusDate, setCalendarFocusDate] = useState('');
  const [lightboxState, setLightboxState] = useState(null); // { photos, index }

  // Toast feedback
  const [toast, setToast] = useState(null);
  const showToast = useCallback((message, type = 'success') => {
    setToast({ message, type, id: Date.now() });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(t);
  }, [toast]);

  // Initial boot: check system init status & existing session
  useEffect(() => {
    let active = true;
    async function boot() {
      try {
        const st = await api.getStatus();
        if (!active) return;
        setInitialized(st.initialized);
        setSiteNamePreview(st.siteName || '小家时光');
        if (st.initialized) {
          try {
            const me = await api.me();
            if (!active) return;
            setUser(me.user);
            setSettings(me.settings);
            setNotebooks(me.notebooks || []);
          } catch (_) {
            // Not logged in yet
          }
        }
      } finally {
        if (active) setBooting(false);
      }
    }
    boot();
    return () => {
      active = false;
    };
  }, []);

  // Update browser document title
  useEffect(() => {
    document.title = `${settings?.siteName || siteNamePreview} · 家庭图文日记`;
  }, [settings?.siteName, siteNamePreview]);

  // Debounce search input
  useEffect(() => {
    const t = setTimeout(() => setSearchQuery(searchInput.trim()), 260);
    return () => clearTimeout(t);
  }, [searchInput]);

  // Load timeline entries & tags
  const fetchEntries = useCallback(
    async (pageNum = 1, append = false) => {
      if (!user) return;
      setLoadingEntries(true);
      try {
        const res = await api.getEntries({
          notebook_id: selectedNotebook,
          q: searchQuery,
          tag: selectedTag,
          page: pageNum,
          limit: 15,
        });
        setEntries((prev) => (append ? [...prev, ...(res.entries || [])] : res.entries || []));
        setTotalEntries(res.total || 0);
        setPage(pageNum);
      } catch (err) {
        showToast(err.message, 'error');
      } finally {
        setLoadingEntries(false);
      }
    },
    [user, selectedNotebook, searchQuery, selectedTag, showToast]
  );

  useEffect(() => {
    if (!user || activeTab !== 'timeline') return;
    fetchEntries(1, false);
  }, [user, activeTab, fetchEntries, refreshKey]);

  useEffect(() => {
    if (!user) return;
    api
      .getTags()
      .then((res) => setTags(res.tags || []))
      .catch(() => {});
  }, [user, refreshKey]);

  const refreshNotebooks = useCallback(async () => {
    try {
      const res = await api.getNotebooks();
      setNotebooks(res.notebooks || []);
    } catch (_) {}
  }, []);

  function handleAuthSuccess(res) {
    setInitialized(true);
    setUser(res.user);
    setSettings(res.settings);
    setNotebooks(res.notebooks || []);
    setRefreshKey((k) => k + 1);
  }

  async function handleLogout() {
    try {
      await api.logout();
    } catch (_) {}
    setUser(null);
    setEntries([]);
    setSelectedNotebook('all');
    setActiveTab('timeline');
  }

  function openNewComposer(dateStr = '') {
    setEditingEntry(null);
    setComposerDate(dateStr);
    setComposerOpen(true);
  }

  function openEditComposer(entry) {
    setEditingEntry(entry);
    setComposerDate(entry.entryDate);
    setComposerOpen(true);
  }

  async function handleDeleteEntry(entry) {
    if (!window.confirm('确定删除这篇日记及其照片吗？删除后无法恢复。')) return;
    try {
      await api.deleteEntry(entry.id);
      setRefreshKey((k) => k + 1);
      refreshNotebooks();
      showToast('日记已删除');
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  function handleEntrySaved(_saved, isEdit) {
    setComposerOpen(false);
    setEditingEntry(null);
    setRefreshKey((k) => k + 1);
    refreshNotebooks();
    showToast(isEdit ? '日记已更新' : '新日记已保存 ✨');
  }

  const babyTodayAge = useMemo(() => {
    if (!settings?.babyBirthday) return '';
    return computeBabyAge(settings.babyBirthday, getTodayStr(), settings.babyName || '宝宝');
  }, [settings]);

  const currentNotebookObj = useMemo(() => {
    if (selectedNotebook === 'all') return null;
    return notebooks.find((n) => Number(n.id) === Number(selectedNotebook)) || null;
  }, [notebooks, selectedNotebook]);

  if (booting) {
    return (
      <div className="min-h-screen bg-paper flex flex-col items-center justify-center gap-3 text-muted">
        <Loader2 className="w-7 h-7 animate-spin text-accent" />
        <span className="text-sm">正在打开小家时光...</span>
      </div>
    );
  }

  if (!user) {
    return (
      <AuthScreen
        initialized={initialized}
        siteName={siteNamePreview}
        onSuccess={handleAuthSuccess}
      />
    );
  }

  const canWrite = user.role !== 'viewer';

  return (
    <div className="min-h-screen bg-paper text-ink flex flex-col lg:flex-row">
      {/* Desktop Left Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-72 lg:fixed lg:inset-y-0 bg-white border-r border-borderWarm px-5 py-6 justify-between">
        <div className="space-y-6 overflow-y-auto pr-1">
          {/* Brand */}
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#E67E53] to-[#C95933] text-white flex items-center justify-center shadow-sm">
              <Camera className="w-6 h-6" />
            </div>
            <div className="min-w-0">
              <h1 className="font-serif text-lg font-bold text-ink truncate">
                {settings?.siteName || '小家时光'}
              </h1>
              {babyTodayAge ? (
                <p className="text-xs text-sage font-medium truncate">🍼 {babyTodayAge}</p>
              ) : (
                <p className="text-xs text-muted truncate">家庭私人高清图文日记</p>
              )}
            </div>
          </div>

          {/* Primary CTA */}
          {canWrite && (
            <button
              onClick={() => openNewComposer()}
              className="w-full py-3 rounded-2xl bg-accent hover:bg-accent-hover text-white font-medium text-sm shadow-md shadow-accent/20 flex items-center justify-center gap-2 transition"
            >
              <Camera className="w-4 h-4" />
              <span>拍照 / 记一笔</span>
            </button>
          )}

          {/* Main Navigation */}
          <nav className="space-y-1">
            {[
              { id: 'timeline', label: '时光时间线', icon: BookOpen },
              { id: 'calendar', label: '日历回看', icon: Calendar },
              { id: 'gallery', label: '高清照片墙', icon: ImageIcon },
              { id: 'settings', label: '家人与设置', icon: Settings },
            ].map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setActiveTab(item.id)}
                  className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition ${
                    active
                      ? 'bg-accent-soft text-accent'
                      : 'text-ink/80 hover:bg-paper hover:text-ink'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Notebooks */}
          <div className="space-y-1.5 pt-2 border-t border-borderWarm/70">
            <div className="px-3 text-[11px] font-semibold text-muted uppercase tracking-wider">
              笔记本
            </div>
            <button
              onClick={() => {
                setSelectedNotebook('all');
                if (activeTab === 'settings') setActiveTab('timeline');
              }}
              className={`w-full flex items-center justify-between px-3.5 py-2 rounded-xl text-sm transition ${
                selectedNotebook === 'all'
                  ? 'bg-paper font-semibold text-ink border border-borderWarm'
                  : 'text-muted hover:bg-paper/60 hover:text-ink'
              }`}
            >
              <span>✨ 全部日记</span>
              <span className="text-xs text-muted">
                {notebooks.reduce((s, n) => s + (n.entryCount || 0), 0)}
              </span>
            </button>
            {notebooks.map((nb) => {
              const active = String(selectedNotebook) === String(nb.id);
              return (
                <button
                  key={nb.id}
                  onClick={() => {
                    setSelectedNotebook(nb.id);
                    if (activeTab === 'settings') setActiveTab('timeline');
                  }}
                  className={`w-full flex items-center justify-between gap-2 px-3.5 py-2 rounded-xl text-sm transition ${
                    active
                      ? 'bg-paper font-semibold text-ink border border-borderWarm'
                      : 'text-muted hover:bg-paper/60 hover:text-ink'
                  }`}
                >
                  <span className="truncate">
                    {nb.icon} {nb.name}
                  </span>
                  <span className="text-xs text-muted shrink-0">{nb.entryCount || 0}</span>
                </button>
              );
            })}
          </div>

          {/* Popular Tags */}
          {tags.length > 0 && (
            <div className="space-y-2 pt-2 border-t border-borderWarm/70">
              <div className="px-3 text-[11px] font-semibold text-muted uppercase tracking-wider">
                常用标签
              </div>
              <div className="flex flex-wrap gap-1.5 px-2">
                {tags.slice(0, 14).map((t) => {
                  const active = selectedTag === t.name;
                  return (
                    <button
                      key={t.name}
                      onClick={() => {
                        setSelectedTag(active ? '' : t.name);
                        setActiveTab('timeline');
                      }}
                      className={`px-2.5 py-1 rounded-full text-xs transition ${
                        active
                          ? 'bg-accent text-white'
                          : 'bg-paper hover:bg-borderWarm/60 text-muted'
                      }`}
                    >
                      #{t.name}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* User Footer */}
        <button
          onClick={() => setActiveTab('settings')}
          className="mt-4 pt-4 border-t border-borderWarm/70 flex items-center gap-3 text-left hover:opacity-80 transition"
        >
          <div
            className="w-9 h-9 rounded-full text-white font-semibold text-sm flex items-center justify-center shrink-0"
            style={{ backgroundColor: user.avatarColor || '#D96B43' }}
          >
            {user.displayName.slice(0, 1)}
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-sm font-semibold text-ink truncate">{user.displayName}</div>
            <div className="text-xs text-muted truncate">
              {user.role === 'admin'
                ? '家庭管理员'
                : user.role === 'viewer'
                ? '长辈只读账号'
                : '家庭成员'}
            </div>
          </div>
        </button>
      </aside>

      {/* Mobile Top Header */}
      <header className="lg:hidden sticky top-0 z-30 bg-paper/90 backdrop-blur-md border-b border-borderWarm/80 px-4 py-3 safe-top">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="font-serif text-lg font-bold text-ink truncate">
                {settings?.siteName || '小家时光'}
              </h1>
              {babyTodayAge && (
                <span className="px-2 py-0.5 rounded-full bg-sage-soft text-sage text-[11px] font-medium truncate">
                  🍼 {babyTodayAge}
                </span>
              )}
            </div>
          </div>

          {activeTab !== 'settings' && (
            <select
              value={selectedNotebook}
              onChange={(e) =>
                setSelectedNotebook(e.target.value === 'all' ? 'all' : Number(e.target.value))
              }
              className="text-xs font-medium bg-white border border-borderWarm rounded-full px-3 py-1.5 text-ink max-w-[140px] focus:outline-none focus:border-accent"
            >
              <option value="all">✨ 全部笔记本</option>
              {notebooks.map((nb) => (
                <option key={nb.id} value={nb.id}>
                  {nb.icon} {nb.name}
                </option>
              ))}
            </select>
          )}
        </div>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 lg:pl-72 pb-24 lg:pb-12">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 py-5 sm:py-8">
          {/* Timeline View */}
          {activeTab === 'timeline' && (
            <div className="space-y-5">
              {/* Search Bar + Active Filters */}
              <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="search"
                    value={searchInput}
                    onChange={(e) => setSearchInput(e.target.value)}
                    placeholder="搜索日记内容、标题、地点或标签..."
                    className="w-full pl-10 pr-9 py-2.5 rounded-2xl bg-white border border-borderWarm text-sm focus:outline-none focus:border-accent shadow-[0_1px_4px_rgba(0,0,0,0.02)]"
                  />
                  {searchInput && (
                    <button
                      onClick={() => setSearchInput('')}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-muted hover:text-ink"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>

              {(currentNotebookObj || selectedTag) && (
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  {currentNotebookObj && (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white border border-borderWarm text-ink">
                      {currentNotebookObj.icon} {currentNotebookObj.name}
                      <button
                        onClick={() => setSelectedNotebook('all')}
                        className="text-muted hover:text-ink"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </span>
                  )}
                  {selectedTag && (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-accent-soft text-accent font-medium">
                      <Tag className="w-3 h-3" />#{selectedTag}
                      <button onClick={() => setSelectedTag('')} className="hover:text-ink">
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </span>
                  )}
                </div>
              )}

              {/* Entries List */}
              {loadingEntries && entries.length === 0 ? (
                <div className="py-16 flex flex-col items-center gap-2 text-muted text-sm">
                  <Loader2 className="w-6 h-6 animate-spin text-accent" />
                  <span>正在翻开日记本...</span>
                </div>
              ) : entries.length === 0 ? (
                <div className="bg-white rounded-3xl border border-dashed border-borderWarm p-10 sm:p-14 text-center space-y-3">
                  <div className="w-16 h-16 rounded-2xl bg-accent-soft text-accent flex items-center justify-center mx-auto">
                    <Sparkles className="w-8 h-8" />
                  </div>
                  <h2 className="font-serif text-xl font-bold text-ink">
                    {searchQuery || selectedTag
                      ? '没有找到匹配的日记'
                      : '欢迎来到你们的小家时光'}
                  </h2>
                  <p className="text-sm text-muted max-w-sm mx-auto leading-relaxed">
                    {searchQuery || selectedTag
                      ? '换个关键词试试，或者清除筛选条件'
                      : '拍一张今天的照片，写下几句随笔，珍藏家人和宝宝成长的每一个可爱瞬间。'}
                  </p>
                  {canWrite && !searchQuery && !selectedTag && (
                    <div className="pt-2">
                      <button
                        onClick={() => openNewComposer()}
                        className="inline-flex items-center gap-2 px-6 py-3 rounded-full bg-accent hover:bg-accent-hover text-white text-sm font-medium shadow-md shadow-accent/20 transition"
                      >
                        <Camera className="w-4 h-4" />
                        <span>拍下第一张照片记日记</span>
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-4">
                  {entries.map((entry) => (
                    <EntryCard
                      key={entry.id}
                      entry={entry}
                      currentUser={user}
                      settings={settings}
                      onEdit={openEditComposer}
                      onDelete={handleDeleteEntry}
                      onSelectTag={(t) => setSelectedTag(t)}
                      onOpenLightbox={(photos, idx) => setLightboxState({ photos, index: idx })}
                    />
                  ))}

                  {entries.length < totalEntries && (
                    <div className="text-center pt-2">
                      <button
                        onClick={() => fetchEntries(page + 1, true)}
                        disabled={loadingEntries}
                        className="px-6 py-2.5 rounded-full bg-white border border-borderWarm hover:border-accent text-sm text-ink transition"
                      >
                        {loadingEntries
                          ? '加载中...'
                          : `加载更早日记（还有 ${totalEntries - entries.length} 篇）`}
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Calendar View */}
          {activeTab === 'calendar' && (
            <CalendarView
              notebookId={selectedNotebook}
              currentUser={user}
              settings={settings}
              focusDate={calendarFocusDate}
              onCreateForDate={(ymd) => openNewComposer(ymd)}
              onEditEntry={openEditComposer}
              onDeleteEntry={handleDeleteEntry}
              onSelectTag={(t) => {
                setSelectedTag(t);
                setActiveTab('timeline');
              }}
              onOpenLightbox={(photos, idx) => setLightboxState({ photos, index: idx })}
              refreshKey={refreshKey}
            />
          )}

          {/* Photo Gallery View */}
          {activeTab === 'gallery' && (
            <GalleryView
              notebookId={selectedNotebook}
              onOpenLightbox={(photos, idx) => setLightboxState({ photos, index: idx })}
              refreshKey={refreshKey}
            />
          )}

          {/* Settings & Family Admin View */}
          {activeTab === 'settings' && (
            <SettingsView
              currentUser={user}
              settings={settings}
              notebooks={notebooks}
              onUserUpdated={(u) => setUser(u)}
              onSettingsUpdated={(s) => setSettings(s)}
              onNotebooksUpdated={(nbs) => setNotebooks(nbs)}
              onLogout={handleLogout}
              onToast={showToast}
            />
          )}
        </div>
      </main>

      {/* Mobile Bottom Tab Bar */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur-md border-t border-borderWarm px-2 pt-1.5 safe-bottom">
        <div className="max-w-md mx-auto grid grid-cols-5 items-center">
          <button
            onClick={() => setActiveTab('timeline')}
            className={`flex flex-col items-center py-1 text-[11px] gap-0.5 ${
              activeTab === 'timeline' ? 'text-accent font-medium' : 'text-muted'
            }`}
          >
            <BookOpen className="w-5 h-5" />
            <span>日记</span>
          </button>

          <button
            onClick={() => setActiveTab('calendar')}
            className={`flex flex-col items-center py-1 text-[11px] gap-0.5 ${
              activeTab === 'calendar' ? 'text-accent font-medium' : 'text-muted'
            }`}
          >
            <Calendar className="w-5 h-5" />
            <span>日历</span>
          </button>

          <div className="flex justify-center">
            {canWrite ? (
              <button
                onClick={() => openNewComposer()}
                className="-mt-6 w-14 h-14 rounded-full bg-gradient-to-br from-[#E67E53] to-[#C95933] text-white shadow-lg shadow-accent/35 flex items-center justify-center active:scale-95 transition"
                aria-label="记一笔"
              >
                <Plus className="w-7 h-7" />
              </button>
            ) : (
              <div className="w-10 h-10" />
            )}
          </div>

          <button
            onClick={() => setActiveTab('gallery')}
            className={`flex flex-col items-center py-1 text-[11px] gap-0.5 ${
              activeTab === 'gallery' ? 'text-accent font-medium' : 'text-muted'
            }`}
          >
            <ImageIcon className="w-5 h-5" />
            <span>照片墙</span>
          </button>

          <button
            onClick={() => setActiveTab('settings')}
            className={`flex flex-col items-center py-1 text-[11px] gap-0.5 ${
              activeTab === 'settings' ? 'text-accent font-medium' : 'text-muted'
            }`}
          >
            <Settings className="w-5 h-5" />
            <span>我的</span>
          </button>
        </div>
      </nav>

      {/* Composer Modal */}
      {composerOpen && (
        <EntryComposerModal
          notebooks={notebooks}
          defaultNotebookId={selectedNotebook}
          defaultDate={composerDate}
          editingEntry={editingEntry}
          existingTags={tags}
          settings={settings}
          onClose={() => {
            setComposerOpen(false);
            setEditingEntry(null);
          }}
          onSaved={handleEntrySaved}
        />
      )}

      {/* HD Lightbox */}
      {lightboxState && (
        <PhotoLightbox
          photos={lightboxState.photos}
          index={lightboxState.index}
          onClose={() => setLightboxState(null)}
          onChangeIndex={(nextIdx) =>
            setLightboxState((prev) => (prev ? { ...prev, index: nextIdx } : null))
          }
          onOpenEntry={
            activeTab === 'gallery'
              ? (entryId) => {
                  const target = lightboxState.photos.find((p) => p.entryId === entryId);
                  setLightboxState(null);
                  if (target?.entryDate) {
                    setCalendarFocusDate(target.entryDate);
                    setActiveTab('calendar');
                  } else {
                    setActiveTab('timeline');
                  }
                }
              : undefined
          }
        />
      )}

      {/* Toast Notification */}
      {toast && (
        <div className="fixed top-5 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-full shadow-lg text-xs sm:text-sm font-medium bg-ink text-white flex items-center gap-2 animate-fade-in">
          <span
            className={`w-2 h-2 rounded-full ${
              toast.type === 'error' ? 'bg-red-400' : 'bg-emerald-400'
            }`}
          />
          <span>{toast.message}</span>
        </div>
      )}
    </div>
  );
}
