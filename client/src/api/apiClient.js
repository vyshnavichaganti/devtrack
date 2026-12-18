const API_BASE_URL = (import.meta.env?.VITE_API_BASE_URL || '').replace(/\/+$/, '');

/**
 * Shared HTTP wrapper around fetch that parses JSON responses
 * and throws descriptive Errors when the backend returns non-2xx statuses.
 */
export async function apiRequest(path, options = {}) {
  const config = {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  };

  let response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, config);
  } catch {
    throw new Error('Unable to reach the DevTrack API server. Ensure the backend is running.');
  }

  let data = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }

  if (!response.ok) {
    const message =
      (data && Array.isArray(data.errors) && data.errors.length > 0
        ? data.errors.join('. ')
        : data?.message) || `Request failed with status ${response.status}`;
    const error = new Error(message);
    error.status = response.status;
    error.details = data?.errors || [];
    throw error;
  }

  return data;
}
