async function request(url, options = {}) {
  const isFormData = options.body instanceof FormData;
  const headers = isFormData
    ? { ...(options.headers || {}) }
    : { 'Content-Type': 'application/json', ...(options.headers || {}) };

  const res = await fetch(url, {
    credentials: 'include',
    ...options,
    headers,
    body: isFormData || options.body === undefined ? options.body : JSON.stringify(options.body),
  });

  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await res.json() : await res.text();

  if (!res.ok) {
    const msg = (data && data.error) || `请求失败 (${res.status})`;
    const err = new Error(msg);
    err.status = res.status;
    throw err;
  }
  return data;
}

export const api = {
  getStatus: () => request('/api/status'),
  setup: (payload) => request('/api/setup', { method: 'POST', body: payload }),

  login: (payload) => request('/api/auth/login', { method: 'POST', body: payload }),
  logout: () => request('/api/auth/logout', { method: 'POST' }),
  me: () => request('/api/auth/me'),
  changePassword: (payload) => request('/api/auth/password', { method: 'PUT', body: payload }),
  updateProfile: (payload) => request('/api/auth/profile', { method: 'PUT', body: payload }),

  getNotebooks: () => request('/api/notebooks'),
  createNotebook: (payload) => request('/api/notebooks', { method: 'POST', body: payload }),
  updateNotebook: (id, payload) => request(`/api/notebooks/${id}`, { method: 'PUT', body: payload }),
  deleteNotebook: (id) => request(`/api/notebooks/${id}`, { method: 'DELETE' }),

  getEntries: (params = {}) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') qs.set(k, String(v));
    });
    return request(`/api/entries?${qs.toString()}`);
  },
  getCalendar: (params = {}) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') qs.set(k, String(v));
    });
    return request(`/api/entries/calendar?${qs.toString()}`);
  },
  getTags: () => request('/api/entries/tags'),
  getEntry: (id) => request(`/api/entries/${id}`),
  createEntry: (payload) => request('/api/entries', { method: 'POST', body: payload }),
  updateEntry: (id, payload) => request(`/api/entries/${id}`, { method: 'PUT', body: payload }),
  deleteEntry: (id) => request(`/api/entries/${id}`, { method: 'DELETE' }),
  appendEntryPhotos: (id, photoIds) =>
    request(`/api/entries/${id}/photos`, { method: 'POST', body: { photoIds } }),
  setEntryCover: (id, photoId) =>
    request(`/api/entries/${id}/cover`, { method: 'PATCH', body: { photoId } }),
  setEntryShare: (id, isShared) =>
    request(`/api/entries/${id}/share`, { method: 'PATCH', body: { isShared } }),
  updatePhotoCaption: (photoId, caption) =>
    request(`/api/photos/${photoId}/caption`, { method: 'PATCH', body: { caption } }),

  uploadPhotos: (files, keepOriginal = false, onProgress) => {
    return new Promise((resolve, reject) => {
      const formData = new FormData();
      formData.append('keepOriginal', keepOriginal ? 'true' : 'false');
      for (const file of files) {
        formData.append('photos', file);
      }
      const xhr = new XMLHttpRequest();
      xhr.open('POST', '/api/photos/upload');
      xhr.withCredentials = true;
      xhr.upload.onprogress = (e) => {
        if (e.lengthComputable && typeof onProgress === 'function') {
          onProgress(Math.round((e.loaded / e.total) * 100));
        }
      };
      xhr.onload = () => {
        try {
          const data = JSON.parse(xhr.responseText || '{}');
          if (xhr.status >= 200 && xhr.status < 300) {
            resolve(data);
          } else {
            reject(new Error(data.error || `上传失败 (${xhr.status})`));
          }
        } catch (_err) {
          reject(new Error('服务器响应格式异常'));
        }
      };
      xhr.onerror = () => reject(new Error('网络异常，图片上传失败'));
      xhr.send(formData);
    });
  },
  getPhotos: (params = {}) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') qs.set(k, String(v));
    });
    return request(`/api/photos?${qs.toString()}`);
  },
  deletePhoto: (id) => request(`/api/photos/${id}`, { method: 'DELETE' }),

  getUsers: () => request('/api/admin/users'),
  createUser: (payload) => request('/api/admin/users', { method: 'POST', body: payload }),
  updateUser: (id, payload) => request(`/api/admin/users/${id}`, { method: 'PUT', body: payload }),
  deleteUser: (id) => request(`/api/admin/users/${id}`, { method: 'DELETE' }),
  getSettings: () => request('/api/admin/settings'),
  updateSettings: (payload) => request('/api/admin/settings', { method: 'PUT', body: payload }),
  getStorage: () => request('/api/admin/storage'),
};
