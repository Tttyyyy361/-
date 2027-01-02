const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

export function getTodayStr() {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export function getCurrentMonthStr() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

export function parseYmd(ymd) {
  if (!ymd || !/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return null;
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function formatChineseDate(ymd) {
  const d = parseYmd(ymd);
  if (!d) return ymd || '';
  const todayStr = getTodayStr();
  const weekday = WEEKDAYS[d.getDay()];
  const base = `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`;
  if (ymd === todayStr) return `${base} · 今天 (${weekday})`;
  return `${base} · ${weekday}`;
}

export function formatDateRange(startYmd, endYmd) {
  const s = parseYmd(startYmd);
  if (!s) return startYmd || '';
  const e = parseYmd(endYmd);
  if (!e || endYmd <= startYmd) {
    return `${s.getFullYear()}年${s.getMonth() + 1}月${s.getDate()}日`;
  }
  if (s.getFullYear() === e.getFullYear()) {
    return `${s.getFullYear()}年${s.getMonth() + 1}月${s.getDate()}日 - ${e.getMonth() + 1}月${e.getDate()}日`;
  }
  return `${s.getFullYear()}.${s.getMonth() + 1}.${s.getDate()} - ${e.getFullYear()}.${e.getMonth() + 1}.${e.getDate()}`;
}

/**
 * Computes human-friendly baby age string at targetDate relative to babyBirthday.
 * Examples: "出生第 12 天", "8个月15天", "2岁3个月12天", "预产期倒计时 18 天"
 */
export function computeBabyAge(babyBirthday, targetDateStr, babyName = '宝宝') {
  const birth = parseYmd(babyBirthday);
  const target = parseYmd(targetDateStr || getTodayStr());
  if (!birth || !target) return '';

  const diffDays = Math.round((target - birth) / (24 * 60 * 60 * 1000));
  const label = babyName || '宝宝';

  if (diffDays < 0) {
    return `距离${label}出生还有 ${Math.abs(diffDays)} 天`;
  }
  if (diffDays === 0) {
    return `${label}出生啦 🎉`;
  }
  if (diffDays < 30) {
    return `${label}出生第 ${diffDays} 天`;
  }

  let years = target.getFullYear() - birth.getFullYear();
  let months = target.getMonth() - birth.getMonth();
  let days = target.getDate() - birth.getDate();

  if (days < 0) {
    months -= 1;
    const prevMonthLastDay = new Date(target.getFullYear(), target.getMonth(), 0).getDate();
    days += prevMonthLastDay;
  }
  if (months < 0) {
    years -= 1;
    months += 12;
  }

  const parts = [];
  if (years > 0) parts.push(`${years}岁`);
  if (months > 0) parts.push(`${months}个月`);
  if (days > 0 || parts.length === 0) parts.push(`${days}天`);
  return `${label} ${parts.join('')}`;
}

export function formatBytes(bytes) {
  if (!bytes || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let val = bytes;
  let i = 0;
  while (val >= 1024 && i < units.length - 1) {
    val /= 1024;
    i += 1;
  }
  return `${val >= 100 || i === 0 ? Math.round(val) : val.toFixed(1)} ${units[i]}`;
}

export function formatDuration(seconds) {
  const s = Math.max(0, Math.round(Number(seconds) || 0));
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${mins}:${String(rem).padStart(2, '0')}`;
}

export const MOOD_OPTIONS = [
  { value: '开心', emoji: '😊' },
  { value: '温馨', emoji: '🥰' },
  { value: '成长', emoji: '🌱' },
  { value: '好玩', emoji: '😆' },
  { value: '美食', emoji: '🍜' },
  { value: '旅行', emoji: '✈️' },
  { value: '感动', emoji: '🥹' },
  { value: '疲惫', emoji: '😮‍💨' },
];

export const WEATHER_OPTIONS = ['☀️ 晴', '⛅ 多云', '🌧️ 小雨', '❄️ 下雪', '🌬️ 微风'];

export const NOTEBOOK_ICONS = ['🍼', '🔒', '📖', '👨‍👩‍👧', '✈️', '📷', '🎂', '🌿', '🏡', '⭐'];
