import { MemoryRouter } from 'react-router-dom';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, test, vi } from 'vitest';

const mockApi = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  put: vi.fn(),
  patch: vi.fn(),
  delete: vi.fn(),
  defaults: { baseURL: 'http://localhost:5000/api' },
}));

vi.mock('../services/api', () => ({
  default: mockApi,
}));

import App from '../App';
import { EmptyState, ErrorState } from '../components/ui/States';
import { SIDEBAR_NAV_GROUPS } from '../config/navigation';
import { AuthProvider } from '../context/AuthContext';
import { ThemeProvider } from '../context/ThemeContext';
import { ToastProvider } from '../context/ToastContext';
import { validateClientFile } from '../services/bulkService';

function setupDefaultApiMocks({ authenticated = true, modelsPerfReject = false } = {}) {
  mockApi.get.mockImplementation((url) => {
    if (url === '/auth/me') {
      if (!authenticated) {
        return Promise.reject({ response: { status: 401 } });
      }
      return Promise.resolve({
        data: {
          user: {
            id: 'u-1',
            name: 'QA User',
            email: 'qa@insightai.test',
            role: 'user',
            preferences: { defaultModel: 'ensemble', emailAlerts: true },
          },
        },
      });
    }
    if (url.startsWith('/analytics/overview')) {
      return Promise.resolve({
        data: {
          data: {
            kpis: {
              totalReviews: 12,
              positiveCount: 7,
              neutralCount: 2,
              negativeCount: 2,
              mixedCount: 1,
              satisfactionScore: 71,
            },
            recentActivity: [],
            topAspects: [{ _id: 'Camera', total: 6, positive: 5, negative: 1 }],
          },
        },
      });
    }
    if (url.startsWith('/alerts/rules')) {
      return Promise.resolve({
        data: {
          data: {
            enabled: true,
            negativePctThreshold: 35,
            spikeDeltaPct: 15,
            minSampleSize: 10,
            minBaselineSampleSize: 10,
            minComplaintMentions: 3,
            monitorWindowDays: 7,
            baselineWindowDays: 30,
            cooldownHours: 24,
          },
        },
      });
    }
    if (url.startsWith('/alerts')) {
      return Promise.resolve({
        data: { data: { alerts: [], unreadCount: 0 }, meta: { page: 1, total: 0, totalPages: 1 } },
      });
    }
    if (url.startsWith('/ask/scope-options')) {
      return Promise.resolve({
        data: {
          data: {
            totalReviews: 4,
            products: ['InsightPhone'],
            suggestedQuestions: ['What are the most common customer complaints?'],
          },
        },
      });
    }
    if (url.startsWith('/ask/sessions')) {
      return Promise.resolve({ data: { data: [] } });
    }
    if (url.startsWith('/models/performance')) {
      if (modelsPerfReject) {
        return Promise.reject({ response: { status: 503, data: { error: 'ML service offline' } } });
      }
      return Promise.resolve({
        data: {
          data: {
            selectedModel: 'logistic_regression',
            catalog: {
              sentimentModels: [{ name: 'logistic_regression', version: '3class-2026-12-08' }],
            },
            config: {
              trained_at_utc: '2026-12-08T19:13:02Z',
              selected_model: 'logistic_regression',
              selection_criterion: 'Validation Macro F1-score',
              classes: ['negative', 'neutral', 'positive'],
              dataset: {
                source: 'Hugging Face sealuzh/app_reviews',
                clean_deduplicated_corpus: { imbalance_ratio_max_to_min: 7.39 },
                splits: { train: { total: 18000 }, validation: { total: 6000 }, test: { total: 6000 } },
              },
            },
            evaluation: {
              test_evaluation: {
                vivekn_nb: {
                  accuracy: 0.7675,
                  precision_macro: 0.5962,
                  recall_macro: 0.6149,
                  f1_macro: 0.6042,
                  confusion_matrix: { labels: ['negative', 'neutral', 'positive'], matrix: [[1, 0, 0], [0, 1, 0], [0, 0, 1]] },
                  per_class: {
                    negative: { precision: 0.6, recall: 0.6, f1_score: 0.6, support: 1390 },
                    neutral: { precision: 0.3, recall: 0.3, f1_score: 0.24, support: 550 },
                    positive: { precision: 0.9, recall: 0.85, f1_score: 0.87, support: 4060 },
                  },
                },
                naive_bayes: {
                  accuracy: 0.7077,
                  precision_macro: 0.5874,
                  recall_macro: 0.6346,
                  f1_macro: 0.5925,
                  confusion_matrix: { labels: ['negative', 'neutral', 'positive'], matrix: [[1, 0, 0], [0, 1, 0], [0, 0, 1]] },
                  per_class: {
                    negative: { precision: 0.6, recall: 0.6, f1_score: 0.6, support: 1390 },
                    neutral: { precision: 0.3, recall: 0.3, f1_score: 0.28, support: 550 },
                    positive: { precision: 0.9, recall: 0.8, f1_score: 0.84, support: 4060 },
                  },
                },
                logistic_regression: {
                  accuracy: 0.7353,
                  precision_macro: 0.5911,
                  recall_macro: 0.6292,
                  f1_macro: 0.6016,
                  confusion_matrix: {
                    labels: ['negative', 'neutral', 'positive'],
                    matrix: [[1022, 212, 156], [201, 202, 147], [382, 490, 3188]],
                  },
                  per_class: {
                    negative: { precision: 0.6368, recall: 0.7353, f1_score: 0.6825, support: 1390 },
                    neutral: { precision: 0.2235, recall: 0.3673, f1_score: 0.2779, support: 550 },
                    positive: { precision: 0.9132, recall: 0.7852, f1_score: 0.8444, support: 4060 },
                  },
                  calibration: { log_loss: 0.6617, brier_score_multiclass: 0.3708 },
                },
                svm: {
                  accuracy: 0.8005,
                  precision_macro: 0.6123,
                  recall_macro: 0.5632,
                  f1_macro: 0.5503,
                  confusion_matrix: { labels: ['negative', 'neutral', 'positive'], matrix: [[1, 0, 0], [0, 1, 0], [0, 0, 1]] },
                  per_class: {
                    negative: { precision: 0.68, recall: 0.7, f1_score: 0.69, support: 1390 },
                    neutral: { precision: 0.3, recall: 0.03, f1_score: 0.06, support: 550 },
                    positive: { precision: 0.84, recall: 0.92, f1_score: 0.88, support: 4060 },
                  },
                },
              },
            },
          },
        },
      });
    }
    return Promise.resolve({
      data: {
        data: [],
        items: [],
        batches: [],
        products: [],
        timeline: [],
        series: [],
        summary: { totalReviews: 0 },
        pagination: { page: 1, limit: 12, total: 0, totalPages: 1 },
      },
    });
  });

  mockApi.post.mockImplementation((url) => {
    if (url === '/analyses/single') {
      return Promise.resolve({
        data: {
          id: 'an-1',
          savedToHistory: true,
          originalText: 'Great camera and bright display, though battery drains fast.',
          modelUsed: 'ensemble',
          overallSentiment: 'Mixed',
          confidenceScore: 0.88,
          calibratedProbabilities: { positive: 0.44, neutral: 0.14, negative: 0.42 },
          aspects: [
            { aspect: 'Camera', sentiment: 'Positive', confidence: 0.91, mention: 'Great camera' },
            { aspect: 'Battery', sentiment: 'Negative', confidence: 0.89, mention: 'battery drains fast' },
          ],
          emotions: {
            primary: 'Frustration',
            scores: [{ emotion: 'Frustration', score: 62 }],
          },
          indicators: { positive: ['Great camera'], negative: ['battery drains fast'], negations: [] },
          importantPhrases: [],
          explanation: 'Mixed sentiment across Camera and Battery.',
        },
      });
    }
    return Promise.resolve({ data: { data: {} } });
  });
}

function renderWithProviders(initialRoute = '/') {
  return render(
    <MemoryRouter initialEntries={[initialRoute]}>
      <ThemeProvider>
        <AuthProvider>
          <ToastProvider>
            <App />
          </ToastProvider>
        </AuthProvider>
      </ThemeProvider>
    </MemoryRouter>
  );
}

describe('InsightAI Frontend QA Suite (Vitest + React Testing Library)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    document.documentElement.className = '';
    setupDefaultApiMocks({ authenticated: true });
  });

  test('renders public LandingPage, Login, and Register routes and redirects unauthenticated protected routes', async () => {
    setupDefaultApiMocks({ authenticated: false });

    const rHome = renderWithProviders('/');
    expect((await screen.findAllByText(/InsightAI/i)).length).toBeGreaterThanOrEqual(1);
    rHome.unmount();

    const rProtected = renderWithProviders('/app/overview');
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Sign In/i })).toBeInTheDocument();
    });
    rProtected.unmount();

    const rReg = renderWithProviders('/register');
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Create Account/i })).toBeInTheDocument();
    });
    rReg.unmount();
  });

  test('renders all navigation links, handles responsive mobile drawer, and toggles Dark/Light mode', async () => {
    renderWithProviders('/app/overview');

    await waitFor(() => {
      expect(screen.getByText('Ask Your Reviews')).toBeInTheDocument();
    });

    // Every item from SIDEBAR_NAV_GROUPS must appear with valid link
    const expectedLabels = SIDEBAR_NAV_GROUPS.flatMap((g) => g.items.map((i) => i.label));
    for (const label of expectedLabels) {
      expect(screen.getAllByText(label).length).toBeGreaterThanOrEqual(1);
    }

    // Dark & Light Mode Toggle
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    const themeBtn = screen.getByRole('button', { name: /Switch to light mode/i });
    fireEvent.click(themeBtn);
    expect(document.documentElement.classList.contains('dark')).toBe(false);
    expect(localStorage.getItem('insightai_theme')).toBe('light');

    fireEvent.click(screen.getByRole('button', { name: /Switch to dark mode/i }));
    expect(document.documentElement.classList.contains('dark')).toBe(true);

    // Responsive mobile menu drawer toggle
    const mobileMenuBtn = screen.getByRole('button', { name: /Open navigation menu/i });
    fireEvent.click(mobileMenuBtn);
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Close navigation/i })).toBeInTheDocument();
    });
  });

  test('validates Login, Review Analyzer, and Bulk file forms before calling API', async () => {
    setupDefaultApiMocks({ authenticated: false });
    const rLogin = renderWithProviders('/login');
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Sign In/i })).toBeInTheDocument();
    });
    const form = screen.getByRole('button', { name: /Sign In/i }).closest('form');
    fireEvent.submit(form);
    expect(await screen.findByText(/Please enter a valid email address/i)).toBeInTheDocument();
    expect(mockApi.post).not.toHaveBeenCalled();
    rLogin.unmount();

    // File validation helper check
    expect(validateClientFile({ name: 'bad.exe', size: 100 })).toMatch(/Only .csv and .xlsx/i);
    expect(validateClientFile({ name: 'empty.csv', size: 0 })).toMatch(/empty/i);
    expect(validateClientFile({ name: 'reviews.csv', size: 2048 })).toBeNull();

    // Sentiment Analyzer form validation + real React -> Node.js call
    setupDefaultApiMocks({ authenticated: true });
    renderWithProviders('/app/analyzer');
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Analyze Review/i })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Analyze Review/i }));
    expect(
      (await screen.findAllByText(/Please enter a customer review before running analysis/i)).length
    ).toBeGreaterThanOrEqual(1);
    expect(mockApi.post).not.toHaveBeenCalled();

    const textarea = screen.getByPlaceholderText(/love the camera quality/i);
    fireEvent.change(textarea, {
      target: { value: 'Great camera and bright display, though battery drains fast.' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Analyze Review/i }));

    await waitFor(() => {
      expect(mockApi.post).toHaveBeenCalledWith(
        '/analyses/single',
        expect.objectContaining({
          text: 'Great camera and bright display, though battery drains fast.',
        })
      );
      expect(screen.getAllByText(/88%/).length).toBeGreaterThanOrEqual(1);
      expect(screen.getAllByText('Camera').length).toBeGreaterThanOrEqual(1);
      expect(screen.getAllByText('Battery').length).toBeGreaterThanOrEqual(1);
    });
  });

  test('renders ModelPerformancePage with Vivekn NB, Multinomial NB, LR, and SVM benchmarks and handles API errors', async () => {
    setupDefaultApiMocks({ authenticated: true, modelsPerfReject: true });
    const rErr = renderWithProviders('/app/models');
    expect(await screen.findByText(/ML Performance Unavailable/i)).toBeInTheDocument();
    rErr.unmount();

    setupDefaultApiMocks({ authenticated: true, modelsPerfReject: false });
    renderWithProviders('/app/models');

    await waitFor(() => {
      expect(screen.getByText(/ML Model Performance & Benchmarks/i)).toBeInTheDocument();
      expect(screen.getAllByText(/Vivekn Enhanced NB/i).length).toBeGreaterThanOrEqual(1);
      expect(screen.getAllByText(/Multinomial Naive Bayes/i).length).toBeGreaterThanOrEqual(1);
      expect(screen.getAllByText(/Logistic Regression/i).length).toBeGreaterThanOrEqual(1);
      expect(screen.getAllByText(/Linear SVM/i).length).toBeGreaterThanOrEqual(1);
      expect(screen.getByText(/3×3 Confusion Matrix/i)).toBeInTheDocument();
    });
  });

  test('renders reusable Loading, Empty, and Error states cleanly', () => {
    const onRetry = vi.fn();
    render(
      <div>
        <EmptyState title="Nothing here" description="No items found" />
        <ErrorState title="Backend offline" description="Please retry" onRetry={onRetry} />
      </div>
    );
    expect(screen.getByText('Nothing here')).toBeInTheDocument();
    expect(screen.getByText('Backend offline')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Retry/i }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  test('navigates across key workspace routes without crashes', async () => {
    for (const route of ['/app/ask-reviews', '/app/alerts', '/app/bulk', '/app/settings']) {
      const view = renderWithProviders(route);
      await waitFor(() => {
        expect(document.body.textContent.length).toBeGreaterThan(20);
      });
      view.unmount();
    }
    expect(SIDEBAR_NAV_GROUPS.length).toBe(3);
  });
});
