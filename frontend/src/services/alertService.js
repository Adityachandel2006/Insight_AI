import api from './api';

export const ALERTS_UPDATED_EVENT = 'insightai:alerts-updated';

function extractErr(err, fallback) {
  if (err.response?.data?.error) return err.response.data.error;
  if (err.response?.data?.message) return err.response.data.message;
  if (err.request) {
    return 'Cannot reach InsightAI backend API.';
  }
  return err.message || fallback;
}

export function notifyAlertsUpdated() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(ALERTS_UPDATED_EVENT));
  }
}

export async function fetchAlerts({ status = 'all', severity = 'all', page = 1, limit = 20 } = {}) {
  try {
    const res = await api.get('/alerts', {
      params: { status, severity, page, limit },
    });
    return {
      alerts: res.data?.data?.alerts || [],
      unreadCount: res.data?.data?.unreadCount || 0,
      meta: res.data?.meta || { page: 1, total: 0, totalPages: 1 },
    };
  } catch (err) {
    throw new Error(extractErr(err, 'Failed to load alerts.'));
  }
}

export async function fetchAlertRules() {
  try {
    const res = await api.get('/alerts/rules');
    return res.data?.data;
  } catch (err) {
    throw new Error(extractErr(err, 'Failed to load alert rules.'));
  }
}

export async function saveAlertRules(rulePayload) {
  try {
    const res = await api.put('/alerts/rules', rulePayload);
    return res.data?.data;
  } catch (err) {
    throw new Error(extractErr(err, 'Failed to save alert rules.'));
  }
}

export async function runAlertEvaluationNow() {
  try {
    const res = await api.post('/alerts/evaluate');
    notifyAlertsUpdated();
    return res.data?.data;
  } catch (err) {
    throw new Error(extractErr(err, 'Failed to execute alert check.'));
  }
}

export async function markAlertAsRead(alertId) {
  try {
    const res = await api.patch(`/alerts/${alertId}/read`);
    notifyAlertsUpdated();
    return res.data?.data;
  } catch (err) {
    throw new Error(extractErr(err, 'Failed to mark alert as read.'));
  }
}

export async function markAllAlertsAsRead() {
  try {
    const res = await api.patch('/alerts/read-all');
    notifyAlertsUpdated();
    return res.data?.data;
  } catch (err) {
    throw new Error(extractErr(err, 'Failed to mark alerts as read.'));
  }
}

export async function deleteAlertFromHistory(alertId) {
  try {
    await api.delete(`/alerts/${alertId}`);
    notifyAlertsUpdated();
  } catch (err) {
    throw new Error(extractErr(err, 'Failed to delete alert.'));
  }
}
