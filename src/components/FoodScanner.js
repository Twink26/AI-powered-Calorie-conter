import { useEffect, useRef, useState } from 'react';
import { analyzeFood } from '../api';
import { resizeImage } from '../imageUtils';
import { MEAL_TYPES, num, round1, uid } from '../store';
import { getPasscode } from '../sync/useSync';
import Icon from './Icon';

export function mealTypeForNow() {
  const h = new Date().getHours();
  if (h < 11) return 'Breakfast';
  if (h < 16) return 'Lunch';
  if (h < 19) return 'Snack';
  return 'Dinner';
}

const PORTIONS = [0.5, 1, 1.5, 2];

export default function FoodScanner({ data, setData, date, onClose }) {
  const cameraRef = useRef(null);
  const galleryRef = useRef(null);
  const [photo, setPhoto] = useState(null);
  const [description, setDescription] = useState('');
  const [mealType, setMealType] = useState(mealTypeForNow());
  const [status, setStatus] = useState('idle'); // idle | loading | done | error
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);
  const [items, setItems] = useState([]);
  const [portion, setPortion] = useState(1);
  const [aiReady, setAiReady] = useState(null);

  useEffect(() => {
    let alive = true;
    fetch('/api/health')
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => alive && setAiReady(j ? (j.ai ? 'yes' : 'no-key') : 'no-server'))
      .catch(() => alive && setAiReady('no-server'));
    return () => {
      alive = false;
    };
  }, []);

  const pick = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      setError('');
      setPhoto(await resizeImage(file));
      setStatus('idle');
      setResult(null);
    } catch (err) {
      setError(err.message);
    }
  };

  const analyze = async () => {
    setStatus('loading');
    setError('');
    try {
      const res = await analyzeFood({ image: photo?.base64, mediaType: photo?.mediaType, description });
      setResult(res);
      setItems(res.items.map((i) => ({ ...i, id: uid() })));
      setPortion(1);
      setStatus('done');
    } catch (err) {
      setError(err.message);
      setStatus('error');
    }
  };

  const updateItem = (id, patch) => setItems((list) => list.map((i) => (i.id === id ? { ...i, ...patch } : i)));
  const scaled = (v) => round1(num(v) * portion);
  const totals = items.reduce(
    (t, i) => ({
      calories: t.calories + scaled(i.calories),
      protein: t.protein + scaled(i.protein),
      carbs: t.carbs + scaled(i.carbs),
      fat: t.fat + scaled(i.fat),
    }),
    { calories: 0, protein: 0, carbs: 0, fat: 0 }
  );

  const addToLog = () => {
    const entries = items
      .filter((i) => i.name.trim())
      .map((i) => ({
        id: uid(),
        date,
        type: mealType,
        name: i.portion ? `${i.name.trim()} (${portion !== 1 ? `${portion}× ` : ''}${i.portion})` : i.name.trim(),
        calories: Math.round(scaled(i.calories)),
        protein: scaled(i.protein),
        carbs: scaled(i.carbs),
        fat: scaled(i.fat),
        source: 'ai',
      }));
    setData((d) => ({ ...d, meals: [...d.meals, ...entries] }));
    onClose(entries.length);
  };

  return (
    <div className="sheet-backdrop" onClick={() => onClose(0)}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label="AI food scanner" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-head">
          <div>
            <h2>
              <Icon name="sparkles" size={20} /> AI calorie counter
            </h2>
            <p className="muted small">Snap your plate. AI estimates calories and macros.</p>
          </div>
          <button className="icon-btn" aria-label="Close" onClick={() => onClose(0)}>
            <Icon name="x" />
          </button>
        </div>

        {aiReady && !getPasscode() && (
          <p className="notice warn">
            <Icon name="lock" size={18} />
            <span>Connect this device first in Settings → Sync. AI uses the same passcode.</span>
          </p>
        )}
        {aiReady === 'no-key' && (
          <p className="notice warn">
            <Icon name="alert" size={18} />
            <span>
              AI isn't set up yet: add your <code>ANTHROPIC_API_KEY</code> to the <code>.env</code> file and restart the server.
            </span>
          </p>
        )}
        {aiReady === 'no-server' && (
          <p className="notice warn">
            <Icon name="alert" size={18} />
            <span>
              The app server isn't running, so AI can't be reached. Start it with <code>npm run server</code>.
            </span>
          </p>
        )}

        {status !== 'done' && (
          <>
            <div className="scan-buttons">
              <button className="scan-tile primary" onClick={() => cameraRef.current?.click()}>
                <Icon name="camera" size={28} />
                Take photo
              </button>
              <button className="scan-tile" onClick={() => galleryRef.current?.click()}>
                <Icon name="image" size={28} />
                From gallery
              </button>
              <input ref={cameraRef} type="file" accept="image/*" capture="environment" hidden onChange={pick} />
              <input ref={galleryRef} type="file" accept="image/*" hidden onChange={pick} />
            </div>
            {photo && (
              <div className="scan-preview">
                <img src={photo.dataUrl} alt="Your meal" />
                <button className="icon-btn" aria-label="Remove photo" onClick={() => setPhoto(null)}>
                  <Icon name="x" />
                </button>
              </div>
            )}
            <label>
              {photo ? 'Add details (optional)' : 'Or describe what you ate'}
              <textarea
                rows={2}
                maxLength={1000}
                placeholder="e.g. 2 rotis, 1 bowl dal, cooked in ghee"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </label>
            <button
              className="btn big"
              disabled={status === 'loading' || (!photo && !description.trim())}
              onClick={analyze}
            >
              {status === 'loading' ? (
                <>
                  <span className="spinner" aria-hidden="true" /> Analyzing… (5–20 s)
                </>
              ) : (
                <>
                  <Icon name="sparkles" size={18} /> Estimate calories
                </>
              )}
            </button>
          </>
        )}

        {error && <p className="notice error">{error}</p>}

        {status === 'done' && result && !result.isFood && (
          <>
            <p className="notice warn">I couldn't find any food in this photo. Try another photo or describe the meal.</p>
            <button className="btn ghost" onClick={() => setStatus('idle')}>
              Try again
            </button>
          </>
        )}

        {status === 'done' && result?.isFood && (
          <div className="scan-result">
            <div className="row wrap between">
              <span className={`confidence ${result.confidence}`}>
                <span className="conf-bars" aria-hidden="true">
                  <i className="on" />
                  <i className={result.confidence !== 'low' ? 'on' : ''} />
                  <i className={result.confidence === 'high' ? 'on' : ''} />
                </span>
                {result.confidence} confidence
              </span>
              <button className="btn small ghost" onClick={() => setStatus('idle')}>
                <Icon name="refresh" size={14} /> Redo
              </button>
            </div>
            {result.notes && <p className="muted small">{result.notes}</p>}
            <p className="muted small">These are estimates. Check the numbers and fix anything that looks off.</p>

            <div className="portion">
              <span className="small muted">Portion</span>
              <div className="segmented" role="group" aria-label="Portion size">
                {PORTIONS.map((p) => (
                  <button key={p} className={portion === p ? 'active' : ''} onClick={() => setPortion(p)}>
                    {p}×
                  </button>
                ))}
              </div>
            </div>

            <ul className="scan-items">
              {items.map((i) => (
                <li key={i.id}>
                  <div className="row">
                    <input
                      className="grow"
                      aria-label="Food name"
                      value={i.name}
                      onChange={(e) => updateItem(i.id, { name: e.target.value })}
                    />
                    <button
                      className="icon-btn danger"
                      aria-label={`Remove ${i.name}`}
                      onClick={() => setItems((l) => l.filter((x) => x.id !== i.id))}
                    >
                      <Icon name="x" size={18} />
                    </button>
                  </div>
                  {i.portion && <div className="muted small">{i.portion}</div>}
                  <div className="macro-inputs">
                    {[
                      ['calories', 'kcal'],
                      ['protein', 'protein g'],
                      ['carbs', 'carbs g'],
                      ['fat', 'fat g'],
                    ].map(([k, label]) => (
                      <label key={k}>
                        {label}
                        <input
                          type="number"
                          inputMode="decimal"
                          min="0"
                          step="any"
                          value={i[k]}
                          onChange={(e) => updateItem(i.id, { [k]: e.target.value })}
                        />
                      </label>
                    ))}
                  </div>
                </li>
              ))}
            </ul>

            <div className="scan-total">
              <strong>{Math.round(totals.calories)} kcal</strong>
              <span>P {round1(totals.protein)} g</span>
              <span>C {round1(totals.carbs)} g</span>
              <span>F {round1(totals.fat)} g</span>
            </div>

            <div className="row">
              <select aria-label="Meal" value={mealType} onChange={(e) => setMealType(e.target.value)}>
                {MEAL_TYPES.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
              <button className="btn big grow" disabled={!items.length} onClick={addToLog}>
                Add to {mealType}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
