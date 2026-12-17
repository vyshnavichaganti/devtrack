import { apiRequest } from './apiClient';

export function getSprints(params = {}) {
  const searchParams = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && String(value).trim() !== '') {
      searchParams.set(key, String(value).trim());
    }
  });
  const query = searchParams.toString();
  return apiRequest(query ? `/api/sprints?${query}` : '/api/sprints');
}

export function getSprintById(id) {
  return apiRequest(`/api/sprints/${id}`);
}

export function createSprint(payload) {
  return apiRequest('/api/sprints', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function updateSprint(id, payload) {
  return apiRequest(`/api/sprints/${id}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export function deleteSprint(id) {
  return apiRequest(`/api/sprints/${id}`, {
    method: 'DELETE',
  });
}
