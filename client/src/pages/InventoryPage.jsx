import React, { useEffect, useState } from 'react';
import { api, formatNum } from '../api/client';

export function InventoryPage() {
  const [stock, setStock] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api
      .get('/reports/stock')
      .then(setStock)
      .catch((err) => setError(err.message));
  }, []);

  if (error) return <div className="alert-banner alert-error">{error}</div>;
  if (!stock) return <div className="card">Loading stock summary...</div>;

  return (
    <div className="stack">
      <div className="alert-banner alert-warning">
        Per locked business rules, inventory tracks ONLY Finished Brick Stock (4-inch &amp; 6-inch) and Cement Stock (bags). 6mm, Dust, Fly Ash, and Bed Material are recorded in Procurement without inventory stock tracking.
      </div>

      {/* BRICK STOCK SECTION */}
      <div className="card">
        <div className="card-header">
          <h3 className="card-title">BRICK STOCK</h3>
          <span className="badge badge-slate">Stock = Opening + Produced - Sold</span>
        </div>
        <div className="grid grid-3">
          <div className={`card ${stock.alerts.lowTotalBricks ? 'card-alert-red' : ''}`}>
            <div className="stat-label">Total Brick Stock</div>
            <div className={`stat-value ${stock.alerts.lowTotalBricks ? 'text-red' : ''}`}>
              {formatNum(stock.bricks.total)}
            </div>
            <div className="stat-sub">
              {stock.alerts.lowTotalBricks ? (
                <span className="badge badge-red">LOW STOCK (&lt; 25,000)</span>
              ) : (
                'Alert threshold: < 25,000 bricks'
              )}
            </div>
          </div>

          <div className={`card ${stock.alerts.lowBricks6Inch ? 'card-alert-red' : ''}`}>
            <div className="stat-label">6-Inch Brick Stock</div>
            <div className={`stat-value ${stock.alerts.lowBricks6Inch ? 'text-red' : ''}`}>
              {formatNum(stock.bricks.sixInch)}
            </div>
            <div className="stat-sub">
              Opening {formatNum(stock.bricks.openingSixInch)} + Produced{' '}
              {formatNum(stock.bricks.producedSixInch)} - Sold {formatNum(stock.bricks.soldSixInch)}
            </div>
            {stock.alerts.lowBricks6Inch && (
              <span className="badge badge-red" style={{ marginTop: 6 }}>
                LOW STOCK (&lt; 20,000)
              </span>
            )}
          </div>

          <div className={`card ${stock.alerts.lowBricks4Inch ? 'card-alert-red' : ''}`}>
            <div className="stat-label">4-Inch Brick Stock</div>
            <div className={`stat-value ${stock.alerts.lowBricks4Inch ? 'text-red' : ''}`}>
              {formatNum(stock.bricks.fourInch)}
            </div>
            <div className="stat-sub">
              Opening {formatNum(stock.bricks.openingFourInch)} + Produced{' '}
              {formatNum(stock.bricks.producedFourInch)} - Sold {formatNum(stock.bricks.soldFourInch)}
            </div>
            {stock.alerts.lowBricks4Inch && (
              <span className="badge badge-red" style={{ marginTop: 6 }}>
                LOW STOCK (&lt; 5,000)
              </span>
            )}
          </div>
        </div>
      </div>

      {/* CEMENT STOCK SECTION */}
      <div className={`card ${stock.alerts.lowCement ? 'card-alert-red' : ''}`}>
        <div className="card-header">
          <h3 className="card-title">CEMENT STOCK</h3>
          <span className="badge badge-slate">Stock = Opening + Purchased - Used in Production</span>
        </div>
        <div className="grid grid-4">
          <div>
            <div className="stat-label">Available Cement</div>
            <div className={`stat-value ${stock.alerts.lowCement ? 'text-red' : ''}`}>
              {formatNum(stock.cement.bags)} bags
            </div>
            {stock.alerts.lowCement && (
              <span className="badge badge-red" style={{ marginTop: 6 }}>
                LOW STOCK (&lt; 120 bags)
              </span>
            )}
          </div>
          <div>
            <div className="stat-label">Opening Cement</div>
            <div className="stat-value" style={{ fontSize: 19 }}>{formatNum(stock.cement.openingBags)}</div>
          </div>
          <div>
            <div className="stat-label">Purchased</div>
            <div className="stat-value text-green" style={{ fontSize: 19 }}>
              +{formatNum(stock.cement.purchasedBags)}
            </div>
          </div>
          <div>
            <div className="stat-label">Used in Production</div>
            <div className="stat-value text-amber" style={{ fontSize: 19 }}>
              -{formatNum(stock.cement.usedBags)}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
