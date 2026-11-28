const API_BASE = import.meta.env.VITE_API_URL || '';

const TOKEN_KEY = 'documind_token';

export function getToken() {
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token) {
  if (token) {
    localStorage.setItem(TOKEN_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_KEY);
  }
}

async function parseError(res) {
  try {
    const data = await res.json();
    return data.detail || data.message || `Request failed (${res.status})`;
  } catch {
    return `Request failed (${res.status})`;
  }
}

export async function apiRequest(path, options = {}) {
  const token = getToken();
  const headers = new Headers(options.headers || {});
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  if (!(options.body instanceof FormData) && !headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  if (res.status === 401) {
    setToken(null);
    window.dispatchEvent(new Event('documind:unauthorized'));
  }

  if (!res.ok) {
    throw new Error(await parseError(res));
  }

  if (res.status === 204) return null;
  return res.json();
}

export function uploadDocumentsWithProgress(files, onProgress) {
  return new Promise((resolve, reject) => {
    const formData = new FormData();
    for (const f of files) {
      formData.append('files', f);
    }

    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${API_BASE}/api/documents/upload`);
    const token = getToken();
    if (token) {
      xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    }

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && onProgress) {
        onProgress(Math.round((event.loaded / event.total) * 100));
      }
    };

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          resolve(JSON.parse(xhr.responseText));
        } catch {
          reject(new Error('Invalid JSON response from upload endpoint.'));
        }
      } else {
        try {
          const err = JSON.parse(xhr.responseText);
          reject(new Error(err.detail || `Upload failed (${xhr.status})`));
        } catch {
          reject(new Error(`Upload failed (${xhr.status})`));
        }
      }
    };

    xhr.onerror = () => reject(new Error('Network error while uploading files.'));
    xhr.send(formData);
  });
}

export async function streamChatAnswer({ documentId, question, sessionId, onToken, onDone, onError }) {
  const token = getToken();
  const res = await fetch(`${API_BASE}/api/chat/stream`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({
      document_id: documentId,
      question,
      session_id: sessionId || null,
      top_k: 5,
    }),
  });

  if (!res.ok) {
    throw new Error(await parseError(res));
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let currentEvent = 'message';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const lines = buffer.split('\n');
    buffer = lines.pop() || '';

    for (const rawLine of lines) {
      const line = rawLine.trimEnd();
      if (!line) {
        currentEvent = 'message';
        continue;
      }
      if (line.startsWith('event:')) {
        currentEvent = line.slice(6).trim();
        continue;
      }
      if (line.startsWith('data:')) {
        const dataStr = line.slice(5).trim();
        if (!dataStr) continue;
        try {
          const payload = JSON.parse(dataStr);
          if (currentEvent === 'token' && onToken) {
            onToken(payload.text || '');
          } else if (currentEvent === 'done' && onDone) {
            onDone(payload);
          } else if (currentEvent === 'error' && onError) {
            onError(new Error(payload.detail || 'Streaming error'));
          }
        } catch {
          // ignore partial ping frames
        }
      }
    }
  }
}

export async function downloadProtectedFile(path, filename) {
  const token = getToken();
  const res = await fetch(`${API_BASE}${path}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) {
    throw new Error(await parseError(res));
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export async function fetchProtectedBlobUrl(path) {
  const token = getToken();
  const res = await fetch(`${API_BASE}${path}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) {
    throw new Error(await parseError(res));
  }
  const blob = await res.blob();
  return URL.createObjectURL(blob);
}

export function getEventStreamUrl() {
  const token = getToken();
  return `${API_BASE}/api/events/stream?token=${encodeURIComponent(token || '')}`;
}

export const api = {
  login: (email, password) =>
    apiRequest('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),
  register: (payload) =>
    apiRequest('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  demoLogin: () => apiRequest('/api/auth/demo', { method: 'POST' }),
  me: () => apiRequest('/api/auth/me'),

  getDashboardStats: () => apiRequest('/api/documents/dashboard/stats'),
  listDocuments: (search = '', statusFilter = '') => {
    const params = new URLSearchParams();
    if (search) params.set('search', search);
    if (statusFilter) params.set('status_filter', statusFilter);
    const qs = params.toString();
    return apiRequest(`/api/documents${qs ? `?${qs}` : ''}`);
  },
  getDocument: (id) => apiRequest(`/api/documents/${id}`),
  getDocumentStatus: (id) => apiRequest(`/api/documents/${id}/status`),
  deleteDocument: (id) => apiRequest(`/api/documents/${id}`, { method: 'DELETE' }),
  updateReviewStatus: (id, reviewStatus) =>
    apiRequest(`/api/documents/${id}/review`, {
      method: 'PATCH',
      body: JSON.stringify({ review_status: reviewStatus }),
    }),

  summarizeDocument: (id) => apiRequest(`/api/documents/${id}/summarize`, { method: 'POST' }),
  extractDocument: (id) => apiRequest(`/api/documents/${id}/extract`, { method: 'POST' }),

  getChatHistory: (docId) => apiRequest(`/api/chat/sessions/${docId}`),
  clearChatHistory: (docId) => apiRequest(`/api/chat/sessions/${docId}`, { method: 'DELETE' }),

  compareDocuments: (docAId, docBId) =>
    apiRequest('/api/documents/compare', {
      method: 'POST',
      body: JSON.stringify({ doc_a_id: docAId, doc_b_id: docBId }),
    }),
  listComparisons: () => apiRequest('/api/documents/comparisons/list'),

  getEvaluationMetrics: () => apiRequest('/api/evaluation/metrics'),
  getAiSettings: () => apiRequest('/api/settings/ai'),
  saveAiSettings: (payload) =>
    apiRequest('/api/settings/ai', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  testAiConnection: () => apiRequest('/api/settings/ai/test', { method: 'POST' }),
};
