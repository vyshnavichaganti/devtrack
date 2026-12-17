import { apiRequest } from './apiClient';

export function getIssueActivity(issueId) {
  return apiRequest(`/api/issues/${issueId}/activity`);
}

export function addIssueComment(issueId, payload) {
  return apiRequest(`/api/issues/${issueId}/comments`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function deleteIssueComment(issueId, commentId) {
  return apiRequest(`/api/issues/${issueId}/comments/${commentId}`, {
    method: 'DELETE',
  });
}
