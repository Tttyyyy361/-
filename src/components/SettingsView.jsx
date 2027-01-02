import React, { useEffect, useState } from 'react';
import {
  BookOpen,
  Download,
  HardDrive,
  Heart,
  KeyRound,
  LogOut,
  Plus,
  Shield,
  Sparkles,
  Trash2,
  UserPlus,
  Users,
  Zap,
} from 'lucide-react';
import { api } from '../utils/api';
import { computeBabyAge, formatBytes, getTodayStr, NOTEBOOK_ICONS } from '../utils/date';

const ROLE_LABELS = {
  admin: '管理员',
  member: '独立成员',
  viewer: '独立成员',
};

export default function SettingsView({
  currentUser,
  settings,
  notebooks,
  viewQuality = 'std',
  onChangeViewQuality,
  onUserUpdated,
  onSettingsUpdated,
  onNotebooksUpdated,
  onLogout,
  onToast,
}) {
  const isAdmin = currentUser?.role === 'admin';
  const canWrite = currentUser?.role !== 'viewer';

  const [storage, setStorage] = useState(null);
  const [users, setUsers] = useState([]);

  // Profile & password forms
  const [displayName, setDisplayName] = useState(currentUser?.displayName || '');
  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');

  // Family settings (admin)
  const [siteName, setSiteName] = useState(settings?.siteName || '小家时光');
  const [babyName, setBabyName] = useState(settings?.babyName || '小宝贝');
  const [babyBirthday, setBabyBirthday] = useState(settings?.babyBirthday || '');
  const [defaultKeepOriginal, setDefaultKeepOriginal] = useState(
    Boolean(settings?.defaultKeepOriginal)
  );
  const [maxImagePx, setMaxImagePx] = useState(settings?.maxImagePx || 2048);

  // New user form (admin)
  const [newUsername, setNewUsername] = useState('');
  const [newDisplayName, setNewDisplayName] = useState('');
  const [newUserPwd, setNewUserPwd] = useState('');
  const [newUserRole, setNewUserRole] = useState('member');

  // New notebook form
  const [nbName, setNbName] = useState('');
  const [nbIcon, setNbIcon] = useState('📖');
  const [nbBaby, setNbBaby] = useState(false);

  useEffect(() => {
    api.getStorage().then((r) => setStorage(r.storage)).catch(() => {});
    if (isAdmin) {
      api.getUsers().then((r) => setUsers(r.users || [])).catch(() => {});
    }
  }, [isAdmin]);

  async function saveProfile(e) {
    e.preventDefault();
    try {
      const res = await api.updateProfile({ displayName });
      onUserUpdated(res.user);
      onToast('个人昵称已更新');
    } catch (err) {
      onToast(err.message, 'error');
    }
  }

  async function savePassword(e) {
    e.preventDefault();
    try {
      await api.changePassword({ oldPassword, newPassword });
      setOldPassword('');
      setNewPassword('');
      onToast('密码已修改，下次登录请使用新密码');
    } catch (err) {
      onToast(err.message, 'error');
    }
  }

  async function saveFamilySettings(e) {
    e.preventDefault();
    try {
      const res = await api.updateSettings({
        siteName,
        babyName,
        babyBirthday,
        defaultKeepOriginal,
        maxImagePx: Number(maxImagePx),
      });
      onSettingsUpdated(res.settings);
      onToast('家庭设置已保存');
    } catch (err) {
      onToast(err.message, 'error');
    }
  }

  async function handleAddUser(e) {
    e.preventDefault();
    try {
      await api.createUser({
        username: newUsername,
        displayName: newDisplayName || newUsername,
        password: newUserPwd,
        role: newUserRole,
      });
      setNewUsername('');
      setNewDisplayName('');
      setNewUserPwd('');
      const r = await api.getUsers();
      setUsers(r.users || []);
      onToast('家人账号创建成功！把账号密码发给 TA 即可登录');
    } catch (err) {
      onToast(err.message, 'error');
    }
  }

  async function handleResetUserPwd(user) {
    const pwd = window.prompt(`为「${user.displayName}」设置新密码（至少 6 位）：`);
    if (!pwd) return;
    if (pwd.length < 6) {
      onToast('密码至少 6 位', 'error');
      return;
    }
    try {
      await api.updateUser(user.id, { newPassword: pwd });
      onToast(`已重置「${user.displayName}」的密码`);
    } catch (err) {
      onToast(err.message, 'error');
    }
  }

  async function handleToggleUserActive(user) {
    try {
      await api.updateUser(user.id, { isActive: !user.isActive });
      const r = await api.getUsers();
      setUsers(r.users || []);
      onToast(user.isActive ? '已停用该账号' : '已重新启用该账号');
    } catch (err) {
      onToast(err.message, 'error');
    }
  }

  async function handleDeleteUser(user) {
    if (
      !window.confirm(
        `确定删除成员「${user.displayName}」？该操作会同时清除其个人私密日记与上传的专属照片，不可撤销。`
      )
    ) {
      return;
    }
    try {
      await api.deleteUser(user.id);
      const r = await api.getUsers();
      setUsers(r.users || []);
      onToast('成员已移除');
    } catch (err) {
      onToast(err.message, 'error');
    }
  }

  async function handleCreateNotebook(e) {
    e.preventDefault();
    if (!nbName.trim()) return;
    try {
      const res = await api.createNotebook({
        name: nbName.trim(),
        icon: nbIcon,
        isBabyBook: nbBaby,
      });
      setNbName('');
      setNbBaby(false);
      onNotebooksUpdated(res.notebooks);
      onToast('新分类本创建成功');
    } catch (err) {
      onToast(err.message, 'error');
    }
  }

  async function handleDeleteNotebook(nb) {
    if (!window.confirm(`确定删除笔记本「${nb.name}」及里面的全部 ${nb.entryCount} 篇日记？不可恢复！`)) {
      return;
    }
    try {
      const res = await api.deleteNotebook(nb.id);
      onNotebooksUpdated(res.notebooks);
      onToast('笔记本已删除');
    } catch (err) {
      onToast(err.message, 'error');
    }
  }

  const usedPct =
    storage && storage.diskTotalBytes > 0
      ? Math.min(100, Math.round(((storage.diskTotalBytes - storage.diskFreeBytes) / storage.diskTotalBytes) * 100))
      : 0;

  return (
    <div className="space-y-6 pb-8">
      {/* Per-Device Viewing Quality Preference (Fast SD vs Full HD) */}
      <section className="bg-white rounded-3xl border border-borderWarm p-5 sm:p-6 space-y-4">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-2xl bg-accent-soft text-accent flex items-center justify-center">
            <Zap className="w-5 h-5" />
          </div>
          <div>
            <h2 className="font-serif text-base font-bold text-ink">看图画质偏好（本机生效）</h2>
            <p className="text-xs text-muted">
              标清模式打开速度快 5 倍，合集页右上角也能随时一键切换
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => {
              onChangeViewQuality && onChangeViewQuality('std');
              onToast('已切换为「极速标清」模式 ⚡ 翻看合集秒开');
            }}
            className={`text-left p-4 rounded-2xl border transition ${
              viewQuality !== 'hd'
                ? 'border-sage bg-sage-soft/70 ring-2 ring-sage/20'
                : 'border-borderWarm bg-paper/40 hover:border-sage/50'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="font-semibold text-sm text-ink inline-flex items-center gap-1.5">
                <Zap className="w-4 h-4 text-sage" />
                极速标清（推荐）
              </span>
              {viewQuality !== 'hd' && (
                <span className="px-2 py-0.5 rounded-full bg-sage text-white text-[10px] font-medium">
                  当前使用
                </span>
              )}
            </div>
            <p className="text-xs text-muted mt-1.5 leading-relaxed">
              约 70KB/张（960px 清晰版），手机竖屏清晰锐利且秒开省流量；点开大图仍可一键看原版高清。
            </p>
          </button>

          <button
            type="button"
            onClick={() => {
              onChangeViewQuality && onChangeViewQuality('hd');
              onToast('已切换为「高清原画」模式 ✨');
            }}
            className={`text-left p-4 rounded-2xl border transition ${
              viewQuality === 'hd'
                ? 'border-accent bg-accent-soft/70 ring-2 ring-accent/20'
                : 'border-borderWarm bg-paper/40 hover:border-accent/50'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="font-semibold text-sm text-ink inline-flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-accent" />
                高清原画
              </span>
              {viewQuality === 'hd' && (
                <span className="px-2 py-0.5 rounded-full bg-accent text-white text-[10px] font-medium">
                  当前使用
                </span>
              )}
            </div>
            <p className="text-xs text-muted mt-1.5 leading-relaxed">
              约 250~350KB/张（2048px 高清版），直接呈现全部细节，多图合集加载时间会稍长几秒。
            </p>
          </button>
        </div>
      </section>

      {/* Storage & Backup Card */}
      <section className="bg-white rounded-3xl border border-borderWarm p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-2xl bg-sage-soft text-sage flex items-center justify-center">
              <HardDrive className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-serif text-base font-bold text-ink">服务器存储与数据备份</h2>
              <p className="text-xs text-muted">实时监控硬盘容量，珍贵回忆随时打包带走</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <a
              href="/api/backup/mine"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-accent hover:bg-accent-hover text-white text-xs font-medium shadow-sm transition"
            >
              <Download className="w-3.5 h-3.5" />
              <span>导出我的合集 (.zip)</span>
            </a>
            {isAdmin && (
              <a
                href="/api/admin/backup"
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-full bg-paper border border-borderWarm hover:border-accent text-ink text-xs font-medium transition"
              >
                <Download className="w-3.5 h-3.5" />
                <span>整机备份</span>
              </a>
            )}
          </div>
        </div>

        {storage && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div className="bg-paper rounded-2xl p-3">
                <div className="text-[11px] text-muted">总日记数</div>
                <div className="text-lg font-bold text-ink mt-0.5">{storage.entryCount} 篇</div>
              </div>
              <div className="bg-paper rounded-2xl p-3">
                <div className="text-[11px] text-muted">总照片数</div>
                <div className="text-lg font-bold text-ink mt-0.5">
                  {storage.photoCount} 张
                  {storage.originalCount > 0 && (
                    <span className="text-[11px] font-normal text-accent ml-1">
                      ({storage.originalCount} 原图)
                    </span>
                  )}
                </div>
              </div>
              <div className="bg-paper rounded-2xl p-3">
                <div className="text-[11px] text-muted">日记本占用</div>
                <div className="text-lg font-bold text-ink mt-0.5">
                  {formatBytes(storage.usedByAppBytes)}
                </div>
              </div>
              <div className="bg-sage-soft/70 rounded-2xl p-3">
                <div className="text-[11px] text-sage">预计还能存高清图</div>
                <div className="text-lg font-bold text-sage mt-0.5">
                  约 {Math.max(0, storage.estimatedRemainingPhotos).toLocaleString()} 张
                </div>
              </div>
            </div>

            {storage.diskTotalBytes > 0 && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs text-muted">
                  <span>
                    服务器磁盘剩余 <strong>{formatBytes(storage.diskFreeBytes)}</strong> / 总计{' '}
                    {formatBytes(storage.diskTotalBytes)}
                  </span>
                  <span>已用 {usedPct}%</span>
                </div>
                <div className="h-2 rounded-full bg-paper overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all ${
                      usedPct > 85 ? 'bg-red-500' : 'bg-sage'
                    }`}
                    style={{ width: `${usedPct}%` }}
                  />
                </div>
                <p className="text-[11px] text-muted">
                  明细：高清图 {formatBytes(storage.hdBytes)} · 标清/缩略图{' '}
                  {formatBytes((storage.stdBytes || 0) + (storage.thumbBytes || 0))} · 视频{' '}
                  {formatBytes(storage.videoBytes || 0)}
                  {storage.videoCount > 0 ? ` (${storage.videoCount}个)` : ''} · 保留原件{' '}
                  {formatBytes(storage.originalBytes)} · 数据库 {formatBytes(storage.dbBytes)}
                </p>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Admin: Family & Baby Settings */}
      {isAdmin && (
        <section className="bg-white rounded-3xl border border-borderWarm p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-2xl bg-accent-soft text-accent flex items-center justify-center">
              <Heart className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-serif text-base font-bold text-ink">家庭信息与画质设置</h2>
              <p className="text-xs text-muted">设置宝宝生日后，「宝宝成长本」每篇日记自动显示月龄</p>
            </div>
          </div>

          <form onSubmit={saveFamilySettings} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs text-muted mb-1">空间名称</label>
                <input
                  type="text"
                  value={siteName}
                  onChange={(e) => setSiteName(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl border border-borderWarm bg-paper/50 text-sm focus:outline-none focus:border-accent"
                />
              </div>
              <div>
                <label className="block text-xs text-muted mb-1">宝宝昵称</label>
                <input
                  type="text"
                  value={babyName}
                  onChange={(e) => setBabyName(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl border border-borderWarm bg-paper/50 text-sm focus:outline-none focus:border-accent"
                />
              </div>
              <div>
                <label className="block text-xs text-muted mb-1">宝宝生日</label>
                <input
                  type="date"
                  value={babyBirthday}
                  onChange={(e) => setBabyBirthday(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl border border-borderWarm bg-paper/50 text-sm focus:outline-none focus:border-accent"
                />
              </div>
            </div>

            {babyBirthday && (
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-sage-soft text-sage text-xs font-medium">
                🍼 今天显示：{computeBabyAge(babyBirthday, getTodayStr(), babyName || '宝宝')}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div>
                <label className="block text-xs text-muted mb-1">高清展示图长边分辨率</label>
                <select
                  value={maxImagePx}
                  onChange={(e) => setMaxImagePx(Number(e.target.value))}
                  className="w-full px-3.5 py-2 rounded-xl border border-borderWarm bg-paper/50 text-sm focus:outline-none focus:border-accent"
                >
                  <option value={1600}>1600px（超省空间 · 约 160KB/张）</option>
                  <option value={2048}>2048px（推荐高清 · 约 250KB/张）</option>
                  <option value={2560}>2560px（超清大图 · 约 400KB/张）</option>
                </select>
              </div>
              <label className="flex items-center justify-between gap-2 px-3.5 py-2 rounded-xl border border-borderWarm bg-paper/40 text-xs text-ink cursor-pointer">
                <span>发日记默认勾选「保留 100% 原图」</span>
                <input
                  type="checkbox"
                  checked={defaultKeepOriginal}
                  onChange={(e) => setDefaultKeepOriginal(e.target.checked)}
                  className="w-4 h-4 accent-accent"
                />
              </label>
            </div>

            <button
              type="submit"
              className="px-5 py-2 rounded-xl bg-accent hover:bg-accent-hover text-white text-sm font-medium transition"
            >
              保存家庭设置
            </button>
          </form>
        </section>
      )}

      {/* Admin: Multi-account Family Member Management */}
      {isAdmin && (
        <section className="bg-white rounded-3xl border border-borderWarm p-5 sm:p-6 space-y-5">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-2xl bg-accent-soft text-accent flex items-center justify-center">
              <Users className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-serif text-base font-bold text-ink">家庭多账户管理</h2>
              <p className="text-xs text-muted">
                各管各的、默认完全私密；只有合集主人点「一键共享」大按钮后，对方才能在「家人共享」里看到
              </p>
            </div>
          </div>

          {/* Member List */}
          <div className="divide-y divide-borderWarm/70 border border-borderWarm rounded-2xl overflow-hidden">
            {users.map((u) => (
              <div
                key={u.id}
                className="flex flex-wrap items-center justify-between gap-3 p-3.5 bg-white"
              >
                <div className="flex items-center gap-3">
                  <div
                    className="w-9 h-9 rounded-full text-white font-semibold text-sm flex items-center justify-center shrink-0"
                    style={{ backgroundColor: u.avatarColor || '#D96B43' }}
                  >
                    {u.displayName.slice(0, 1)}
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-medium text-sm text-ink">{u.displayName}</span>
                      <span className="text-xs text-muted">@{u.username}</span>
                      <span className="text-[11px] px-2 py-0.5 rounded-full bg-paper border border-borderWarm text-muted">
                        {ROLE_LABELS[u.role] || u.role}
                      </span>
                      {!u.isActive && (
                        <span className="text-[11px] px-2 py-0.5 rounded-full bg-red-50 text-red-600">
                          已停用
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-muted mt-0.5">
                      已发布 {u.entryCount} 篇日记 · {u.photoCount} 张照片
                    </p>
                  </div>
                </div>

                {u.id !== currentUser.id && (
                  <div className="flex items-center gap-1.5 text-xs">
                    <button
                      onClick={() => handleResetUserPwd(u)}
                      className="px-2.5 py-1.5 rounded-lg bg-paper hover:bg-borderWarm/60 text-ink transition"
                    >
                      改密码
                    </button>
                    <button
                      onClick={() => handleToggleUserActive(u)}
                      className="px-2.5 py-1.5 rounded-lg bg-paper hover:bg-borderWarm/60 text-muted transition"
                    >
                      {u.isActive ? '停用' : '启用'}
                    </button>
                    <button
                      onClick={() => handleDeleteUser(u)}
                      className="p-1.5 rounded-lg text-muted hover:text-red-600 hover:bg-red-50 transition"
                      title="删除成员"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>

          {/* Add New Family Account */}
          <form
            onSubmit={handleAddUser}
            className="bg-paper/70 rounded-2xl border border-borderWarm p-4 space-y-3"
          >
            <div className="flex items-center gap-1.5 text-xs font-semibold text-ink">
              <UserPlus className="w-4 h-4 text-accent" />
              <span>新增家庭成员账号</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
              <input
                type="text"
                value={newUsername}
                onChange={(e) => setNewUsername(e.target.value)}
                placeholder="登录账号（如 mama）"
                className="px-3 py-2 rounded-xl border border-borderWarm bg-white text-sm focus:outline-none focus:border-accent"
                required
              />
              <input
                type="text"
                value={newDisplayName}
                onChange={(e) => setNewDisplayName(e.target.value)}
                placeholder="昵称（如 妈妈）"
                className="px-3 py-2 rounded-xl border border-borderWarm bg-white text-sm focus:outline-none focus:border-accent"
                required
              />
              <input
                type="password"
                value={newUserPwd}
                onChange={(e) => setNewUserPwd(e.target.value)}
                placeholder="初始密码（≥6位）"
                className="px-3 py-2 rounded-xl border border-borderWarm bg-white text-sm focus:outline-none focus:border-accent"
                minLength={6}
                required
              />
              <select
                value={newUserRole}
                onChange={(e) => setNewUserRole(e.target.value)}
                className="px-3 py-2 rounded-xl border border-borderWarm bg-white text-sm focus:outline-none focus:border-accent"
              >
                <option value="member">独立账号（各管各的）</option>
                <option value="admin">管理员账号</option>
              </select>
            </div>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-ink hover:bg-ink/90 text-white text-xs font-medium transition"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>创建账号</span>
            </button>
          </form>
        </section>
      )}

      {/* Notebook Management */}
      {canWrite && (
        <section className="bg-white rounded-3xl border border-borderWarm p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-2xl bg-paper text-ink flex items-center justify-center border border-borderWarm">
              <BookOpen className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-serif text-base font-bold text-ink">我的分类本</h2>
              <p className="text-xs text-muted">仅自己可见，可按主题建多个分类（如娃的成长、旅行、日常）</p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {notebooks.map((nb) => {
              const canDelete = notebooks.length > 1;
              return (
                <div
                  key={nb.id}
                  className="flex items-center justify-between gap-2 p-3 rounded-2xl border border-borderWarm bg-paper/40"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 font-medium text-sm text-ink">
                      <span>{nb.icon}</span>
                      <span className="truncate">{nb.name}</span>
                    </div>
                    <p className="text-xs text-muted mt-0.5">
                      {nb.entryCount} 个合集 · {nb.photoCount} 张照片
                    </p>
                  </div>
                  {canDelete && (
                    <button
                      onClick={() => handleDeleteNotebook(nb)}
                      className="p-1.5 rounded-lg text-muted hover:text-red-600 hover:bg-red-50 transition"
                      title="删除分类本"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          <form
            onSubmit={handleCreateNotebook}
            className="bg-paper/70 rounded-2xl border border-borderWarm p-4 space-y-3"
          >
            <div className="flex flex-wrap gap-1.5">
              {NOTEBOOK_ICONS.map((ic) => (
                <button
                  key={ic}
                  type="button"
                  onClick={() => setNbIcon(ic)}
                  className={`w-8 h-8 rounded-xl border text-base flex items-center justify-center transition ${
                    nbIcon === ic
                      ? 'border-accent bg-accent-soft'
                      : 'border-borderWarm bg-white hover:bg-paper'
                  }`}
                >
                  {ic}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap gap-2.5">
              <input
                type="text"
                value={nbName}
                onChange={(e) => setNbName(e.target.value)}
                placeholder="新分类本名称（如：亲子旅行 / 娃的日常）"
                className="flex-1 min-w-[160px] px-3 py-2 rounded-xl border border-borderWarm bg-white text-sm focus:outline-none focus:border-accent"
                required
              />
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-accent hover:bg-accent-hover text-white text-xs font-medium transition"
              >
                新建分类本
              </button>
            </div>
            <label className="inline-flex items-center gap-2 text-xs text-muted cursor-pointer">
              <input
                type="checkbox"
                checked={nbBaby}
                onChange={(e) => setNbBaby(e.target.checked)}
                className="w-4 h-4 accent-sage"
              />
              <span>开启宝宝月龄徽章（自动标出宝宝几岁几个月）</span>
            </label>
          </form>
        </section>
      )}

      {/* Personal Account & Password */}
      <section className="bg-white rounded-3xl border border-borderWarm p-5 sm:p-6 space-y-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-2xl bg-paper text-ink flex items-center justify-center border border-borderWarm">
              <Shield className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-serif text-base font-bold text-ink">我的账号安全</h2>
              <p className="text-xs text-muted">
                当前登录：@{currentUser?.username}（{ROLE_LABELS[currentUser?.role]}）
              </p>
            </div>
          </div>
          <button
            onClick={onLogout}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-red-200 text-red-600 hover:bg-red-50 text-xs font-medium transition"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>退出登录</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <form onSubmit={saveProfile} className="space-y-2.5 bg-paper/50 rounded-2xl p-4 border border-borderWarm">
            <div className="text-xs font-medium text-ink">修改显示昵称</div>
            <input
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-borderWarm bg-white text-sm focus:outline-none focus:border-accent"
              required
            />
            <button
              type="submit"
              className="px-4 py-1.5 rounded-lg bg-ink text-white text-xs font-medium"
            >
              更新昵称
            </button>
          </form>

          <form onSubmit={savePassword} className="space-y-2.5 bg-paper/50 rounded-2xl p-4 border border-borderWarm">
            <div className="flex items-center gap-1.5 text-xs font-medium text-ink">
              <KeyRound className="w-3.5 h-3.5 text-accent" />
              <span>修改登录密码</span>
            </div>
            <input
              type="password"
              value={oldPassword}
              onChange={(e) => setOldPassword(e.target.value)}
              placeholder="当前密码"
              className="w-full px-3 py-2 rounded-xl border border-borderWarm bg-white text-sm focus:outline-none focus:border-accent"
              required
            />
            <input
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="新密码（至少 6 位）"
              className="w-full px-3 py-2 rounded-xl border border-borderWarm bg-white text-sm focus:outline-none focus:border-accent"
              minLength={6}
              required
            />
            <button
              type="submit"
              className="px-4 py-1.5 rounded-lg bg-ink text-white text-xs font-medium"
            >
              确认修改密码
            </button>
          </form>
        </div>
      </section>
    </div>
  );
}
