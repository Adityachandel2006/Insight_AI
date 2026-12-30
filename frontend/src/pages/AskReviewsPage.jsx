import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Filter,
  Loader2,
  MessageSquare,
  MessagesSquare,
  Plus,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card, CardContent, CardHeader } from '../components/ui/Card';
import { PageTransition } from '../components/ui/States';
import { useToast } from '../context/ToastContext';
import {
  deleteAskSessionById,
  fetchAskScopeOptions,
  fetchAskSessionDetails,
  fetchAskSessions,
  submitAskQuestion,
} from '../services/askService';

const DEFAULT_SUGGESTIONS = [
  'What are the most common customer complaints?',
  'What do customers like most about this product?',
  'Why are customers unhappy?',
  'What are the top three product issues?',
  'Compare positive and negative feedback.',
  'What improvements should we prioritize?',
];

const SENTIMENT_BADGE = {
  Positive: 'positive',
  Negative: 'negative',
  Neutral: 'neutral',
  Mixed: 'warning',
};

const EVIDENCE_BADGE = {
  strong: { variant: 'positive', label: 'Verified Evidence' },
  limited: { variant: 'warning', label: 'Limited Evidence' },
  insufficient: { variant: 'negative', label: 'Insufficient Evidence' },
};

function AssistantMessageCard({ msg, onFollowUp }) {
  const [showSources, setShowSources] = useState(true);
  const counts = msg.evidenceCounts || {};
  const evMeta = EVIDENCE_BADGE[msg.evidenceStatus] || EVIDENCE_BADGE.strong;
  const sources = msg.supportingReviews || [];
  const insights = msg.keyInsights || [];
  const followUps = msg.followUpSuggestions || [];

  return (
    <div className="space-y-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-500/15 text-indigo-400">
            <Sparkles className="h-4 w-4" />
          </div>
          <span className="text-xs font-semibold text-[var(--text-primary)]">
            InsightAI Review Analyst
          </span>
          {msg.focusedAspect && (
            <Badge variant="accent">Focus: {msg.focusedAspect}</Badge>
          )}
        </div>
        <Badge variant={evMeta.variant} dot>
          {evMeta.label}
        </Badge>
      </div>

      {msg.evidenceStatus === 'insufficient' && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-300">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            Insufficient evidence in the active filter scope to support strong statistical claims. Broaden product or date filters, or upload more reviews.
          </span>
        </div>
      )}

      <p className="text-sm leading-relaxed text-[var(--text-primary)]">{msg.content}</p>

      {insights.length > 0 && (
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Key Business Insights
          </p>
          <ul className="mt-2 space-y-1.5 text-xs text-[var(--text-secondary)]">
            {insights.map((line, idx) => (
              <li key={idx} className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
                <span>{line}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Ground-truth MongoDB Review Counts */}
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
        {[
          { label: 'In Scope', val: counts.totalInScope ?? 0 },
          { label: 'Matched', val: counts.matchedReviews ?? 0 },
          { label: 'Positive', val: counts.positive ?? 0, tone: 'text-emerald-400' },
          { label: 'Negative', val: counts.negative ?? 0, tone: 'text-rose-400' },
          { label: 'Neutral', val: counts.neutral ?? 0 },
          { label: 'Mixed', val: counts.mixed ?? 0, tone: 'text-amber-400' },
        ].map((stat) => (
          <div
            key={stat.label}
            className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-center"
          >
            <p className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
              {stat.label}
            </p>
            <p className={`font-mono text-sm font-semibold ${stat.tone || 'text-[var(--text-primary)]'}`}>
              {stat.val}
            </p>
          </div>
        ))}
      </div>

      {/* Verifiable Source Reviews */}
      {sources.length > 0 && (
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setShowSources((prev) => !prev)}
              className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)] hover:text-indigo-400"
            >
              {showSources ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
              Supporting Source Reviews ({sources.length})
            </button>
            <Link
              to="/app/history"
              className="inline-flex items-center gap-1 text-[11px] font-medium text-indigo-400 hover:underline"
            >
              Verify in History
              <ExternalLink className="h-3 w-3" />
            </Link>
          </div>

          {showSources && (
            <div className="mt-3 space-y-2.5">
              {sources.map((rev, idx) => (
                <div
                  key={`${rev.analysisId || idx}-${idx}`}
                  className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge variant={SENTIMENT_BADGE[rev.sentiment] || 'neutral'} dot>
                        {rev.sentiment}
                      </Badge>
                      <span className="font-medium text-[var(--text-primary)]">
                        {rev.productName || 'Unspecified'}
                      </span>
                      {typeof rev.confidenceScore === 'number' && (
                        <span className="font-mono text-[11px] text-[var(--text-muted)]">
                          ({Math.round(rev.confidenceScore * 100)}% conf)
                        </span>
                      )}
                    </div>
                    {rev.reviewDate && (
                      <span className="font-mono text-[11px] text-[var(--text-muted)]">
                        {new Date(rev.reviewDate).toLocaleDateString()}
                      </span>
                    )}
                  </div>
                  <p className="mt-1.5 italic leading-relaxed text-[var(--text-secondary)]">
                    “{rev.quote}”
                  </p>
                  {rev.aspects?.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {rev.aspects.map((a, aIdx) => (
                        <span
                          key={aIdx}
                          className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-0.5 text-[10px] text-[var(--text-secondary)]"
                        >
                          {a.aspect}: {a.sentiment}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Contextual Follow-Up Chips */}
      {followUps.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <span className="text-[11px] font-medium text-[var(--text-muted)]">Follow-ups:</span>
          {followUps.map((q) => (
            <button
              key={q}
              type="button"
              onClick={() => onFollowUp(q)}
              className="rounded-full border border-indigo-500/25 bg-indigo-500/10 px-3 py-1 text-[11px] font-medium text-indigo-300 transition hover:border-indigo-400/50 hover:bg-indigo-500/20"
            >
              {q}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function AskReviewsPage() {
  const { toast } = useToast();
  const chatEndRef = useRef(null);

  const [scopeOptions, setScopeOptions] = useState({
    totalReviews: 0,
    products: [],
    minDate: '',
    maxDate: '',
    suggestedQuestions: DEFAULT_SUGGESTIONS,
  });
  const [sessions, setSessions] = useState([]);
  const [activeSessionId, setActiveSessionId] = useState(null);
  const [messages, setMessages] = useState([]);

  const [filters, setFilters] = useState({
    productName: 'all',
    startDate: '',
    endDate: '',
  });
  const [question, setQuestion] = useState('');
  const [loadingInit, setLoadingInit] = useState(true);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    let active = true;
    Promise.all([
      fetchAskScopeOptions(),
      fetchAskSessions(),
    ])
      .then(([opts, hist]) => {
        if (!active) return;
        setScopeOptions({
          totalReviews: opts.totalReviews || 0,
          products: opts.products || [],
          minDate: opts.minDate || '',
          maxDate: opts.maxDate || '',
          suggestedQuestions: opts.suggestedQuestions?.length
            ? opts.suggestedQuestions
            : DEFAULT_SUGGESTIONS,
        });
        setSessions(hist || []);
      })
      .catch((err) => {
        if (!active) return;
        toast({ title: 'Could not initialize Q&A workspace', description: err.message, variant: 'error' });
      })
      .finally(() => {
        if (active) setLoadingInit(false);
      });
    return () => {
      active = false;
    };
  }, [toast]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, sending]);

  const handleNewChat = () => {
    setActiveSessionId(null);
    setMessages([]);
  };

  const handleSelectSession = async (sessionId) => {
    try {
      const data = await fetchAskSessionDetails(sessionId);
      setActiveSessionId(data.id);
      setMessages(data.messages || []);
      if (data.filters) {
        setFilters({
          productName: data.filters.productName || 'all',
          startDate: data.filters.startDate || '',
          endDate: data.filters.endDate || '',
        });
      }
    } catch (err) {
      toast({ title: 'Failed to open thread', description: err.message, variant: 'error' });
    }
  };

  const handleDeleteSession = async (e, sessionId) => {
    e.stopPropagation();
    try {
      await deleteAskSessionById(sessionId);
      setSessions((prev) => prev.filter((s) => s.id !== sessionId));
      if (activeSessionId === sessionId) {
        handleNewChat();
      }
      toast({ title: 'Conversation deleted', variant: 'success' });
    } catch (err) {
      toast({ title: 'Delete failed', description: err.message, variant: 'error' });
    }
  };

  const handleSendQuestion = async (overrideQuestion = null) => {
    const textToSend = String(overrideQuestion ?? question).trim();
    if (textToSend.length < 3 || sending) {
      if (textToSend.length < 3) {
        toast({
          title: 'Question too short',
          description: 'Enter at least 3 characters to ask about your reviews.',
          variant: 'warning',
        });
      }
      return;
    }

    if (!overrideQuestion) setQuestion('');
    setSending(true);

    const optimisticUser = { role: 'user', content: textToSend, createdAt: new Date().toISOString() };
    setMessages((prev) => [...prev, optimisticUser]);

    try {
      const data = await submitAskQuestion({
        question: textToSend,
        sessionId: activeSessionId,
        filters,
      });
      setActiveSessionId(data.sessionId);
      setMessages(data.messages || []);
      const refreshed = await fetchAskSessions();
      setSessions(refreshed || []);
    } catch (err) {
      setMessages((prev) => prev.slice(0, -1));
      toast({ title: 'Ask Your Reviews Failed', description: err.message, variant: 'error' });
    } finally {
      setSending(false);
    }
  };

  const handleResetFilters = () => {
    setFilters({ productName: 'all', startDate: '', endDate: '' });
  };

  return (
    <PageTransition className="space-y-5">
      {/* Header Banner */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-[var(--text-primary)]">
            Ask Your Reviews
          </h1>
          <p className="text-xs text-[var(--text-secondary)]">
            Ask natural-language business questions grounded strictly in your analyzed MongoDB reviews.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="accent" dot>
            <ShieldCheck className="mr-1 h-3 w-3" />
            User-Isolated RAG • {scopeOptions.totalReviews} Stored Reviews
          </Badge>
        </div>
      </div>

      {/* Filters Bar */}
      <Card>
        <CardContent className="p-4">
          <div className="grid gap-3 sm:grid-cols-12 sm:items-end">
            <div className="sm:col-span-4">
              <label className="mb-1 flex items-center gap-1.5 text-[11px] font-medium text-[var(--text-secondary)]">
                <Filter className="h-3.5 w-3.5 text-indigo-400" />
                Product Scope
              </label>
              <select
                value={filters.productName}
                onChange={(e) => setFilters((f) => ({ ...f, productName: e.target.value }))}
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--text-primary)] focus:border-indigo-500 focus:outline-none"
              >
                <option value="all">All Products ({scopeOptions.totalReviews} reviews)</option>
                {scopeOptions.products.map((prod) => (
                  <option key={prod} value={prod}>
                    {prod}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-3">
              <label className="mb-1 flex items-center gap-1.5 text-[11px] font-medium text-[var(--text-secondary)]">
                <Calendar className="h-3.5 w-3.5 text-indigo-400" />
                From Date
              </label>
              <input
                type="date"
                value={filters.startDate}
                onChange={(e) => setFilters((f) => ({ ...f, startDate: e.target.value }))}
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--text-primary)] focus:border-indigo-500 focus:outline-none"
              />
            </div>

            <div className="sm:col-span-3">
              <label className="mb-1 flex items-center gap-1.5 text-[11px] font-medium text-[var(--text-secondary)]">
                <Calendar className="h-3.5 w-3.5 text-indigo-400" />
                To Date
              </label>
              <input
                type="date"
                value={filters.endDate}
                onChange={(e) => setFilters((f) => ({ ...f, endDate: e.target.value }))}
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--text-primary)] focus:border-indigo-500 focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2">
              <Button
                type="button"
                variant="secondary"
                className="w-full"
                onClick={handleResetFilters}
              >
                Reset
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Chat Layout: History Sidebar + Active Thread */}
      <div className="grid gap-5 lg:grid-cols-12">
        {/* Conversation History */}
        <Card className="lg:col-span-4 xl:col-span-3">
          <CardHeader
            title="Conversations"
            description="Follow-up sessions saved to your account"
            action={
              <Button size="sm" variant="primary" onClick={handleNewChat}>
                <Plus className="mr-1 h-3.5 w-3.5" />
                New
              </Button>
            }
          />
          <CardContent className="max-h-[540px] space-y-2 overflow-y-auto">
            {loadingInit ? (
              <p className="py-6 text-center text-xs text-[var(--text-muted)]">
                Loading history...
              </p>
            ) : sessions.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[var(--border-subtle)] p-4 text-center text-xs text-[var(--text-muted)]">
                No saved conversations yet. Ask your first question to start a session.
              </div>
            ) : (
              sessions.map((sess) => {
                const isActive = sess.id === activeSessionId;
                return (
                  <div
                    key={sess.id}
                    onClick={() => handleSelectSession(sess.id)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => e.key === 'Enter' && handleSelectSession(sess.id)}
                    className={`group flex cursor-pointer items-start justify-between gap-2 rounded-xl border p-3 transition ${
                      isActive
                        ? 'border-indigo-500/50 bg-indigo-500/10'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] hover:border-[var(--border-default)]'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-medium text-[var(--text-primary)]">
                        {sess.title}
                      </p>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px] text-[var(--text-muted)]">
                        <span>
                          {sess.filters?.productName && sess.filters.productName !== 'all'
                            ? sess.filters.productName
                            : 'All Products'}
                        </span>
                        <span>•</span>
                        <span>{sess.messageCount || 0} msgs</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      aria-label="Delete conversation"
                      onClick={(e) => handleDeleteSession(e, sess.id)}
                      className="rounded-md p-1 text-[var(--text-muted)] opacity-70 hover:bg-rose-500/15 hover:text-rose-400 group-hover:opacity-100"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                );
              })
            )}
          </CardContent>
        </Card>

        {/* Main Chat Panel */}
        <Card className="flex flex-col lg:col-span-8 xl:col-span-9">
          <CardHeader
            title={activeSessionId ? 'Active Analysis Context' : 'New Review Q&A Session'}
            description="Ask follow-ups within the same conversation; every statistic comes directly from MongoDB."
            action={<MessagesSquare className="h-4 w-4 text-indigo-400" />}
          />

          <CardContent className="flex flex-1 flex-col justify-between space-y-4">
            {/* Scrollable Messages */}
            <div className="max-h-[520px] min-h-[340px] space-y-4 overflow-y-auto pr-1">
              {messages.length === 0 ? (
                <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-6 text-center">
                  <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-indigo-500/15 text-indigo-400">
                    <MessageSquare className="h-5 w-5" />
                  </div>
                  <h2 className="mt-3 text-sm font-semibold text-[var(--text-primary)]">
                    Ask natural-language questions about your reviews
                  </h2>
                  <p className="mt-1 max-w-md text-xs text-[var(--text-secondary)]">
                    Answers cite real customer quotes, exact MongoDB counts, and never invent statistics or cross user accounts.
                  </p>

                  <div className="mt-5 grid w-full max-w-2xl gap-2 sm:grid-cols-2">
                    {scopeOptions.suggestedQuestions.map((q) => (
                      <button
                        key={q}
                        type="button"
                        onClick={() => handleSendQuestion(q)}
                        className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2.5 text-left text-xs font-medium text-[var(--text-primary)] transition hover:border-indigo-500/40 hover:bg-indigo-500/10"
                      >
                        “{q}”
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                messages.map((msg, idx) =>
                  msg.role === 'user' ? (
                    <div key={idx} className="flex justify-end">
                      <div className="max-w-xl rounded-2xl rounded-br-sm bg-indigo-600 px-4 py-2.5 text-sm text-white shadow-sm">
                        {msg.content}
                      </div>
                    </div>
                  ) : (
                    <AssistantMessageCard
                      key={idx}
                      msg={msg}
                      onFollowUp={(fq) => handleSendQuestion(fq)}
                    />
                  )
                )
              )}

              {sending && (
                <div className="flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-4 py-3 text-xs text-[var(--text-secondary)]">
                  <Loader2 className="h-4 w-4 animate-spin text-indigo-400" />
                  Retrieving matching reviews from MongoDB and synthesizing verified insights...
                </div>
              )}
              <div ref={chatEndRef} />
            </div>

            {/* Composer */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSendQuestion();
              }}
              className="flex flex-col gap-2 border-t border-[var(--border-subtle)] pt-3 sm:flex-row sm:items-end"
            >
              <div className="flex-1">
                <textarea
                  rows={2}
                  maxLength={600}
                  value={question}
                  onChange={(e) => setQuestion(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      handleSendQuestion();
                    }
                  }}
                  placeholder="Ask a question about complaints, praised features, improvements, or follow up on the last insight..."
                  className="w-full resize-none rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-indigo-500 focus:outline-none"
                />
                <div className="mt-1 flex justify-between text-[10px] text-[var(--text-muted)]">
                  <span>Press Enter to ask • Shift+Enter for newline</span>
                  <span>{question.length}/600</span>
                </div>
              </div>
              <Button
                type="submit"
                variant="primary"
                disabled={sending || question.trim().length < 3}
                className="sm:mb-5"
              >
                {sending ? (
                  <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
                ) : (
                  <Send className="mr-1.5 h-4 w-4" />
                )}
                Ask Reviews
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </PageTransition>
  );
}
