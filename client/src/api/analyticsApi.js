import { apiRequest } from './apiClient';

export function getAnalytics(params = {}) {
  const searchParams = new URLSearchParams();

  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && String(value).trim() !== '') {
      searchParams.set(key, String(value).trim());
    }
  });

  const query = searchParams.toString();
  return apiRequest(query ? `/api/analytics?${query}` : '/api/analytics');
}
