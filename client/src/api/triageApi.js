import { apiRequest } from './apiClient';

export function analyzeIssueTriage(payload) {
  return apiRequest('/api/triage/analyze', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}
