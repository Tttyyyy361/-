import React, { useState } from 'react';
import { Camera, Heart, Lock, Sparkles, UserCheck } from 'lucide-react';
import { api } from '../utils/api';
import { computeBabyAge, getTodayStr } from '../utils/date';

export default function AuthScreen({ initialized, siteName, onSuccess }) {
  const [mode] = useState(initialized ? 'login' : 'setup');
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('爸爸');
  const [password, setPassword] = useState('');
  const [confirmPwd, setConfirmPwd] = useState('');
  const [familyName, setFamilyName] = useState(siteName || '小家时光');
  const [babyName, setBabyName] = useState('小宝贝');
  const [babyBirthday, setBabyBirthday] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const babyPreview = babyBirthday
    ? computeBabyAge(babyBirthday, getTodayStr(), babyName || '宝宝')
    : '';

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');

    if (mode === 'setup') {
      if (password !== confirmPwd) {
        setError('两次输入的密码不一致');
        return;
      }
      setLoading(true);
      try {
        const res = await api.setup({
          username,
          displayName,
          password,
          siteName: familyName,
          babyName,
          babyBirthday,
        });
        onSuccess(res);
      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    } else {
      setLoading(true);
      try {
        const res = await api.login({ username, password });
        onSuccess(res);
      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    }
  }

  return (
    <div className="min-h-screen bg-paper flex flex-col items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-md">
        {/* Brand Header */}
        <div className="text-center mb-7">
          <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-gradient-to-br from-[#E67E53] to-[#C95933] text-white shadow-lg shadow-accent/20 mb-4">
            <Camera className="w-8 h-8" />
          </div>
          <h1 className="font-serif text-2xl sm:text-3xl font-bold text-ink tracking-tight">
            {mode === 'setup' ? '创建你们的小家时光' : siteName || '小家时光'}
          </h1>
          <p className="text-sm text-muted mt-1.5">
            {mode === 'setup'
              ? '私人专属 · 零年费 · 高清照片与家庭成长日记'
              : '随时随地记录生活与宝宝的每一刻'}
          </p>
        </div>

        {/* Form Card */}
        <form
          onSubmit={handleSubmit}
          className="bg-white rounded-3xl border border-borderWarm shadow-sm p-6 sm:p-7 space-y-4"
        >
          {mode === 'setup' && (
            <div className="bg-accent-soft/70 border border-accent/20 rounded-2xl p-3.5 text-xs text-ink/80 flex items-start gap-2.5">
              <Sparkles className="w-4 h-4 text-accent shrink-0 mt-0.5" />
              <span>
                首次使用只需 10 秒：先创建家庭管理员账号（创建后可随时在设置里给另一半和长辈开独立账号）。
              </span>
            </div>
          )}

          {error && (
            <div className="bg-red-50 border border-red-200 text-red-700 text-sm px-4 py-2.5 rounded-xl">
              {error}
            </div>
          )}

          {mode === 'setup' && (
            <div>
              <label className="block text-xs font-medium text-muted mb-1.5">家庭空间名称</label>
              <input
                type="text"
                value={familyName}
                onChange={(e) => setFamilyName(e.target.value)}
                placeholder="例如：小家时光 / 陈家日记"
                className="w-full px-3.5 py-2.5 rounded-xl border border-borderWarm bg-paper/50 focus:bg-white focus:outline-none focus:border-accent text-sm"
                required
              />
            </div>
          )}

          <div className={mode === 'setup' ? 'grid grid-cols-2 gap-3' : ''}>
            <div>
              <label className="block text-xs font-medium text-muted mb-1.5">
                {mode === 'setup' ? '管理员登录账号' : '账号'}
              </label>
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder={mode === 'setup' ? '如 baba 或 admin' : '请输入登录账号'}
                autoComplete="username"
                className="w-full px-3.5 py-2.5 rounded-xl border border-borderWarm bg-paper/50 focus:bg-white focus:outline-none focus:border-accent text-sm"
                required
              />
            </div>
            {mode === 'setup' && (
              <div>
                <label className="block text-xs font-medium text-muted mb-1.5">显示昵称</label>
                <input
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="如：爸爸"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-borderWarm bg-paper/50 focus:bg-white focus:outline-none focus:border-accent text-sm"
                  required
                />
              </div>
            )}
          </div>

          <div className={mode === 'setup' ? 'grid grid-cols-2 gap-3' : ''}>
            <div>
              <label className="block text-xs font-medium text-muted mb-1.5">密码</label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={mode === 'setup' ? '至少 6 位' : '请输入密码'}
                autoComplete={mode === 'setup' ? 'new-password' : 'current-password'}
                className="w-full px-3.5 py-2.5 rounded-xl border border-borderWarm bg-paper/50 focus:bg-white focus:outline-none focus:border-accent text-sm"
                required
                minLength={6}
              />
            </div>
            {mode === 'setup' && (
              <div>
                <label className="block text-xs font-medium text-muted mb-1.5">确认密码</label>
                <input
                  type="password"
                  value={confirmPwd}
                  onChange={(e) => setConfirmPwd(e.target.value)}
                  placeholder="再输一次"
                  autoComplete="new-password"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-borderWarm bg-paper/50 focus:bg-white focus:outline-none focus:border-accent text-sm"
                  required
                  minLength={6}
                />
              </div>
            )}
          </div>

          {mode === 'setup' && (
            <div className="pt-2 border-t border-borderWarm/70">
              <div className="flex items-center gap-1.5 text-xs font-medium text-sage mb-2.5">
                <Heart className="w-3.5 h-3.5" />
                <span>宝宝信息（可选，填了日记会自动显示宝宝月龄）</span>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-muted mb-1">宝宝昵称</label>
                  <input
                    type="text"
                    value={babyName}
                    onChange={(e) => setBabyName(e.target.value)}
                    placeholder="如：团子"
                    className="w-full px-3.5 py-2 rounded-xl border border-borderWarm bg-paper/50 focus:bg-white focus:outline-none focus:border-sage text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs text-muted mb-1">宝宝生日</label>
                  <input
                    type="date"
                    value={babyBirthday}
                    onChange={(e) => setBabyBirthday(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-borderWarm bg-paper/50 focus:bg-white focus:outline-none focus:border-sage text-sm"
                  />
                </div>
              </div>
              {babyPreview && (
                <div className="mt-2 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-sage-soft text-sage text-xs font-medium">
                  🍼 预览徽章：{babyPreview}
                </div>
              )}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3 rounded-xl bg-accent hover:bg-accent-hover disabled:opacity-60 text-white font-medium text-sm transition shadow-sm shadow-accent/20 flex items-center justify-center gap-2"
          >
            {mode === 'setup' ? (
              <>
                <UserCheck className="w-4 h-4" />
                <span>{loading ? '正在初始化...' : '完成初始化并进入日记本'}</span>
              </>
            ) : (
              <>
                <Lock className="w-4 h-4" />
                <span>{loading ? '正在登录...' : '登录进入'}</span>
              </>
            )}
          </button>

          {mode === 'login' && (
            <p className="text-center text-xs text-muted pt-1">
              本空间仅限家庭成员使用 · 账号由管理员统一发放
            </p>
          )}
        </form>
      </div>
    </div>
  );
}
