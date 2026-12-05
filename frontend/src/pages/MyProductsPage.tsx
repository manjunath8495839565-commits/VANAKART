import { useEffect, useState } from 'react';
import { CheckCircle2, Edit3, Image as ImageIcon, Package, Trash2 } from 'lucide-react';
import { ApiError, Product, api } from '../services/api';
import { LanguageCode, PRODUCT_UNITS, t } from '../services/i18n';
import { compressImageFile } from '../services/mediaUtils';
import { voiceEngine } from '../services/voiceEngine';

interface MyProductsPageProps {
  lang: LanguageCode;
}

export function MyProductsPage({ lang }: MyProductsPageProps) {
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [editing, setEditing] = useState<Product | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const [editTitle, setEditTitle] = useState('');
  const [editPrice, setEditPrice] = useState('');
  const [editQty, setEditQty] = useState('');
  const [editUnit, setEditUnit] = useState('piece');
  const [editDesc, setEditDesc] = useState('');

  const load = async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const list = await api.listProducts();
      setProducts(list);
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Could not load products.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    void voiceEngine.speakPrompt('my_products_intro', lang);
  }, [lang]);

  const startEdit = (p: Product) => {
    setEditing(p);
    setEditTitle(p.title_en || '');
    setEditPrice(p.price_inr != null ? String(Math.round(p.price_inr)) : '');
    setEditQty(p.quantity != null ? String(p.quantity) : '');
    setEditUnit(p.unit || 'piece');
    setEditDesc(p.description_en || '');
  };

  const handleSaveEdit = async () => {
    if (!editing) return;
    try {
      await api.updateProduct(editing.id, {
        title_en: editTitle.trim(),
        price_inr: editPrice ? Number(editPrice) : null,
        quantity: editQty ? Number(editQty) : null,
        unit: editUnit,
        description_en: editDesc.trim() || null,
      });
      setEditing(null);
      await load();
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Save failed.');
    }
  };

  const handleReplaceImage = async (productId: string, file?: File) => {
    if (!file) return;
    try {
      const compressed = await compressImageFile(file);
      await api.uploadImage(productId, compressed);
      await load();
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Image upload failed.');
    }
  };

  return (
    <div className="screen-main">
      <h1 style={{ margin: 0, fontSize: '1.3rem' }}>{t(lang, 'my_products')}</h1>

      {errorMsg && <div className="error-box">{errorMsg}</div>}

      {editing && (
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <h2 style={{ margin: 0, fontSize: '1.15rem' }}>{t(lang, 'edit')}</h2>
          <input
            className="text-input"
            value={editTitle}
            onChange={(e) => setEditTitle(e.target.value)}
            placeholder={t(lang, 'title_label')}
          />
          <div className="btn-row">
            <input
              type="number"
              className="text-input"
              value={editPrice}
              onChange={(e) => setEditPrice(e.target.value)}
              placeholder={t(lang, 'price_label')}
            />
            <input
              type="number"
              className="text-input"
              value={editQty}
              onChange={(e) => setEditQty(e.target.value)}
              placeholder={t(lang, 'quantity_label')}
            />
          </div>
          <select
            className="select-input"
            value={editUnit}
            onChange={(e) => setEditUnit(e.target.value)}
          >
            {PRODUCT_UNITS.map((u) => (
              <option key={u} value={u}>
                {u}
              </option>
            ))}
          </select>
          <textarea
            className="textarea-input"
            value={editDesc}
            onChange={(e) => setEditDesc(e.target.value)}
            placeholder={t(lang, 'description_label')}
          />
          <div className="btn-row">
            <button type="button" className="btn btn-primary" onClick={() => void handleSaveEdit()}>
              Save
            </button>
            <button type="button" className="btn btn-secondary" onClick={() => setEditing(null)}>
              Cancel
            </button>
          </div>
        </div>
      )}

      {loading ? (
        <div className="card">Loading products...</div>
      ) : products.length === 0 ? (
        <div className="card" style={{ textAlign: 'center', padding: 24 }}>
          <Package size={40} color="#4b554b" />
          <p style={{ fontWeight: 700 }}>No products yet. Tap Add Product from your home screen.</p>
        </div>
      ) : (
        products.map((p) => {
          const img = p.images[0];
          const preview = img
            ? img.use_cleaned_as_primary && img.cleaned_url
              ? img.cleaned_url
              : img.original_url
            : null;
          return (
            <div key={p.id} className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <strong style={{ fontSize: '1.1rem' }}>{p.title_en || 'Untitled Draft'}</strong>
                <span className={`status-pill ${p.status}`}>{p.status}</span>
              </div>

              {preview && <img src={preview} alt={p.title_en || 'Product'} className="photo-frame" />}

              <div style={{ fontWeight: 700, fontSize: '1rem' }}>
                {p.price_inr != null ? `₹${p.price_inr}` : 'Price missing'} ·{' '}
                {p.quantity != null ? `${p.quantity} ${p.unit}` : 'Qty missing'}
              </div>

              {p.original_transcript && (
                <div style={{ fontSize: '0.9rem', color: '#4b554b' }}>
                  "{p.original_transcript}"
                </div>
              )}

              <div className="btn-row">
                <button type="button" className="btn btn-secondary" onClick={() => startEdit(p)}>
                  <Edit3 size={18} /> {t(lang, 'edit')}
                </button>
                <label className="btn btn-secondary" style={{ cursor: 'pointer' }}>
                  <ImageIcon size={18} /> Photo
                  <input
                    type="file"
                    accept="image/*"
                    hidden
                    onChange={(e) => void handleReplaceImage(p.id, e.target.files?.[0])}
                  />
                </label>
              </div>

              <div className="btn-row">
                {p.status === 'draft' && (
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={async () => {
                      try {
                        await api.publishProduct(p.id);
                        void voiceEngine.speakPrompt('msg_product_published', lang);
                        await load();
                      } catch (err) {
                        setErrorMsg(err instanceof ApiError ? err.message : 'Cannot publish.');
                      }
                    }}
                  >
                    <CheckCircle2 size={18} /> {t(lang, 'confirm_publish')}
                  </button>
                )}

                {p.status === 'published' && (
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={async () => {
                      await api.markSoldOut(p.id);
                      await load();
                    }}
                  >
                    {t(lang, 'mark_sold_out')}
                  </button>
                )}

                <button
                  type="button"
                  className="btn btn-danger"
                  onClick={async () => {
                    if (confirmDeleteId !== p.id) {
                      setConfirmDeleteId(p.id);
                      return;
                    }
                    await api.deleteProduct(p.id);
                    setConfirmDeleteId(null);
                    await load();
                  }}
                >
                  <Trash2 size={18} />{' '}
                  {confirmDeleteId === p.id ? t(lang, 'confirm_delete') : t(lang, 'delete')}
                </button>
              </div>
            </div>
          );
        })
      )}
    </div>
  );
}
