import { useState, useEffect, useMemo } from 'react';
import { api } from '../../api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../components/Toast';
import { TableSkeleton } from '../../components/Skeleton';
import ConfirmDialog from '../../components/ConfirmDialog';
import FoodImage from '../../components/FoodImage';
import { useFocusTrap } from '../../hooks/useFocusTrap';
import { fmt } from '../../utils/format';
import {
  Store, Search, UtensilsCrossed, Plus, Pencil, Trash, X, Download, Spinner,
} from '../../components/icons';

type Variant = { id: string; name: string; basePricePaise: number; isDefault: boolean; isAvailable: boolean; sortOrder: number };
type MenuOption = {
  id: string; name: string; priceDeltaPaise: number; isVeg: boolean | null;
  isMostOrdered: boolean; maxQty: number; sortOrder: number;
  pricesByVariant: Record<string, number>;
};
type OptionGroup = {
  id: string; name: string; minSelect: number; maxSelect: number;
  isRequired: boolean; sortOrder: number; options: MenuOption[];
};

type MenuItem = {
  id: string;
  name: string;
  description: string | null;
  price_paise: number;
  is_veg: boolean | null;
  is_available: boolean;
  cuisine_type?: string | null;
  photo_url?: string | null;
  variants?: Variant[];
  optionGroups?: OptionGroup[];
  dietary?: string[] | null;
  size_label?: string | null;
  crust?: string | null;
  style?: string | null;
  toppings?: string[] | null;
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
  photoUrl: string | null;
};

const EMPTY_FORM: FormState = {
  name: '',
  price: '',
  description: '',
  cuisineType: '',
  isVeg: null,
  isAvailable: true,
  photoUrl: null,
};

export default function MenuScreen() {
  const { token } = useAuth();
  const { show } = useToast();

  const [restaurant, setRestaurant] = useState<Restaurant | null>(null);
  const [items, setItems] = useState<MenuItem[]>([]);
  // Existing categories on this menu — power the autocomplete so restaurants
  // reuse the same names, keeping the OG app's menu sections tidy.
  const categories = useMemo(
    () => Array.from(new Set(items.map(i => i.cuisine_type).filter((c): c is string => !!c && c.trim().length > 0)))
      .sort((a, b) => a.localeCompare(b)),
    [items]
  );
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
  const [deleteTarget, setDeleteTarget] = useState<MenuItem | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [customizeId, setCustomizeId] = useState<string | null>(null);

  async function reloadMenu() {
    if (!token || !restaurant) return;
    const fresh = await api.getRestaurantMenu(token, restaurant.id);
    setItems((fresh as MenuItem[]) ?? []);
  }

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
      photoUrl: item.photo_url ?? null,
    });
    setModalOpen(true);
  }

  function closeModal() {
    setModalOpen(false);
    setEditingItem(null);
    setForm(EMPTY_FORM);
  }

  // ── Photo upload (Cloudflare R2 via the assets endpoint) ───────────────────
  function uploadMenuPhoto(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
      if (!token) { reject(new Error('Not authenticated')); return; }
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Could not read file'));
      reader.onload = async () => {
        try {
          const asset = await api.createAzureBlobAsset(
            token,
            `menu-${Date.now()}-${file.name}`,
            file.type,
            file.size,
            reader.result as string,
          ) as { url?: string };
          if (!asset.url) throw new Error('Upload failed');
          resolve(asset.url);
        } catch (e) {
          reject(e instanceof Error ? e : new Error('Upload failed'));
        }
      };
      reader.readAsDataURL(file);
    });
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
          photoUrl: form.photoUrl ?? undefined,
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
                photo_url: form.photoUrl,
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
          photoUrl: form.photoUrl ?? undefined,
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
    setDeleting(true);
    try {
      await api.deleteMenuItem(token, item.id);
      setItems(prev => prev.filter(i => i.id !== item.id));
      show('Item deleted', 'success');
      setDeleteTarget(null);
    } catch (e) {
      show(e instanceof Error ? e.message : 'Failed to delete item', 'error');
    } finally {
      setDeleting(false);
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
      <div className="flex flex-col items-center justify-center h-full min-h-[60vh] gap-4 text-center p-8 animate-page-in">
        <div className="icon-chip w-16 h-16 rounded-2xl bg-card text-muted">
          <Store size={30} />
        </div>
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
    <div className="p-6 space-y-5 min-h-full animate-page-in">

      {/* ── Header ── */}
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div className="flex items-center gap-3 min-w-0">
          <h1 className="text-xl font-black text-text tracking-tight truncate">
            {restaurant?.name ?? 'Menu'}
          </h1>
          <span className="badge-warning flex-shrink-0 tabular-nums">
            {items.length} item{items.length !== 1 ? 's' : ''}
          </span>
        </div>
        <div className="flex items-center gap-2 flex-shrink-0">
          <button onClick={handleImport} className="btn-secondary">
            <Download size={16} />
            <span>Import</span>
          </button>
          <button onClick={openAdd} className="btn-primary">
            <Plus size={16} />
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
        <div className="flex flex-col items-center justify-center py-24 gap-4 text-center animate-fade-in">
          <div className="icon-chip w-16 h-16 rounded-2xl bg-card text-muted">
            <UtensilsCrossed size={30} />
          </div>
          <div>
            <h3 className="text-lg font-bold text-text mb-1">No menu items yet</h3>
            <p className="text-sub text-sm">Add your first item to start accepting orders.</p>
          </div>
          <button onClick={openAdd} className="btn-primary">
            <Plus size={16} />
            Add First Item
          </button>
        </div>
      )}

      {/* ── Empty state: filters active but no match ── */}
      {items.length > 0 && filtered.length === 0 && (
        <div className="flex flex-col items-center justify-center py-16 gap-3 text-center animate-fade-in">
          <div className="icon-chip w-14 h-14 rounded-2xl bg-card text-muted">
            <Search size={26} />
          </div>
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
              onDelete={() => setDeleteTarget(item)}
              onCustomize={() => setCustomizeId(item.id)}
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
          onUploadPhoto={uploadMenuPhoto}
          onUploadError={(msg) => show(msg, 'error')}
          categories={categories}
        />
      )}

      {/* ── Delete confirm ── */}
      <ConfirmDialog
        open={!!deleteTarget}
        title="Delete item?"
        message={deleteTarget ? `Delete "${deleteTarget.name}"? This cannot be undone.` : ''}
        confirmLabel="Delete"
        variant="danger"
        icon={<Trash size={24} />}
        busy={deleting}
        onConfirm={() => deleteTarget && handleDelete(deleteTarget)}
        onCancel={() => setDeleteTarget(null)}
      />

      {/* ── Customization editor ── */}
      {customizeId && token && (
        <CustomizationModal
          item={items.find(i => i.id === customizeId) ?? null}
          token={token}
          onClose={() => setCustomizeId(null)}
          onChanged={reloadMenu}
          onError={(msg) => show(msg, 'error')}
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
  onCustomize: () => void;
};

function VegDot({ isVeg }: { isVeg: boolean | null }) {
  if (isVeg === true) {
    return (
      <span
        title="Veg"
        className="inline-flex items-center justify-center w-5 h-5 rounded-md border-2 border-success flex-shrink-0"
      >
        <span className="w-2 h-2 rounded-full bg-success block" />
      </span>
    );
  }
  if (isVeg === false) {
    return (
      <span
        title="Non-Veg"
        className="inline-flex items-center justify-center w-5 h-5 rounded-md border-2 border-primary flex-shrink-0"
      >
        <span className="w-2 h-2 rounded-full bg-primary block" />
      </span>
    );
  }
  return (
    <span
      title="Type not specified"
      className="inline-flex items-center justify-center w-5 h-5 rounded-md border-2 border-border flex-shrink-0"
    >
      <span className="w-2 h-2 rounded-full bg-muted block" />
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

function MenuItemCard({ item, toggling, onToggle, onEdit, onDelete, onCustomize }: CardProps) {
  const customCount = (item.variants?.length ?? 0) + (item.optionGroups?.length ?? 0);
  return (
    <div className="relative card card-hover p-4 group">
      {/* Hover action buttons — revealed via group-hover */}
      <div className="absolute top-3 right-3 flex gap-1.5 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity z-10">
        <button
          onClick={e => { e.stopPropagation(); onCustomize(); }}
          className="flex items-center gap-1 px-2.5 py-1.5 bg-success/15 text-success text-xs font-semibold rounded-lg hover:bg-success/30 transition-all"
        >
          <UtensilsCrossed size={12} />
          {customCount > 0 ? `Customize · ${customCount}` : 'Customize'}
        </button>
        <button
          onClick={e => { e.stopPropagation(); onEdit(); }}
          className="flex items-center gap-1 px-2.5 py-1.5 bg-info/15 text-info text-xs font-semibold rounded-lg hover:bg-info/30 transition-all"
        >
          <Pencil size={12} />
          Edit
        </button>
        <button
          onClick={e => { e.stopPropagation(); onDelete(); }}
          className="flex items-center gap-1 px-2.5 py-1.5 bg-primary/15 text-primary text-xs font-semibold rounded-lg hover:bg-primary/30 transition-all"
        >
          <Trash size={12} />
          Delete
        </button>
      </div>

      {/* Top row: photo + veg dot + name + price */}
      <div className="flex items-start justify-between gap-3 mb-2 pr-24">
        <div className="flex items-start gap-2.5 min-w-0">
          <FoodImage src={item.photo_url} alt={item.name} className="w-11 h-11 flex-shrink-0" />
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
        <p className="flex-shrink-0 text-sm font-black text-warning tabular-nums">{fmt(item.price_paise)}</p>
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
  onUploadPhoto: (file: File) => Promise<string>;
  onUploadError: (msg: string) => void;
  categories: string[];
};

function ItemModal({ editing, form, saving, onChange, onSave, onClose, onUploadPhoto, onUploadError, categories }: ModalProps) {
  const panelRef = useFocusTrap<HTMLDivElement>(true);
  const [uploading, setUploading] = useState(false);

  function set<K extends keyof FormState>(key: K, val: FormState[K]) {
    onChange({ ...form, [key]: val });
  }

  async function handlePhotoFile(file: File) {
    if (file.size > 5 * 1024 * 1024) {
      onUploadError('Photo must be under 5MB');
      return;
    }
    setUploading(true);
    try {
      const url = await onUploadPhoto(file);
      set('photoUrl', url);
    } catch (e) {
      onUploadError(e instanceof Error ? e.message : 'Photo upload failed. Try again.');
    } finally {
      setUploading(false);
    }
  }

  useEffect(() => {
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={editing ? 'Edit menu item' : 'Add menu item'}
      className="modal-overlay flex items-center justify-center p-4"
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div ref={panelRef} className="modal-panel w-full max-w-md flex flex-col max-h-[90vh]">

        {/* Modal header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-border flex-shrink-0">
          <h2 className="text-base font-black text-text">
            {editing ? 'Edit Item' : 'Add Item'}
          </h2>
          <button
            onClick={onClose}
            aria-label="Close"
            className="btn-ghost btn-sm !min-h-[32px] !px-2 rounded-lg"
          >
            <X size={18} />
          </button>
        </div>

        {/* Modal body (scrollable) */}
        <div className="px-6 py-5 space-y-4 overflow-y-auto flex-1">

          {/* Photo */}
          <div>
            <label className="block text-xs font-semibold text-sub uppercase tracking-wider mb-1.5">
              Item Photo
            </label>
            {form.photoUrl ? (
              <div className="relative w-full h-40 rounded-xl overflow-hidden bg-muted/20">
                <img src={form.photoUrl} alt="Menu item" className="w-full h-full object-cover" />
                <button
                  type="button"
                  onClick={() => set('photoUrl', null)}
                  aria-label="Remove photo"
                  className="absolute top-2 right-2 bg-black/60 text-white rounded-full p-1.5 hover:bg-black/80"
                >
                  <X size={14} />
                </button>
              </div>
            ) : (
              <label
                className={`flex flex-col items-center justify-center w-full h-32 border-2 border-dashed border-border rounded-xl cursor-pointer hover:bg-muted/10 transition-colors ${uploading ? 'opacity-50 pointer-events-none' : ''}`}
              >
                {uploading ? <Spinner size={20} /> : <span className="text-2xl mb-1">📷</span>}
                <span className="text-sm text-sub mt-1">
                  {uploading ? 'Uploading…' : 'Tap to add food photo'}
                </span>
                <span className="text-xs text-muted mt-0.5">JPG, PNG or WebP · max 5MB</span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="sr-only"
                  disabled={uploading}
                  onChange={e => {
                    const file = e.target.files?.[0];
                    if (file) void handlePhotoFile(file);
                    e.target.value = '';
                  }}
                />
              </label>
            )}
            <p className="text-xs text-muted mt-1.5">Good photos increase orders ~3x. Use natural light and a clean background.</p>
          </div>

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
              className="input"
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
                className="input !pl-8 tabular-nums"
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
              className="input resize-none"
            />
          </div>

          {/* Category — drives the menu sections customers see in the OG app */}
          <div>
            <label className="block text-xs font-semibold text-sub uppercase tracking-wider mb-1.5">
              Category
            </label>
            <input
              type="text"
              value={form.cuisineType}
              onChange={e => set('cuisineType', e.target.value)}
              placeholder="e.g. Starters, Main Course, Breads…"
              className="input"
              list="menu-categories"
            />
            <datalist id="menu-categories">
              {categories.map(c => <option key={c} value={c} />)}
            </datalist>
            <p className="text-xs text-muted mt-1">Customers see items grouped by this. Reuse the same name to keep sections tidy.</p>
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
          <button type="button" onClick={onClose} disabled={saving} className="btn-secondary flex-1">
            Cancel
          </button>
          <button type="button" onClick={onSave} disabled={saving} className="btn-primary flex-1">
            {saving ? (
              <>
                <Spinner size={16} />
                <span>Saving…</span>
              </>
            ) : 'Save'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Customization editor (variants, option groups, options, size prices) ───────

function rupeesToPaise(v: string): number | null {
  const n = parseFloat(v);
  if (isNaN(n) || n < 0) return null;
  return Math.round(n * 100);
}

function CustomizationModal({ item, token, onClose, onChanged, onError }: {
  item: MenuItem | null;
  token: string;
  onClose: () => void;
  onChanged: () => Promise<void>;
  onError: (msg: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  // add-variant form
  const [vName, setVName] = useState('');
  const [vPrice, setVPrice] = useState('');
  // add-group form
  const [gName, setGName] = useState('');
  const [gReq, setGReq] = useState(false);
  const [gMax, setGMax] = useState('1');
  // add-option forms keyed by groupId
  const [optDraft, setOptDraft] = useState<Record<string, { name: string; price: string; veg: boolean; most: boolean }>>({});
  const [attr, setAttr] = useState<{ dietary: string[]; size: string; crust: string; style: string; toppings: string }>({ dietary: [], size: '', crust: '', style: '', toppings: '' });

  useEffect(() => {
    setAttr({
      dietary: item?.dietary ?? [],
      size: item?.size_label ?? '',
      crust: item?.crust ?? '',
      style: item?.style ?? '',
      toppings: (item?.toppings ?? []).join(', '),
    });
  }, [item]);

  if (!item) return null;
  const DIETARY_TAGS = ['veg', 'jain', 'vegan', 'healthy', 'non_veg'];
  const variants = item.variants ?? [];
  const groups = [...(item.optionGroups ?? [])].sort((a, b) => a.sortOrder - b.sortOrder);

  async function run(fn: () => Promise<unknown>) {
    if (busy) return;
    setBusy(true);
    try { await fn(); await onChanged(); }
    catch (e) { onError(e instanceof Error ? e.message : 'Action failed'); }
    finally { setBusy(false); }
  }

  function draft(gid: string) {
    return optDraft[gid] ?? { name: '', price: '', veg: true, most: false };
  }
  function setDraft(gid: string, patch: Partial<{ name: string; price: string; veg: boolean; most: boolean }>) {
    setOptDraft(prev => ({ ...prev, [gid]: { ...draft(gid), ...patch } }));
  }

  return (
    <div role="dialog" aria-modal="true" className="modal-overlay flex items-center justify-center p-4" onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal-panel w-full max-w-lg flex flex-col max-h-[90vh]">
        <div className="flex items-center justify-between px-6 py-4 border-b border-border flex-shrink-0">
          <h2 className="text-base font-black text-text">Customize · {item.name}</h2>
          <button onClick={onClose} aria-label="Close" className="btn-ghost btn-sm !min-h-[32px] !px-2 rounded-lg"><X size={18} /></button>
        </div>

        <div className="px-6 py-5 space-y-6 overflow-y-auto flex-1">
          {/* Attributes (filters) */}
          <section>
            <h3 className="text-xs font-semibold text-sub uppercase tracking-wider mb-2">Attributes (for customer filters)</h3>
            <div className="flex flex-wrap gap-1.5 mb-2">
              {DIETARY_TAGS.map(t => {
                const on = attr.dietary.includes(t);
                return (
                  <button key={t} type="button" onClick={() => setAttr(a => ({ ...a, dietary: on ? a.dietary.filter(x => x !== t) : [...a.dietary, t] }))}
                    className={`px-2.5 py-1 rounded-full text-xs border ${on ? 'bg-success text-white border-success' : 'border-border text-sub'}`}>
                    {t === 'non_veg' ? 'Non-Veg' : t.charAt(0).toUpperCase() + t.slice(1)}
                  </button>
                );
              })}
            </div>
            <div className="grid grid-cols-2 gap-2 mb-2">
              <input className="input" placeholder="Size label (e.g. Medium)" value={attr.size} onChange={e => setAttr(a => ({ ...a, size: e.target.value }))} />
              <input className="input" placeholder="Crust (e.g. Pan)" value={attr.crust} onChange={e => setAttr(a => ({ ...a, crust: e.target.value }))} />
              <input className="input" placeholder="Style (e.g. Margherita)" value={attr.style} onChange={e => setAttr(a => ({ ...a, style: e.target.value }))} />
              <input className="input" placeholder="Toppings (comma separated)" value={attr.toppings} onChange={e => setAttr(a => ({ ...a, toppings: e.target.value }))} />
            </div>
            <button className="btn-secondary btn-sm" disabled={busy} onClick={() => run(() => api.setItemAttributes(token, item.id, {
              dietary: attr.dietary,
              sizeLabel: attr.size.trim() || null,
              crust: attr.crust.trim() || null,
              style: attr.style.trim() || null,
              toppings: attr.toppings.split(',').map(t => t.trim()).filter(Boolean),
            }))}>Save attributes</button>
          </section>

          {/* Sizes */}
          <section>
            <h3 className="text-xs font-semibold text-sub uppercase tracking-wider mb-2">Sizes (variants)</h3>
            {variants.length === 0 && <p className="text-xs text-muted mb-2">No sizes. Add sizes if this item has size-based pricing (e.g. pizza).</p>}
            <div className="space-y-1.5 mb-2">
              {variants.map(v => (
                <div key={v.id} className="flex items-center justify-between bg-card rounded-lg px-3 py-2">
                  <span className="text-sm text-text">{v.name}</span>
                  <span className="flex items-center gap-3">
                    <span className="text-sm tabular-nums text-sub">₹{Math.round(v.basePricePaise / 100)}</span>
                    <button onClick={() => run(() => api.deleteVariant(token, v.id))} className="text-primary"><Trash size={13} /></button>
                  </span>
                </div>
              ))}
            </div>
            <div className="flex gap-2">
              <input className="input flex-1" placeholder="Size (e.g. Medium)" value={vName} onChange={e => setVName(e.target.value)} />
              <input className="input w-24" type="number" min="0" placeholder="₹ base" value={vPrice} onChange={e => setVPrice(e.target.value)} />
              <button className="btn-secondary" disabled={busy} onClick={() => {
                const p = rupeesToPaise(vPrice);
                if (!vName.trim() || p === null) { onError('Enter size name and base price'); return; }
                run(() => api.addVariant(token, item.id, { name: vName.trim(), basePricePaise: p, isDefault: variants.length === 0 })).then(() => { setVName(''); setVPrice(''); });
              }}><Plus size={14} /></button>
            </div>
          </section>

          {/* Option groups */}
          <section>
            <h3 className="text-xs font-semibold text-sub uppercase tracking-wider mb-2">Option groups</h3>
            {groups.map(g => (
              <div key={g.id} className="border border-border rounded-lg p-3 mb-3">
                <div className="flex items-center justify-between mb-2">
                  <div>
                    <span className="text-sm font-semibold text-text">{g.name}</span>
                    <span className="text-xs text-muted ml-2">{g.isRequired ? 'Required · ' : ''}{g.maxSelect === 1 ? 'select 1' : `up to ${g.maxSelect}`}</span>
                  </div>
                  <button onClick={() => run(() => api.deleteOptionGroup(token, g.id))} className="text-primary"><Trash size={13} /></button>
                </div>
                {/* options */}
                <div className="space-y-1.5 mb-2">
                  {g.options.map(o => (
                    <OptionRow key={o.id} option={o} variants={variants} token={token} busy={busy} run={run} onError={onError} />
                  ))}
                </div>
                {/* add option */}
                <div className="flex gap-2 flex-wrap">
                  <input className="input flex-1 min-w-[120px]" placeholder="Option (e.g. Paneer)" value={draft(g.id).name} onChange={e => setDraft(g.id, { name: e.target.value })} />
                  <input className="input w-20" type="number" min="0" placeholder="+₹" value={draft(g.id).price} onChange={e => setDraft(g.id, { price: e.target.value })} />
                  <label className="flex items-center gap-1 text-xs text-sub"><input type="checkbox" checked={draft(g.id).veg} onChange={e => setDraft(g.id, { veg: e.target.checked })} />Veg</label>
                  <button className="btn-secondary btn-sm" disabled={busy} onClick={() => {
                    const d = draft(g.id);
                    const p = rupeesToPaise(d.price || '0') ?? 0;
                    if (!d.name.trim()) { onError('Enter option name'); return; }
                    run(() => api.addOption(token, g.id, { name: d.name.trim(), priceDeltaPaise: p, isVeg: d.veg, isMostOrdered: d.most })).then(() => setDraft(g.id, { name: '', price: '' }));
                  }}><Plus size={13} /></button>
                </div>
              </div>
            ))}
            {/* add group */}
            <div className="flex gap-2 items-center flex-wrap border-t border-border pt-3">
              <input className="input flex-1 min-w-[120px]" placeholder="Group (e.g. Crust)" value={gName} onChange={e => setGName(e.target.value)} />
              <label className="flex items-center gap-1 text-xs text-sub"><input type="checkbox" checked={gReq} onChange={e => setGReq(e.target.checked)} />Required</label>
              <input className="input w-20" type="number" min="1" placeholder="max" value={gMax} onChange={e => setGMax(e.target.value)} />
              <button className="btn-secondary" disabled={busy} onClick={() => {
                const max = Math.max(1, parseInt(gMax, 10) || 1);
                if (!gName.trim()) { onError('Enter group name'); return; }
                run(() => api.addOptionGroup(token, item.id, { name: gName.trim(), isRequired: gReq, minSelect: gReq ? 1 : 0, maxSelect: max })).then(() => { setGName(''); setGReq(false); setGMax('1'); });
              }}><Plus size={14} /></button>
            </div>
          </section>
        </div>

        <div className="px-6 py-4 border-t border-border flex-shrink-0">
          <button onClick={onClose} className="btn-primary w-full">Done</button>
        </div>
      </div>
    </div>
  );
}

function OptionRow({ option, variants, token, busy, run, onError }: {
  option: MenuOption;
  variants: Variant[];
  token: string;
  busy: boolean;
  run: (fn: () => Promise<unknown>) => void;
  onError: (msg: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [prices, setPrices] = useState<Record<string, string>>({});

  useEffect(() => {
    const init: Record<string, string> = {};
    for (const v of variants) {
      const p = option.pricesByVariant[v.id] ?? option.priceDeltaPaise;
      init[v.id] = String(Math.round(p / 100));
    }
    setPrices(init);
  }, [option, variants]);

  const bySize = variants.length > 0 && Object.keys(option.pricesByVariant).length > 0;

  return (
    <div className="bg-card rounded-lg px-3 py-1.5">
      <div className="flex items-center justify-between">
        <span className="flex items-center gap-2 text-sm text-text">
          <VegDot isVeg={option.isVeg} />
          {option.name}
          {option.isMostOrdered && <span className="text-[10px] font-bold text-primary">Most Ordered</span>}
        </span>
        <span className="flex items-center gap-3">
          <span className="text-xs tabular-nums text-sub">
            {bySize ? 'by size' : option.priceDeltaPaise > 0 ? `+₹${Math.round(option.priceDeltaPaise / 100)}` : 'Free'}
          </span>
          {variants.length > 0 && (
            <button onClick={() => setOpen(o => !o)} className="text-xs text-info font-semibold">{open ? 'Hide' : 'Size ₹'}</button>
          )}
          <button onClick={() => run(() => api.deleteOption(token, option.id))} className="text-primary"><Trash size={12} /></button>
        </span>
      </div>
      {variants.length > 0 && open && (
        <div className="mt-2 flex flex-wrap items-end gap-2 border-t border-border pt-2">
          {variants.map(v => (
            <label key={v.id} className="text-[11px] text-sub flex flex-col">
              {v.name}
              <input
                className="input w-16 !py-1" type="number" min="0"
                value={prices[v.id] ?? ''}
                onChange={e => setPrices(prev => ({ ...prev, [v.id]: e.target.value }))}
              />
            </label>
          ))}
          <button
            className="btn-secondary btn-sm"
            disabled={busy}
            onClick={() => run(() => api.setOptionPrices(
              token, option.id,
              variants.map(v => ({ variantId: v.id, priceDeltaPaise: rupeesToPaise(prices[v.id] || '0') ?? 0 }))
            ))}
          >Save sizes</button>
        </div>
      )}
    </div>
  );
}
