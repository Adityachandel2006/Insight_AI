import api from './api';

function extractErr(err, fallback) {
  if (err.response?.data?.error) return err.response.data.error;
  if (err.response?.data?.message) return err.response.data.message;
  if (err.request) {
    return 'Cannot reach InsightAI backend API. Ensure Express and Flask services are running.';
  }
  return err.message || fallback;
}

export async function fetchAskScopeOptions() {
  try {
    const res = await api.get('/ask/scope-options');
    return res.data?.data || { totalReviews: 0, products: [], suggestedQuestions: [] };
  } catch (err) {
    throw new Error(extractErr(err, 'Failed to load review scope options.'));
  }
}

export async function fetchAskSessions() {
  try {
    const res = await api.get('/ask/sessions');
    return res.data?.data || [];
  } catch (err) {
    throw new Error(extractErr(err, 'Failed to load conversation history.'));
  }
}

export async function fetchAskSessionDetails(sessionId) {
  try {
    const res = await api.get(`/ask/sessions/${sessionId}`);
    return res.data?.data;
  } catch (err) {
    throw new Error(extractErr(err, 'Failed to load conversation thread.'));
  }
}

export async function deleteAskSessionById(sessionId) {
  try {
    await api.delete(`/ask/sessions/${sessionId}`);
  } catch (err) {
    throw new Error(extractErr(err, 'Failed to delete conversation thread.'));
  }
}

export async function submitAskQuestion({ question, sessionId = null, filters = {} }) {
  try {
    const res = await api.post(
      '/ask',
      { question, sessionId, filters },
      { timeout: 25000 }
    );
    return res.data?.data;
  } catch (err) {
    throw new Error(extractErr(err, 'Failed to answer your review question.'));
  }
}
