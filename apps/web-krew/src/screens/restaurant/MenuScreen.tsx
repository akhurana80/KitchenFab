import { useState, useEffect } from 'react';
import { api } from '../../api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../components/Toast';
import { TableSkeleton } from '../../components/Skeleton';
import { fmt } from '../../utils/format';

type MenuItem = {
  id: string;
  name: string;
  description: string | null;
  price_paise: number;
  is_veg: boolean | null;
  is_available: boolean;
  cuisine_type?: string | null;
  photo_url?: string | null;
};

type Restaurant = {
  id: string;
  name: string;
  approval_status: string;
  onboarding_status: string;
  is_active: boolean;
};

type VegFilter = 'all' | 'veg' | 'nonveg';
type AvailFilter = 'all' | 'available' | 'unavailable';

type FormState = {
  name: string;
  price: string;
  description: string;
  cuisineType: string;
  isVeg: boolean | null;
  isAvailable: boolean;
};

const EMPTY_FORM: FormState = {
  name: '',
  price: '',
  description: '',
  cuisineType: '',
  isVeg: null,
  isAvailable: true,
};

export default function MenuScreen() {
  const { token } = useAuth();
  const { show } = useToast();

  const [restaurant, setRestaurant] = useState<Restaurant | null>(null);
  const [items, setItems] = useState<MenuItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [restaurantLoading, setRestaurantLoading] = useState(true);
  const [noRestaurant, setNoRestaurant] = useState(false);

  const [vegFilter, setVegFilter] = useState<VegFilter>('all');
  const [availFilter, setAvailFilter] = useState<AvailFilter>('all');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<MenuItem | null>(null);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  const [togglingId, setTogglingId] = useState<string | null>(null);

  // ── Load restaurant first, then menu ──────────────────────────────────────
  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    setRestaurantLoading(true);
    setLoading(true);

    api.myRestaurants(token)
      .then(restaurants => {
        if (cancelled) return;
        if (!restaurants || restaurants.length === 0) {
          setNoRestaurant(true);
          setRestaurantLoading(false);
          setLoading(false);
          return;
        }
        const r = restaurants[0];
        setRestaurant(r);
        setRestaurantLoading(false);
        return api.getRestaurantMenu(token, r.id).then(menu => {
          if (cancelled) return;
          setItems(menu ?? []);
          setLoading(false);
        });
      })
      .catch(e => {
        if (cancelled) return;
        show(e instanceof Error ? e.message : 'Failed to load restaurant', 'error');
        setRestaurantLoading(false);
        setLoading(false);
      });

    return () => { cancelled = true; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  // ── Filtered items ─────────────────────────────────────────────────────────
  const filtered = items.filter(item => {
    if (vegFilter === 'veg'    && item.is_veg !== true)  return false;
    if (vegFilter === 'nonveg' && item.is_veg !== false) return false;
    if (availFilter === 'available'   && !item.is_available) return false;
    if (availFilter === 'unavailable' &&  item.is_available) return false;
    return true;
  });

  // ── Toggle availability (optimistic) ──────────────────────────────────────
  async function toggleAvailability(item: MenuItem) {
    if (!token || togglingId) return;
    setTogglingId(item.id);
    const newValue = !item.is_available;
    setItems(prev => prev.map(i => i.id === item.id ? { ...i, is_available: newValue } : i));
    try {
      await api.updateMenuItem(token, item.id, { isAvailable: newValue });
    } catch (e) {
      setItems(prev => prev.map(i => i.id === item.id ? { ...i, is_available: item.is_available } : i));
      show(e instanceof Error ? e.message : 'Failed to update item', 'error');
    } finally {
      setTogglingId(null);
    }
  }

  // ── Modal helpers ──────────────────────────────────────────────────────────
  function openAdd() {
    setEditingItem(null);
    setForm(EMPTY_FORM);
    setModalOpen(true);
  }

  function openEdit(item: MenuItem) {
    setEditingItem(item);
    setForm({
      name: item.name,
      price: String(Math.round(item.price_paise / 100)),
      description: item.description ?? '',
      cuisineType: item.cuisine_type ?? '',
      isVeg: item.is_veg,
      isAvailable: item.is_available,
    });
    setModalOpen(true);
  }

  function closeModal() {
    setModalOpen(false);
    setEditingItem(null);
    setForm(EMPTY_FORM);
  }

  // ── Save (create or update) ────────────────────────────────────────────────
  async function handleSave() {
    if (!token || !restaurant) return;
    if (!form.name.trim()) { show('Name is required', 'error'); return; }
    const priceRupees = parseFloat(form.price);
    if (!form.price || isNaN(priceRupees) || priceRupees <= 0) {
      show('Enter a valid price', 'error');
      return;
    }
    const pricePaise = Math.round(priceRupees * 100);

    setSaving(true);
    try {
      if (editingItem) {
        await api.updateMenuItem(token, editingItem.id, {
          name: form.name.trim(),
          pricePaise,
          description: form.description.trim() || undefined,
          cuisineType: form.cuisineType.trim() || undefined,
          isVeg: form.isVeg ?? undefined,
          isAvailable: form.isAvailable,
        });
        setItems(prev => prev.map(i =>
          i.id === editingItem.id
            ? {
                ...i,
                name: form.name.trim(),
                price_paise: pricePaise,
                description: form.description.trim() || null,
                cuisine_type: form.cuisineType.trim() || null,
                is_veg: form.isVeg,
                is_available: form.isAvailable,
              }
            : i
        ));
        show('Item updated', 'success');
      } else {
        await api.createMenuItem(token, restaurant.id, {
          name: form.name.trim(),
          pricePaise,
          description: form.description.trim() || undefined,
          cuisineType: form.cuisineType.trim() || undefined,
          isVeg: form.isVeg ?? undefined,
        });
        // Re-fetch to get the real item with server-assigned id
        const freshMenu = await api.getRestaurantMenu(token, restaurant.id);
        setItems(freshMenu ?? []);
        show('Item added', 'success');
      }
      closeModal();
    } catch (e) {
      show(e instanceof Error ? e.message : 'Failed to save item', 'error');
    } finally {
      setSaving(false);
    }
  }

  // ── Delete ─────────────────────────────────────────────────────────────────
  async function handleDelete(item: MenuItem) {
    if (!token) return;
    const confirmed = window.confirm(`Delete "${item.name}"? This cannot be undone.`);
    if (!confirmed) return;
    try {
      await api.deleteMenuItem(token, item.id);
      setItems(prev => prev.filter(i => i.id !== item.id));
      show('Item deleted', 'success');
    } catch (e) {
      show(e instanceof Error ? e.message : 'Failed to delete item', 'error');
    }
  }

  const SAMPLE_ITEMS = [
    { name: 'Paneer Butter Masala', pricePaise: 28000, isVeg: true,  cuisineType: 'North Indian', description: 'Creamy tomato-based paneer curry' },
    { name: 'Chicken Biryani',      pricePaise: 35000, isVeg: false, cuisineType: 'Mughlai',      description: 'Aromatic basmati rice with spiced chicken' },
    { name: 'Masala Dosa',          pricePaise: 18000, isVeg: true,  cuisineType: 'South Indian', description: 'Crispy crepe with spiced potato filling' },
  ];

  // ── Import sample items ────────────────────────────────────────────────────
  async function handleImport() {
    if (!token || !restaurant) return;
    try {
      await api.importMenuItems(token, restaurant.id, SAMPLE_ITEMS);
      const freshMenu = await api.getRestaurantMenu(token, restaurant.id);
      setItems(freshMenu ?? []);
      show('Sample items imported', 'success');
    } catch (e) {
      show(e instanceof Error ? e.message : 'Import failed', 'error');
    }
  }

  function clearFilters() {
    setVegFilter('all');
    setAvailFilter('all');
  }

  // ── No restaurant ──────────────────────────────────────────────────────────
  if (!restaurantLoading && noRestaurant) {
    return (
      <div className="flex flex-col items-center justify-center h-full min-h-[60vh] gap-4 text-center p-8">
        <div className="text-5xl">🏪</div>
        <h2 className="text-xl font-bold text-text">No restaurant found</h2>
        <p className="text-sub text-sm max-w-xs">
          You don't have a restaurant profile yet. Complete onboarding to get started.
        </p>
      </div>
    );
  }

  // ── Loading skeleton ───────────────────────────────────────────────────────
  if (restaurantLoading || loading) {
    return (
      <div className="p-6 space-y-6">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="h-7 w-48 animate-pulse bg-card rounded-lg" />
            <div className="h-6 w-14 animate-pulse bg-card rounded-full" />
          </div>
          <div className="flex gap-2">
            <div className="h-9 w-24 animate-pulse bg-card rounded-xl" />
            <div className="h-9 w-28 animate-pulse bg-card rounded-xl" />
          </div>
        </div>
        <div className="flex gap-2">
          {[90, 68, 88, 80, 100, 88].map((w, i) => (
            <div key={i} className={`h-8 w-${w} animate-pulse bg-card rounded-full`} style={{ width: w }} />
          ))}
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <TableSkeleton rows={4} cols={1} />
          <TableSkeleton rows={4} cols={1} />
        </div>
      </div>
    );
  }

  const filtersActive = vegFilter !== 'all' || availFilter !== 'all';

  // ── Main render ────────────────────────────────────────────────────────────
  return (
    <div className="p-6 space-y-5 min-h-full">

      {/* ── Header ── */}
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div className="flex items-center gap-3 min-w-0">
          <h1 className="text-xl font-black text-text tracking-tight truncate">
            {restaurant?.name ?? 'Menu'}
          </h1>
          <span className="flex-shrink-0 bg-warning/15 text-warning text-xs font-bold px-2.5 py-1 rounded-full">
            {items.length} item{items.length !== 1 ? 's' : ''}
          </span>
        </div>
        <div className="flex items-center gap-2 flex-shrink-0">
          <button
            onClick={handleImport}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-sm font-semibold text-sub border border-border hover:border-muted hover:text-text transition-all"
          >
            <span className="text-sm">📍</span>
            <span>Import</span>
          </button>
          <button
            onClick={openAdd}
            className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-bold text-white bg-primary hover:bg-primary/90 active:scale-95 transition-all"
          >
            <span className="text-base leading-none font-black">+</span>
            <span>Add Item</span>
          </button>
        </div>
      </div>

      {/* ── Filter row ── */}
      <div className="flex items-center gap-2 flex-wrap">
        {/* Veg type chips */}
        {(
          [
            { key: 'all',    label: 'All'     },
            { key: 'veg',    label: 'Veg'     },
            { key: 'nonveg', label: 'Non-Veg' },
          ] as { key: VegFilter; label: string }[]
        ).map(f => (
          <button
            key={f.key}
            onClick={() => setVegFilter(f.key)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-sm font-semibold border transition-all ${
              vegFilter === f.key
                ? f.key === 'veg'
                  ? 'bg-success/15 text-success border-success/40'
                  : f.key === 'nonveg'
                  ? 'bg-primary/15 text-primary border-primary/40'
                  : 'bg-warning/15 text-warning border-warning/40'
                : 'border-border text-sub hover:border-muted hover:text-text'
            }`}
          >
            {f.key === 'veg' && (
              <span className="inline-block w-2 h-2 rounded-full bg-success flex-shrink-0" />
            )}
            {f.key === 'nonveg' && (
              <span className="inline-block w-2 h-2 rounded-full bg-primary flex-shrink-0" />
            )}
            {f.label}
          </button>
        ))}

        <div className="w-px h-5 bg-border mx-0.5" />

        {/* Availability chips */}
        {(
          [
            { key: 'all',         label: 'All'         },
            { key: 'available',   label: 'Available'   },
            { key: 'unavailable', label: 'Unavailable' },
          ] as { key: AvailFilter; label: string }[]
        ).map(f => (
          <button
            key={f.key}
            onClick={() => setAvailFilter(f.key)}
            className={`px-3 py-1.5 rounded-full text-sm font-semibold border transition-all ${
              availFilter === f.key
                ? 'bg-info/15 text-info border-info/40'
                : 'border-border text-sub hover:border-muted hover:text-text'
            }`}
          >
            {f.label}
          </button>
        ))}

        {filtersActive && (
          <button
            onClick={clearFilters}
            className="px-2 py-1.5 text-xs text-muted hover:text-sub transition-colors"
          >
            Clear
          </button>
        )}
      </div>

      {/* ── Empty state: no items at all ── */}
      {items.length === 0 && (
        <div className="flex flex-col items-center justify-center py-24 gap-4 text-center">
          <div className="text-5xl select-none">🍽️</div>
          <div>
            <h3 className="text-lg font-bold text-text mb-1">No menu items yet</h3>
            <p className="text-sub text-sm">Add your first item to start accepting orders.</p>
          </div>
          <button
            onClick={openAdd}
            className="px-5 py-2.5 rounded-xl text-sm font-bold text-white bg-primary hover:bg-primary/90 active:scale-95 transition-all"
          >
            + Add First Item
          </button>
        </div>
      )}

      {/* ── Empty state: filters active but no match ── */}
      {items.length > 0 && filtered.length === 0 && (
        <div className="flex flex-col items-center justify-center py-16 gap-3 text-center">
          <div className="text-4xl select-none">🔍</div>
          <p className="text-sub text-sm">No items match the current filters.</p>
          <button
            onClick={clearFilters}
            className="text-sm text-info hover:underline transition-colors"
          >
            Clear filters
          </button>
        </div>
      )}

      {/* ── Menu grid ── */}
      {filtered.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filtered.map(item => (
            <MenuItemCard
              key={item.id}
              item={item}
              toggling={togglingId === item.id}
              onToggle={() => toggleAvailability(item)}
              onEdit={() => openEdit(item)}
              onDelete={() => handleDelete(item)}
            />
          ))}
        </div>
      )}

      {/* ── Add / Edit Modal ── */}
      {modalOpen && (
        <ItemModal
          editing={editingItem}
          form={form}
          saving={saving}
          onChange={setForm}
          onSave={handleSave}
          onClose={closeModal}
        />
      )}
    </div>
  );
}

// ─── Menu Item Card ────────────────────────────────────────────────────────────

type CardProps = {
  item: MenuItem;
  toggling: boolean;
  onToggle: () => void;
  onEdit: () => void;
  onDelete: () => void;
};

function VegDot({ isVeg }: { isVeg: boolean | null }) {
  if (isVeg === true) {
    return (
      <span
        title="Veg"
        className="inline-flex items-center justify-center w-4 h-4 rounded border-2 border-success flex-shrink-0"
      >
        <span className="w-1.5 h-1.5 rounded-full bg-success block" />
      </span>
    );
  }
  if (isVeg === false) {
    return (
      <span
        title="Non-Veg"
        className="inline-flex items-center justify-center w-4 h-4 rounded border-2 border-primary flex-shrink-0"
      >
        <span className="w-1.5 h-1.5 rounded-full bg-primary block" />
      </span>
    );
  }
  return (
    <span
      title="Type not specified"
      className="inline-flex items-center justify-center w-4 h-4 rounded border-2 border-border flex-shrink-0"
    >
      <span className="w-1.5 h-1.5 rounded-full bg-muted block" />
    </span>
  );
}

function ToggleSwitch({ on, disabled, onToggle, label }: {
  on: boolean;
  disabled?: boolean;
  onToggle: () => void;
  label: string;
}) {
  return (
    <button
      onClick={onToggle}
      disabled={disabled}
      aria-label={label}
      type="button"
      className={`relative inline-flex h-6 w-11 flex-shrink-0 items-center rounded-full transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-info/60 disabled:opacity-50 ${
        on ? 'bg-success' : 'bg-border'
      }`}
    >
      <span
        className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
          on ? 'translate-x-6' : 'translate-x-1'
        }`}
      />
    </button>
  );
}

function MenuItemCard({ item, toggling, onToggle, onEdit, onDelete }: CardProps) {
  return (
    <div className="relative bg-surface border border-border rounded-2xl p-4 transition-all hover:border-muted group">
      {/* Hover action buttons — revealed via group-hover */}
      <div className="absolute top-3 right-3 flex gap-1.5 opacity-0 group-hover:opacity-100 transition-opacity z-10">
        <button
          onClick={e => { e.stopPropagation(); onEdit(); }}
          className="flex items-center gap-1 px-2.5 py-1.5 bg-info/15 text-info text-xs font-semibold rounded-lg hover:bg-info/30 transition-all"
        >
          <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M16.862 4.487a2.1 2.1 0 1 1 2.97 2.97L7.5 19.79l-4 1 1-4 12.362-12.303z" />
          </svg>
          Edit
        </button>
        <button
          onClick={e => { e.stopPropagation(); onDelete(); }}
          className="flex items-center gap-1 px-2.5 py-1.5 bg-primary/15 text-primary text-xs font-semibold rounded-lg hover:bg-primary/30 transition-all"
        >
          <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
          </svg>
          Delete
        </button>
      </div>

      {/* Top row: veg dot + name + price */}
      <div className="flex items-start justify-between gap-3 mb-2 pr-24">
        <div className="flex items-start gap-2 min-w-0">
          <div className="mt-0.5">
            <VegDot isVeg={item.is_veg} />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-bold text-text leading-snug truncate">{item.name}</p>
            {item.cuisine_type && (
              <span className="inline-block mt-1 bg-card text-sub text-xs font-medium px-2 py-0.5 rounded-full">
                {item.cuisine_type}
              </span>
            )}
          </div>
        </div>
        <p className="flex-shrink-0 text-sm font-black text-warning">{fmt(item.price_paise)}</p>
      </div>

      {/* Description */}
      {item.description && (
        <p className="text-xs text-sub leading-relaxed mb-2 line-clamp-2">
          {item.description}
        </p>
      )}

      {/* Bottom row: availability label + toggle */}
      <div className="flex items-center justify-between mt-3 pt-3 border-t border-border">
        <span className={`text-xs font-semibold ${item.is_available ? 'text-success' : 'text-muted'}`}>
          {item.is_available ? 'Available' : 'Unavailable'}
        </span>
        <ToggleSwitch
          on={item.is_available}
          disabled={toggling}
          onToggle={onToggle}
          label={item.is_available ? 'Mark unavailable' : 'Mark available'}
        />
      </div>
    </div>
  );
}

// ─── Item Modal ────────────────────────────────────────────────────────────────

type ModalProps = {
  editing: MenuItem | null;
  form: FormState;
  saving: boolean;
  onChange: (f: FormState) => void;
  onSave: () => void;
  onClose: () => void;
};

function ItemModal({ editing, form, saving, onChange, onSave, onClose }: ModalProps) {
  function set<K extends keyof FormState>(key: K, val: FormState[K]) {
    onChange({ ...form, [key]: val });
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    if (e.key === 'Escape') onClose();
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={editing ? 'Edit menu item' : 'Add menu item'}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm"
      onKeyDown={handleKeyDown}
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="bg-surface border border-border rounded-2xl w-full max-w-md shadow-2xl flex flex-col max-h-[90vh]">

        {/* Modal header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-border flex-shrink-0">
          <h2 className="text-base font-black text-text">
            {editing ? 'Edit Item' : 'Add Item'}
          </h2>
          <button
            onClick={onClose}
            aria-label="Close"
            className="w-8 h-8 flex items-center justify-center rounded-lg text-muted hover:text-sub hover:bg-card text-xl leading-none transition-all"
          >
            ×
          </button>
        </div>

        {/* Modal body (scrollable) */}
        <div className="px-6 py-5 space-y-4 overflow-y-auto flex-1">

          {/* Name */}
          <div>
            <label className="block text-xs font-semibold text-sub uppercase tracking-wider mb-1.5">
              Name <span className="text-primary">*</span>
            </label>
            <input
              type="text"
              value={form.name}
              onChange={e => set('name', e.target.value)}
              placeholder="e.g. Paneer Butter Masala"
              autoFocus
              className="w-full bg-card border border-border rounded-xl px-4 py-2.5 text-sm text-text placeholder-muted focus:border-info focus:outline-none transition-colors"
            />
          </div>

          {/* Price in ₹ */}
          <div>
            <label className="block text-xs font-semibold text-sub uppercase tracking-wider mb-1.5">
              Price in ₹ <span className="text-primary">*</span>
            </label>
            <div className="relative">
              <span className="absolute left-4 top-1/2 -translate-y-1/2 text-sm font-bold text-sub pointer-events-none">
                ₹
              </span>
              <input
                type="number"
                min="1"
                step="1"
                value={form.price}
                onChange={e => set('price', e.target.value)}
                placeholder="0"
                className="w-full bg-card border border-border rounded-xl pl-8 pr-4 py-2.5 text-sm text-text placeholder-muted focus:border-info focus:outline-none transition-colors"
              />
            </div>
          </div>

          {/* Description */}
          <div>
            <label className="block text-xs font-semibold text-sub uppercase tracking-wider mb-1.5">
              Description
            </label>
            <textarea
              value={form.description}
              onChange={e => set('description', e.target.value)}
              placeholder="Short description of the dish…"
              rows={2}
              className="w-full bg-card border border-border rounded-xl px-4 py-2.5 text-sm text-text placeholder-muted focus:border-info focus:outline-none transition-colors resize-none"
            />
          </div>

          {/* Cuisine type */}
          <div>
            <label className="block text-xs font-semibold text-sub uppercase tracking-wider mb-1.5">
              Cuisine Type
            </label>
            <input
              type="text"
              value={form.cuisineType}
              onChange={e => set('cuisineType', e.target.value)}
              placeholder="e.g. North Indian, Chinese…"
              className="w-full bg-card border border-border rounded-xl px-4 py-2.5 text-sm text-text placeholder-muted focus:border-info focus:outline-none transition-colors"
            />
          </div>

          {/* Veg / Non-Veg toggle */}
          <div>
            <label className="block text-xs font-semibold text-sub uppercase tracking-wider mb-2">
              Type
            </label>
            <div className="flex gap-2">
              {(
                [
                  { val: true,  label: 'Veg',     colorActive: 'bg-success/15 border-success/40 text-success', dot: 'bg-success'  },
                  { val: false, label: 'Non-Veg',  colorActive: 'bg-primary/15 border-primary/40 text-primary', dot: 'bg-primary'  },
                  { val: null,  label: 'Unknown',  colorActive: 'bg-card border-border text-sub',                dot: 'bg-muted'   },
                ] as { val: boolean | null; label: string; colorActive: string; dot: string }[]
              ).map(opt => (
                <button
                  key={String(opt.val)}
                  type="button"
                  onClick={() => set('isVeg', opt.val)}
                  className={`flex items-center gap-1.5 flex-1 justify-center px-3 py-2 rounded-xl border text-xs font-semibold transition-all ${
                    form.isVeg === opt.val
                      ? opt.colorActive
                      : 'border-border text-muted hover:border-muted hover:text-sub'
                  }`}
                >
                  <span className={`w-2 h-2 rounded-full flex-shrink-0 ${opt.dot}`} />
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Available toggle */}
          <div className="flex items-center justify-between py-1">
            <div>
              <p className="text-sm font-semibold text-text">Available</p>
              <p className="text-xs text-sub">Item is visible and orderable</p>
            </div>
            <ToggleSwitch
              on={form.isAvailable}
              onToggle={() => set('isAvailable', !form.isAvailable)}
              label={form.isAvailable ? 'Mark unavailable' : 'Mark available'}
            />
          </div>
        </div>

        {/* Modal footer */}
        <div className="flex gap-3 px-6 py-4 border-t border-border flex-shrink-0">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="flex-1 py-2.5 rounded-xl text-sm font-semibold text-sub border border-border hover:border-muted hover:text-text transition-all disabled:opacity-40"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onSave}
            disabled={saving}
            className="flex-1 py-2.5 rounded-xl text-sm font-bold text-white bg-primary hover:bg-primary/90 active:scale-95 transition-all disabled:opacity-40 disabled:active:scale-100"
          >
            {saving ? 'Saving…' : 'Save'}
          </button>
        </div>
      </div>
    </div>
  );
}
