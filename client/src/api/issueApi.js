import { apiRequest } from './apiClient';

export function getIssues(params = {}) {
  const searchParams = new URLSearchParams();

  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && String(value).trim() !== '') {
      searchParams.set(key, String(value).trim());
    }
  });

  const query = searchParams.toString();
  const path = query ? `/api/issues?${query}` : '/api/issues';
  return apiRequest(path);
}

export function getIssueById(id) {
  return apiRequest(`/api/issues/${id}`);
}

export function createIssue(payload) {
  return apiRequest('/api/issues', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function updateIssue(id, payload) {
  return apiRequest(`/api/issues/${id}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export function checkIssueDuplicates(payload) {
  return apiRequest('/api/issues/duplicates', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function addDevelopmentLink(issueId, payload) {
  return apiRequest(`/api/issues/${issueId}/links`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function updateDevelopmentLink(issueId, linkId, payload) {
  return apiRequest(`/api/issues/${issueId}/links/${linkId}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export function deleteDevelopmentLink(issueId, linkId) {
  return apiRequest(`/api/issues/${issueId}/links/${linkId}`, {
    method: 'DELETE',
  });
}

export function deleteIssue(id) {
  return apiRequest(`/api/issues/${id}`, {
    method: 'DELETE',
  });
}
