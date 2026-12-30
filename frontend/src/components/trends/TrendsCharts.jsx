import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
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
};

const SERIES_COLORS = ['#6366f1', '#10b981', '#f59e0b', '#ec4899', '#06b6d4'];

function CustomPercentTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  const row = payload[0]?.payload;

  return (
    <div className="surface-card rounded-xl border border-[var(--border-strong)] p-3 text-xs shadow-xl">
      <p className="font-mono font-semibold text-[var(--text-primary)]">{label}</p>
      {row?.missingData ? (
        <p className="mt-1 text-[var(--text-muted)]">No reviews recorded in this period (n=0)</p>
      ) : (
        <>
          <p className="mt-1 font-mono text-[11px] text-[var(--text-secondary)]">
            Volume: n={row?.total}{' '}
            {row?.lowVolume && <span className="text-amber-400">(Low volume)</span>}
          </p>
          <div className="mt-1.5 space-y-1">
            {payload.map((entry) => (
              <div key={entry.dataKey} className="flex items-center justify-between gap-4">
                <span style={{ color: entry.color }}>{entry.name}:</span>
                <span className="font-mono font-semibold text-[var(--text-primary)]">
                  {entry.value !== null && entry.value !== undefined ? `${entry.value}%` : 'N/A'}
                </span>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

export function SentimentVelocityLineChart({ data }) {
  return (
    <Card className="h-full">
      <CardHeader
        title="Positive vs. Negative Share Over Time (%)"
        description="Empty periods remain unlinked (gaps) to prevent misleading interpolation"
      />
      <CardContent>
        <div className="h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={data}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" />
              <XAxis dataKey="bucket" stroke="#64748b" fontSize={11} />
              <YAxis domain={[0, 100]} unit="%" stroke="#64748b" fontSize={11} />
              <Tooltip content={<CustomPercentTooltip />} />
              <Legend wrapperStyle={{ fontSize: '12px' }} />
              <Line
                type="monotone"
                dataKey="positivePct"
                name="Positive %"
                stroke="#10b981"
                strokeWidth={2.2}
                connectNulls={false}
                dot={{ r: 3.5 }}
              />
              <Line
                type="monotone"
                dataKey="negativePct"
                name="Negative %"
                stroke="#f43f5e"
                strokeWidth={2.2}
                connectNulls={false}
                dot={{ r: 3.5 }}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </CardContent>
    </Card>
  );
}

export function ReviewVolumeAreaChart({ data }) {
  return (
    <Card className="h-full">
      <CardHeader
        title="Review Volume by Sentiment"
        description="Actual review counts per period showing true zero-volume gaps"
      />
      <CardContent>
        <div className="h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={data}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" />
              <XAxis dataKey="bucket" stroke="#64748b" fontSize={11} />
              <YAxis allowDecimals={false} stroke="#64748b" fontSize={11} />
              <Tooltip contentStyle={TOOLTIP_STYLE} />
              <Legend wrapperStyle={{ fontSize: '12px' }} />
              <Area
                type="monotone"
                dataKey="positive"
                stackId="1"
                name="Positive"
                stroke="#10b981"
                fill="#10b981"
                fillOpacity={0.25}
              />
              <Area
                type="monotone"
                dataKey="mixed"
                stackId="1"
                name="Mixed"
                stroke="#f59e0b"
                fill="#f59e0b"
                fillOpacity={0.2}
              />
              <Area
                type="monotone"
                dataKey="negative"
                stackId="1"
                name="Negative"
                stroke="#f43f5e"
                fill="#f43f5e"
                fillOpacity={0.25}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </CardContent>
    </Card>
  );
}

export function ProductTrendsLineChart({ data, products }) {
  return (
    <Card className="h-full">
      <CardHeader
        title="Product-Wise Satisfaction Trends (%)"
        description="Tracks product sentiment trajectories across the selected timeline"
      />
      <CardContent>
        {products.length === 0 ? (
          <p className="py-20 text-center text-xs text-[var(--text-muted)]">
            No product-tagged reviews in this date range.
          </p>
        ) : (
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" />
                <XAxis dataKey="bucket" stroke="#64748b" fontSize={11} />
                <YAxis domain={[0, 100]} unit="%" stroke="#64748b" fontSize={11} />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                {products.map((prod, idx) => (
                  <Line
                    key={prod}
                    type="monotone"
                    dataKey={prod}
                    name={prod}
                    stroke={SERIES_COLORS[idx % SERIES_COLORS.length]}
                    strokeWidth={2}
                    connectNulls={false}
                    dot={{ r: 3 }}
                  />
                ))}
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export function AspectTrendsBarChart({ data, aspects }) {
  return (
    <Card className="h-full">
      <CardHeader
        title="Aspect-Wise Negative Complaint Trends"
        description="Tracks negative aspect mentions over time to spot emerging friction"
      />
      <CardContent>
        {aspects.length === 0 ? (
          <p className="py-20 text-center text-xs text-[var(--text-muted)]">
            No aspect-level mentions recorded in this period.
          </p>
        ) : (
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" />
                <XAxis dataKey="bucket" stroke="#64748b" fontSize={11} />
                <YAxis allowDecimals={false} stroke="#64748b" fontSize={11} />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                {aspects.map((asp, idx) => (
                  <Bar
                    key={asp}
                    dataKey={asp}
                    name={asp}
                    stackId="asp"
                    fill={SERIES_COLORS[idx % SERIES_COLORS.length]}
                  />
                ))}
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export function TopComplaintsBarChart({ data }) {
  return (
    <Card className="h-full">
      <CardHeader
        title="Most Frequently Mentioned Complaints"
        description="Ranked negative aspect counts in current window"
      />
      <CardContent>
        {data.length === 0 ? (
          <p className="py-16 text-center text-xs text-[var(--text-muted)]">
            Zero negative aspect complaints recorded in this range.
          </p>
        ) : (
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data} layout="vertical" margin={{ left: 18 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" />
                <XAxis type="number" allowDecimals={false} stroke="#64748b" fontSize={11} />
                <YAxis
                  type="category"
                  dataKey="aspect"
                  width={120}
                  stroke="#64748b"
                  fontSize={11}
                />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Bar dataKey="count" name="Complaints" fill="#f43f5e" radius={[0, 6, 6, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
