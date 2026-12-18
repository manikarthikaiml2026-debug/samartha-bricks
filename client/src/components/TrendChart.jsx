import React from 'react';
import { formatINR, formatNum } from '../api/client';

export function TrendChart({ data = [], metric = 'salesValue' }) {
  if (!data.length) {
    return <div className="text-muted">No trend data available for selected period.</div>;
  }

  const maxVal = Math.max(1, ...data.map((d) => Number(d[metric] || 0)));
  const isMoney = metric === 'salesValue';

  return (
    <div style={{ width: '100%', overflowX: 'auto' }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'flex-end',
          gap: data.length > 15 ? 4 : 10,
          height: 180,
          paddingTop: 24,
          paddingBottom: 6,
          minWidth: data.length > 15 ? 540 : 'auto',
          borderBottom: '1px solid var(--border)',
        }}
      >
        {data.map((d) => {
          const val = Number(d[metric] || 0);
          const pct = Math.max(2, Math.round((val / maxVal) * 100));
          const shortLabel = d.label.length === 10 ? d.label.slice(5) : d.label;
          return (
            <div
              key={d.label}
              title={`${d.label}: ${isMoney ? formatINR(val) : formatNum(val)}`}
              style={{
                flex: 1,
                minWidth: 14,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                height: '100%',
                justifyContent: 'flex-end',
              }}
            >
              {val > 0 && data.length <= 14 && (
                <div
                  style={{
                    fontSize: 10,
                    color: 'var(--text-muted)',
                    marginBottom: 4,
                    whiteSpace: 'nowrap',
                  }}
                >
                  {isMoney ? `₹${Math.round(val / 1000)}k` : formatNum(val)}
                </div>
              )}
              <div
                className="trend-bar"
                style={{
                  width: '100%',
                  maxWidth: 34,
                  height: `${pct}%`,
                  borderRadius: '6px 6px 0 0',
                  background:
                    metric === 'bricksProduced'
                      ? 'linear-gradient(180deg, #2563eb 0%, #1d4ed8 100%)'
                      : metric === 'bricksSold'
                      ? 'linear-gradient(180deg, #16a34a 0%, #15803d 100%)'
                      : 'linear-gradient(180deg, #ea580c 0%, #c2410c 100%)',
                  opacity: val > 0 ? 0.94 : 0.18,
                }}
              />
              <div
                style={{
                  fontSize: 10,
                  color: 'var(--text-light)',
                  marginTop: 6,
                  whiteSpace: 'nowrap',
                  transform: data.length > 20 ? 'rotate(-35deg)' : 'none',
                }}
              >
                {shortLabel}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
