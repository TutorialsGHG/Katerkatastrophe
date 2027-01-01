import { useMemo, useState } from 'react';
import { alcoholGrams } from '../core/calc';
import { CATEGORY_LABELS } from '../core/catalog';
import { formatGrams, formatMl, makeId } from '../core/format';
import type { DrinkCategory, DrinkTemplate } from '../core/types';
import { IconClose, IconEdit, IconPlus, IconStar, IconTrash } from '../components/Icons';

interface DrinksViewProps {
  templates: DrinkTemplate[];
  withFoodDefault: boolean;
  onChangeWithFoodDefault: (v: boolean) => void;
  onAddDrink: (tpl: DrinkTemplate, withFood: boolean) => void;
  onSaveTemplate: (tpl: DrinkTemplate) => void;
  onDeleteTemplate: (id: string) => void;
  onToggleFavorite: (id: string) => void;
}

const FILTER_KEYS: Array<'favoriten' | DrinkCategory> = [
  'favoriten',
  'bier',
  'wein',
  'sekt',
  'mische',
  'kurze',
  'eigene',
];

export function DrinksView({
  templates,
  withFoodDefault,
  onChangeWithFoodDefault,
  onAddDrink,
  onSaveTemplate,
  onDeleteTemplate,
  onToggleFavorite,
}: DrinksViewProps) {
  const [filter, setFilter] = useState<'favoriten' | DrinkCategory>('favoriten');
  const [editing, setEditing] = useState<DrinkTemplate | null>(null);
  const [isNew, setIsNew] = useState(false);

  const visible = useMemo(() => {
    if (filter === 'favoriten') return templates.filter((t) => t.favorite);
    return templates.filter((t) => t.category === filter);
  }, [templates, filter]);

  const startNew = () => {
    setIsNew(true);
    setEditing({
      id: makeId(),
      name: '',
      category: filter === 'favoriten' ? 'eigene' : filter,
      volumeMl: 330,
      abvPercent: 5.0,
      source: 'Eigene Eingabe',
      favorite: true,
      isCustom: true,
    });
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing || !editing.name.trim()) return;
    onSaveTemplate({
      ...editing,
      name: editing.name.trim(),
      volumeMl: Math.max(1, Number(editing.volumeMl) || 1),
      abvPercent: Math.max(0, Math.min(100, Number(editing.abvPercent) || 0)),
      source: editing.source.trim() || 'Eigene Angabe',
    });
    setEditing(null);
  };

  return (
    <>
      <div>
        <div className="toggle-row" style={{ padding: 0 }}>
          <span className="small muted">Aufnahme</span>
          <div className="switch">
            <button
              type="button"
              className={!withFoodDefault ? 'active' : ''}
              onClick={() => onChangeWithFoodDefault(false)}
            >
              Ohne Essen
            </button>
            <button
              type="button"
              className={withFoodDefault ? 'active' : ''}
              onClick={() => onChangeWithFoodDefault(true)}
            >
              Mit Essen
            </button>
          </div>
        </div>
        <div className="small dim" style={{ marginTop: 4 }}>
          {withFoodDefault
            ? 'Mit Essen: Alkohol geht langsamer ins Blut (Höchstwert nach ca. 80 Min.).'
            : 'Ohne Essen: Alkohol geht schneller ins Blut (Höchstwert nach ca. 35 Min.).'}
        </div>
      </div>

      <div className="chip-row" role="tablist" aria-label="Kategorien">
        {FILTER_KEYS.map((key) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={filter === key}
            className={`chip ${filter === key ? 'active' : ''}`}
            onClick={() => setFilter(key)}
          >
            {CATEGORY_LABELS[key]}
          </button>
        ))}
      </div>

      <section className="panel">
        <div className="toggle-row" style={{ padding: '0 0 12px' }}>
          <h2 className="section-title" style={{ margin: 0 }}>
            {CATEGORY_LABELS[filter]}
          </h2>
          <button type="button" className="btn btn-ghost btn-sm" onClick={startNew}>
            <IconPlus size={16} />
            Neu
          </button>
        </div>

        {visible.length === 0 ? (
          <p className="small muted" style={{ margin: '8px 0' }}>
            Noch keine Einträge in dieser Kategorie.
          </p>
        ) : (
          <div className="drink-grid">
            {visible.map((t) => (
              <button
                key={t.id}
                type="button"
                className="drink-tile"
                onClick={() => onAddDrink(t, withFoodDefault)}
              >
                <div className="drink-tile-name">{t.name}</div>
                <div className="drink-tile-meta">
                  {formatMl(t.volumeMl)} · {t.abvPercent.toFixed(1).replace('.', ',')} % ·{' '}
                  {formatGrams(alcoholGrams(t.volumeMl, t.abvPercent))}
                </div>
              </button>
            ))}
          </div>
        )}
      </section>

      {/* Sources & editing list */}
      {visible.length > 0 && (
        <section className="panel">
          <h2 className="section-title">Quellen & bearbeiten</h2>
          <div className="list">
            {visible.map((t) => (
              <div key={t.id} className="list-row">
                <div className="list-row-main">
                  <div className="list-row-title">{t.name}</div>
                  <div className="list-row-source">{t.source}</div>
                </div>
                <div className="list-row-actions">
                  <button
                    type="button"
                    className={`icon-btn ${t.favorite ? 'active' : ''}`}
                    aria-label="Favorit umschalten"
                    onClick={() => onToggleFavorite(t.id)}
                  >
                    <IconStar filled={t.favorite} size={18} />
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label="Bearbeiten"
                    onClick={() => {
                      setIsNew(false);
                      setEditing({ ...t });
                    }}
                  >
                    <IconEdit size={18} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {editing && (
        <div className="modal-backdrop" onClick={() => setEditing(null)}>
          <form
            className="modal-sheet"
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleSave}
          >
            <div className="modal-header">
              <h2 className="modal-title">
                {isNew ? 'Getränk anlegen' : 'Getränk bearbeiten'}
              </h2>
              <button
                type="button"
                className="icon-btn"
                aria-label="Schließen"
                onClick={() => setEditing(null)}
              >
                <IconClose size={20} />
              </button>
            </div>

            <div className="form-stack">
              <div className="field">
                <label htmlFor="tpl-name">Name</label>
                <input
                  id="tpl-name"
                  required
                  value={editing.name}
                  onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                  placeholder="z. B. Hubi Kräuter (2 cl)"
                />
              </div>

              <div className="form-grid">
                <div className="field">
                  <label htmlFor="tpl-vol">Menge (ml)</label>
                  <input
                    id="tpl-vol"
                    type="number"
                    min="1"
                    step="1"
                    required
                    value={editing.volumeMl}
                    onChange={(e) =>
                      setEditing({ ...editing, volumeMl: Number(e.target.value) })
                    }
                  />
                </div>
                <div className="field">
                  <label htmlFor="tpl-abv">Vol.-%</label>
                  <input
                    id="tpl-abv"
                    type="number"
                    min="0"
                    max="100"
                    step="0.1"
                    required
                    value={editing.abvPercent}
                    onChange={(e) =>
                      setEditing({ ...editing, abvPercent: Number(e.target.value) })
                    }
                  />
                </div>
              </div>

              <div className="field">
                <label htmlFor="tpl-cat">Kategorie</label>
                <select
                  id="tpl-cat"
                  value={editing.category}
                  onChange={(e) =>
                    setEditing({ ...editing, category: e.target.value as DrinkCategory })
                  }
                >
                  <option value="bier">Bier</option>
                  <option value="wein">Wein</option>
                  <option value="sekt">Sekt</option>
                  <option value="mische">Mischen</option>
                  <option value="kurze">Hubis / Kurze</option>
                  <option value="eigene">Eigene</option>
                </select>
              </div>

              <div className="field">
                <label htmlFor="tpl-src">Quelle / Notiz</label>
                <input
                  id="tpl-src"
                  value={editing.source}
                  onChange={(e) => setEditing({ ...editing, source: e.target.value })}
                  placeholder="Hersteller / Etikett"
                />
              </div>

              <div className="btn-row" style={{ marginTop: 4 }}>
                {!isNew ? (
                  <button
                    type="button"
                    className="btn btn-danger"
                    onClick={() => {
                      onDeleteTemplate(editing.id);
                      setEditing(null);
                    }}
                  >
                    <IconTrash size={16} />
                    Löschen
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => setEditing(null)}
                  >
                    Abbrechen
                  </button>
                )}
                <button type="submit" className="btn btn-primary">
                  Speichern
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </>
  );
}
