import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Card, CardContent, CardHeader } from '../ui/Card';

const TOOLTIP_STYLE = {
  backgroundColor: 'var(--bg-surface)',
  borderColor: 'var(--border-strong)',
  borderRadius: '12px',
  fontSize: '12px',
  color: 'var(--text-primary)',
};

const TOPIC_COLORS = {
  positive: '#10b981',
  neutral: '#6366f1',
  negative: '#f43f5e',
};

export function SentimentDonutChart({ data, total }) {
  return (
    <Card className="flex h-full flex-col">
      <CardHeader
        title="Sentiment Distribution"
        description="Share of positive, neutral, and negative feedback"
      />
      <CardContent className="flex flex-1 flex-col justify-between">
        <div className="relative h-56 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={data}
                dataKey="value"
                nameKey="name"
                innerRadius={58}
                outerRadius={84}
                paddingAngle={3}
                stroke="none"
              >
                {data.map((entry) => (
                  <Cell key={entry.name} fill={entry.color} />
                ))}
              </Pie>
              <Tooltip contentStyle={TOOLTIP_STYLE} />
            </PieChart>
          </ResponsiveContainer>
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
            <span className="font-mono text-2xl font-semibold text-[var(--text-primary)]">
              {total}
            </span>
            <span className="text-[11px] text-[var(--text-muted)]">Reviews</span>
          </div>
        </div>

        <div className="mt-3 grid grid-cols-3 gap-2 border-t border-[var(--border-subtle)] pt-3">
          {data.map((item) => (
            <div key={item.name} className="text-center">
              <div className="flex items-center justify-center gap-1.5 text-[11px] text-[var(--text-secondary)]">
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: item.color }}
                />
                {item.name}
              </div>
              <p className="mt-0.5 font-mono text-sm font-semibold text-[var(--text-primary)]">
                {item.value}
              </p>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}

export function SentimentTrendsLineChart({ data }) {
  return (
    <Card className="h-full">
      <CardHeader
        title="Sentiment Trends Over Time"
        description="Chronological review count across polarity classes"
      />
      <CardContent>
        <div className="h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={data}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" />
              <XAxis dataKey="dateLabel" stroke="#64748b" fontSize={11} />
              <YAxis allowDecimals={false} stroke="#64748b" fontSize={11} />
              <Tooltip contentStyle={TOOLTIP_STYLE} />
              <Legend wrapperStyle={{ fontSize: '12px' }} />
              <Line
                type="monotone"
                dataKey="positive"
                name="Positive"
                stroke="#10b981"
                strokeWidth={2.2}
                dot={{ r: 3 }}
                activeDot={{ r: 5 }}
              />
              <Line
                type="monotone"
                dataKey="neutral"
                name="Neutral"
                stroke="#94a3b8"
                strokeWidth={1.8}
                dot={{ r: 2.5 }}
              />
              <Line
                type="monotone"
                dataKey="negative"
                name="Negative"
                stroke="#f43f5e"
                strokeWidth={2.2}
                dot={{ r: 3 }}
                activeDot={{ r: 5 }}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </CardContent>
    </Card>
  );
}

export function AspectSentimentBarChart({ data }) {
  return (
    <Card className="h-full">
      <CardHeader
        title="Aspect-Wise Sentiment"
        description="Positive vs negative mentions per product aspect"
      />
      <CardContent>
        <div className="h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data} barGap={4}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" />
              <XAxis dataKey="aspect" stroke="#64748b" fontSize={11} />
              <YAxis allowDecimals={false} stroke="#64748b" fontSize={11} />
              <Tooltip contentStyle={TOOLTIP_STYLE} />
              <Legend wrapperStyle={{ fontSize: '12px' }} />
              <Bar dataKey="positive" name="Positive" fill="#6366f1" radius={[5, 5, 0, 0]} />
              <Bar dataKey="neutral" name="Neutral" fill="#64748b" radius={[5, 5, 0, 0]} />
              <Bar dataKey="negative" name="Negative" fill="#f43f5e" radius={[5, 5, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </CardContent>
    </Card>
  );
}

export function FrequentTopicsChart({ data }) {
  return (
    <Card className="h-full">
      <CardHeader
        title="Most Frequently Mentioned Topics"
        description="Recurring themes colored by dominant sentiment"
      />
      <CardContent>
        <div className="h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data} layout="vertical" margin={{ left: 16 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" />
              <XAxis type="number" allowDecimals={false} stroke="#64748b" fontSize={11} />
              <YAxis
                type="category"
                dataKey="topic"
                width={120}
                stroke="#64748b"
                fontSize={11}
              />
              <Tooltip contentStyle={TOOLTIP_STYLE} />
              <Bar dataKey="count" name="Mentions" radius={[0, 6, 6, 0]}>
                {data.map((entry) => (
                  <Cell
                    key={entry.topic}
                    fill={TOPIC_COLORS[entry.dominantSentiment] || '#6366f1'}
                  />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </CardContent>
    </Card>
  );
}

export function PosVsNegTrendChart({ data }) {
  return (
    <Card className="h-full">
      <CardHeader
        title="Positive vs Negative Review Trends"
        description="Direct contrast of praise vs complaint volume over time"
      />
      <CardContent>
        <div className="h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={data}>
              <defs>
                <linearGradient id="dashPosGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#10b981" stopOpacity={0.32} />
                  <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
                </linearGradient>
                <linearGradient id="dashNegGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#f43f5e" stopOpacity={0.28} />
                  <stop offset="95%" stopColor="#f43f5e" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" />
              <XAxis dataKey="dateLabel" stroke="#64748b" fontSize={11} />
              <YAxis allowDecimals={false} stroke="#64748b" fontSize={11} />
              <Tooltip contentStyle={TOOLTIP_STYLE} />
              <Legend wrapperStyle={{ fontSize: '12px' }} />
              <Area
                type="monotone"
                dataKey="positive"
                name="Positive Reviews"
                stroke="#10b981"
                strokeWidth={2}
                fillOpacity={1}
                fill="url(#dashPosGrad)"
              />
              <Area
                type="monotone"
                dataKey="negative"
                name="Negative Reviews"
                stroke="#f43f5e"
                strokeWidth={2}
                fillOpacity={1}
                fill="url(#dashNegGrad)"
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </CardContent>
    </Card>
  );
}
