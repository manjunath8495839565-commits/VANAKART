import { useEffect, useState } from 'react';
import { Check, ShoppingBag, Truck, XCircle } from 'lucide-react';
import { ApiError, OrderItem, api } from '../services/api';
import { LanguageCode, t } from '../services/i18n';
import { voiceEngine } from '../services/voiceEngine';

interface OrdersPageProps {
  lang: LanguageCode;
}

export function OrdersPage({ lang }: OrdersPageProps) {
  const [orders, setOrders] = useState<OrderItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [shippingOrderId, setShippingOrderId] = useState<string | null>(null);
  const [trackingNumber, setTrackingNumber] = useState('');
  const [shippedDate, setShippedDate] = useState(() => new Date().toISOString().slice(0, 10));

  const load = async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const list = await api.listOrders();
      setOrders(list);
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Could not load orders.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    void voiceEngine.speakPrompt('orders_intro', lang);
  }, [lang]);

  return (
    <div className="screen-main">
      <h1 style={{ margin: 0, fontSize: '1.3rem' }}>{t(lang, 'orders')}</h1>

      <div className="warning-box">
        {t(lang, 'demo_orders_badge')}
      </div>

      {errorMsg && <div className="error-box">{errorMsg}</div>}

      {!loading && orders.length === 0 && (
        <div className="card" style={{ textAlign: 'center', display: 'flex', flexDirection: 'column', gap: 12 }}>
          <ShoppingBag size={40} color="#B84A24" style={{ margin: '0 auto' }} />
          <p style={{ margin: 0, fontWeight: 700 }}>
            No orders yet. Load clearly labelled sample test fixtures to test fulfillment:
          </p>
          <button
            type="button"
            className="btn btn-primary"
            onClick={async () => {
              await api.seedDemoOrders();
              await load();
            }}
          >
            {t(lang, 'load_demo_orders')}
          </button>
        </div>
      )}

      {orders.map((o) => (
        <div key={o.id} className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <strong>{o.order_number}</strong>
            <span className={`status-pill ${o.status}`}>{o.status}</span>
          </div>

          {o.is_demo_fixture && (
            <span className="status-pill" style={{ alignSelf: 'flex-start' }}>
              DEMO TEST FIXTURE
            </span>
          )}

          <div>
            <div><strong>{o.product_title_en}</strong> × {o.quantity}</div>
            <div>Total: <strong>₹{o.total_inr}</strong></div>
            {o.payment && (
              <div>
                Payment: {o.payment.method.toUpperCase()} ({o.payment.status})
              </div>
            )}
          </div>

          {o.delivery_address && (
            <div className="card" style={{ background: '#f4efe4', padding: 10 }}>
              <div><strong>Buyer:</strong> {o.buyer_name}</div>
              <div><strong>Phone:</strong> {o.buyer_contact}</div>
              <div><strong>Address:</strong> {o.delivery_address}</div>
            </div>
          )}

          {o.shipment?.tracking_number && (
            <div className="success-box">
              {o.shipment.carrier}: {o.shipment.tracking_number} ({o.shipment.shipped_date})
            </div>
          )}

          {o.status === 'pending_confirmation' && (
            <div className="btn-row">
              <button
                type="button"
                className="btn btn-primary"
                onClick={async () => {
                  await api.confirmOrder(o.id);
                  void voiceEngine.speakPrompt('msg_order_confirmed', lang);
                  await load();
                }}
              >
                <Check size={18} /> {t(lang, 'confirm_order')}
              </button>
              <button
                type="button"
                className="btn btn-danger"
                onClick={async () => {
                  await api.cancelOrder(o.id, 'Out of stock');
                  await load();
                }}
              >
                <XCircle size={18} /> {t(lang, 'cancel_order')}
              </button>
            </div>
          )}

          {(o.status === 'confirmed' || o.status === 'shipped') && (
            <>
              {shippingOrderId === o.id ? (
                <div className="card" style={{ background: '#f4efe4', display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <label className="field-label">{t(lang, 'tracking_number')}</label>
                  <input
                    className="text-input"
                    placeholder="EK123456789IN"
                    value={trackingNumber}
                    onChange={(e) => setTrackingNumber(e.target.value)}
                  />
                  <label className="field-label">{t(lang, 'shipped_date')}</label>
                  <input
                    type="date"
                    className="text-input"
                    value={shippedDate}
                    onChange={(e) => setShippedDate(e.target.value)}
                  />
                  <div className="btn-row">
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={async () => {
                        if (trackingNumber.trim().length < 4) {
                          setErrorMsg('Enter a valid India Post tracking number.');
                          return;
                        }
                        await api.updateShipment(o.id, {
                          carrier: 'India Post',
                          tracking_number: trackingNumber.trim(),
                          shipped_date: shippedDate,
                        });
                        setShippingOrderId(null);
                        setTrackingNumber('');
                        void voiceEngine.speakPrompt('msg_order_shipped', lang);
                        await load();
                      }}
                    >
                      Save
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => setShippingOrderId(null)}
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => {
                    setShippingOrderId(o.id);
                    setTrackingNumber(o.shipment?.tracking_number || '');
                  }}
                >
                  <Truck size={18} /> {t(lang, 'ship_order')}
                </button>
              )}
            </>
          )}
        </div>
      ))}
    </div>
  );
}
