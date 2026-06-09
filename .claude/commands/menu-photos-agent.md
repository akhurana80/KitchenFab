# Menu Photos Agent — Restaurant Food Photo Upload & Display

## Purpose

Complete implementation spec for restaurant food photo uploads and rich visual menu display in OG. Real food photos are the single highest-conversion improvement for a food delivery app — items with photos convert 3–4x better than text-only listings. This is a direct competitive necessity against Zomato, Swiggy, and Rapido Ownly.

**Invocation:** `/menu-photos-agent`

**Working branch:** `claude/start-session-PQbrt` (or active session branch)

---

## Competitive Context

Rapido Ownly (March 2026 launch) shows:
- Real food photo per menu item card
- Google ratings pulled directly on each card
- Price-filtered discovery ("Bestsellers under ₹149")
- Delivery time per card

Zomato/Swiggy: push restaurants hard on photo quality, reject blurry uploads, show "Add photo" nudges. Photos are non-negotiable in 2025+.

**OG must match this on day 1 of public launch.**

---

## Current State — What Exists

- `menu_items.photo_url` column: **EXISTS** (`database/schema.sql:83`)
- `photo_url` returned in all menu API responses: `backend/src/routes/restaurant.routes.ts:55`
- Azure Blob upload service: **BUILT AND WORKING** (`backend/src/services/azure.service.ts`)
- Azure upload API: `POST /api/v1/integrations/azure/blob/assets` — already used for driver KYC docs
- `photo_url` in KREW web type definitions: **EXISTS** (`apps/web-krew/src/screens/restaurant/MenuScreen.tsx:16`)
- Upload UI pattern: **EXISTS** in `apps/web-krew/src/screens/driver/OnboardingScreen.tsx` — reuse this

**Missing:** Upload UI for menu items. The field and infrastructure are ready. Only the UI is missing.

---

## PHASE 1 — KREW Web: Menu Item Photo Upload

### File to modify: `apps/web-krew/src/screens/restaurant/MenuScreen.tsx`

The Azure upload pattern to reuse (from `OnboardingScreen.tsx:421`):

```typescript
async function uploadMenuPhoto(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const asset = await api.createAzureBlobAsset(
          token,
          `menu-${Date.now()}-${file.name}`,
          file.type,
          file.size,
          reader.result as string
        ) as { url?: string };
        if (!asset.url) throw new Error('Upload failed');
        resolve(asset.url);
      } catch (e) { reject(e); }
    };
    reader.readAsDataURL(file);
  });
}
```

### Add to Add/Edit menu item form

Add a photo upload section to the existing create/edit item form:

```tsx
{/* Photo Upload Section */}
<div className="space-y-2">
  <label className="text-sm font-medium">Item Photo</label>

  {/* Preview */}
  {photoUrl && (
    <div className="relative w-full h-40 rounded-lg overflow-hidden bg-muted">
      <img src={photoUrl} alt="Menu item" className="w-full h-full object-cover" />
      <button
        onClick={() => setPhotoUrl(null)}
        className="absolute top-2 right-2 bg-black/50 text-white rounded-full p-1"
      >✕</button>
    </div>
  )}

  {/* Upload button */}
  {!photoUrl && (
    <label className={`flex flex-col items-center justify-center w-full h-32 border-2 border-dashed rounded-lg cursor-pointer hover:bg-muted/50 ${uploading ? 'opacity-50' : ''}`}>
      <span className="text-2xl mb-1">📷</span>
      <span className="text-sm text-muted-foreground">
        {uploading ? 'Uploading...' : 'Tap to add food photo'}
      </span>
      <span className="text-xs text-muted-foreground mt-0.5">JPG or PNG, max 5MB</span>
      <input
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="sr-only"
        disabled={uploading}
        onChange={async (e) => {
          const file = e.target.files?.[0];
          if (!file) return;
          if (file.size > 5 * 1024 * 1024) {
            show('Photo must be under 5MB', 'error');
            return;
          }
          setUploading(true);
          try {
            const url = await uploadMenuPhoto(file);
            setPhotoUrl(url);
          } catch {
            show('Photo upload failed. Try again.', 'error');
          } finally {
            setUploading(false);
          }
        }}
      />
    </label>
  )}

  <p className="text-xs text-muted-foreground">
    Good photos increase orders by 3x. Use natural light, clean background.
  </p>
</div>
```

### Include photo_url in save API call

Ensure `photo_url` is passed when creating or updating menu items:
- `POST /api/v1/restaurant/menu` (create) — already accepts `photo_url` (`restaurant.routes.ts:368`)
- `PATCH /api/v1/restaurant/menu/:id` (update) — already accepts `photo_url` (`restaurant.routes.ts:457`)

No backend changes needed — the routes already handle it.

---

## PHASE 2 — KREW Mobile App: Menu Item Photo Upload

### File to modify: `apps/mobile-react/src/screens/restaurant/`

Find the menu item add/edit screen and add photo upload using `expo-image-picker`:

```typescript
import * as ImagePicker from 'expo-image-picker';

async function pickAndUploadPhoto() {
  const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permission.granted) {
    Alert.alert('Permission needed', 'Allow photo access to upload menu photos');
    return;
  }

  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ImagePicker.MediaTypeOptions.Images,
    allowsEditing: true,
    aspect: [4, 3],  // landscape crop — best for food cards
    quality: 0.8,    // compress to reduce upload size
  });

  if (!result.canceled && result.assets[0]) {
    const uri = result.assets[0].uri;
    setUploading(true);
    try {
      const url = await uploadToAzure(uri);
      setPhotoUrl(url);
    } catch {
      Alert.alert('Upload failed', 'Please try again');
    } finally {
      setUploading(false);
    }
  }
}
```

**Also add camera option** — restaurant owner can take photo on-the-spot during setup:

```typescript
async function takePhoto() {
  const permission = await ImagePicker.requestCameraPermissionsAsync();
  if (!permission.granted) return;

  const result = await ImagePicker.launchCameraAsync({
    allowsEditing: true,
    aspect: [4, 3],
    quality: 0.8,
  });
  // same upload flow
}
```

---

## PHASE 3 — OG Customer App (React Native): Photo Display

### Menu item card

Replace any existing placeholder with a proper photo card layout:

```dart
// In menu item card widget
Widget buildMenuItemCard(MenuItem item) {
  return Card(
    child: Column(
      children: [
        // Photo section
        item.photoUrl != null
          ? CachedNetworkImage(
              imageUrl: item.photoUrl!,
              height: 160,
              width: double.infinity,
              fit: BoxFit.cover,
              placeholder: (_, __) => _foodCategoryPlaceholder(item.category),
              errorWidget: (_, __, ___) => _foodCategoryPlaceholder(item.category),
            )
          : _foodCategoryPlaceholder(item.category),

        // Item details below photo
        Padding(
          padding: EdgeInsets.all(12),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(children: [
                VegNonVegBadge(isVeg: item.isVeg),
                SizedBox(width: 6),
                Text(item.name, style: TextStyle(fontWeight: FontWeight.bold)),
              ]),
              if (item.description != null)
                Text(item.description!, style: TextStyle(color: Colors.grey, fontSize: 12)),
              SizedBox(height: 8),
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Text('₹${item.pricePaise ~/ 100}',
                    style: TextStyle(fontWeight: FontWeight.bold, fontSize: 16)),
                  AddToCartButton(item: item),
                ],
              ),
            ],
          ),
        ),
      ],
    ),
  );
}
```

### Food category placeholder (for items without photos)

Never show a broken image or grey box. Map food categories to tasteful placeholder illustrations:

```dart
Widget _foodCategoryPlaceholder(String? category) {
  final Map<String, String> emojiMap = {
    'biryani': '🍛',
    'pizza': '🍕',
    'burger': '🍔',
    'rolls': '🌯',
    'chinese': '🥢',
    'south_indian': '🥘',
    'dessert': '🍰',
    'drinks': '🥤',
    'snacks': '🍟',
  };

  final emoji = emojiMap[category?.toLowerCase()] ?? '🍽️';

  return Container(
    height: 160,
    width: double.infinity,
    color: Color(0xFFF5F5F5),
    child: Center(
      child: Text(emoji, style: TextStyle(fontSize: 48)),
    ),
  );
}
```

### Bestsellers / Price filter section (match Rapido Ownly)

Add a horizontal scroll section on the restaurant menu screen:

```dart
// "Popular Items" section — items sorted by order frequency
// "Under ₹149" section — items filtered by price
// These use the same photo card component
```

The backend already returns `rating` and `cuisine_type` on menu items — use these for filtering.

---

## PHASE 4 — Photo Quality Guidelines (in KREW App UI)

Show a tips card when restaurant uploads first photo:

```
📸 Photo tips that get more orders:

✓ Natural light — near a window, not flash
✓ Clean white or wooden background
✓ Show the full portion — not just close-up
✓ Horizontal orientation (landscape)
✗ Avoid dark, blurry, or overhead-only shots
```

Also show:
- A "needs photo" badge count on the menu screen: "12 items missing photos"
- Sort items without photos to the top of the edit list
- Show a completion progress: "8/20 items have photos"

---

## PHASE 5 — Admin Bulk Upload (for FNF Onboarding)

For the FNF pilot, you'll collect photos via WhatsApp and upload manually. Build a simple admin tool:

### Admin screen: `apps/web-krew/src/screens/admin/MenuPhotoUploadScreen.tsx`

```
Admin selects restaurant → sees full menu list → 
clicks each item → uploads photo → saves
```

This is the same upload UI from Phase 1 but accessible to admin for any restaurant. Lets you manually onboard photos during FNF without waiting for restaurants to self-serve.

Alternatively: a CLI script for bulk uploads from a local folder:
```
node scripts/bulk-upload-menu-photos.mjs --restaurant-id xxx --photos-dir ./photos/chik-chow/
```

---

## PHASE 6 — Multiple Photos Per Item (Post-FNF, Sprint 2)

After launch, allow restaurants to add up to 3 photos per item (cover + 2 detail shots):

```sql
-- New table
CREATE TABLE menu_item_photos (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  menu_item_id uuid NOT NULL REFERENCES menu_items(id) ON DELETE CASCADE,
  photo_url text NOT NULL,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX menu_item_photos_item_idx ON menu_item_photos (menu_item_id, sort_order);
```

Keep `photo_url` on `menu_items` as the primary/cover photo for backward compatibility. Additional photos go in this table. Customer app shows a swipeable photo gallery on item detail modal.

---

## PHASE 7 — Customer Photo Contributions (Sprint 3)

After customers order, prompt them:

> "Add a photo of your [Chicken Biryani]? Earn 10 loyalty points!"

```sql
ALTER TABLE order_items
  ADD COLUMN customer_photo_url text,
  ADD COLUMN customer_photo_approved boolean DEFAULT false;
```

Admin reviews and approves. Approved photos appear on the menu item alongside restaurant photos. Drives engagement and social proof — exactly how Zomato built their photo library at scale.

---

## Pilot (FNF) Workflow — No Code Needed

For the first 5–10 restaurants before the upload UI is built:

1. WhatsApp restaurants: "Send best photo for each item — we add for you"
2. Most already have photos from Zomato/Swiggy/Instagram
3. Collect and run bulk upload script (Phase 5 admin tool)
4. Target: minimum 1 photo per item before restaurant goes live on OG

---

## Implementation Order

Ask the user which phase to implement:

1. **Phase 1** — KREW web menu upload UI (2-3 hours — highest priority)
2. **Phase 2** — KREW mobile upload + camera (2-3 hours)
3. **Phase 3** — OG Customer App (React Native) photo display + placeholders (2-3 hours)
4. **Phase 4** — Photo quality tips + completion nudges in KREW (1 hour)
5. **Phase 5** — Admin bulk upload tool (1-2 hours, needed for FNF)
6. **Phase 6** — Multiple photos per item (Sprint 2)
7. **Phase 7** — Customer photo contributions (Sprint 3)

---

## Files to Create / Modify

| File | Action | Phase |
|---|---|---|
| `apps/web-krew/src/screens/restaurant/MenuScreen.tsx` | Add photo upload UI to item form | 1 |
| `apps/mobile-react/src/screens/restaurant/` menu item screen | Add ImagePicker upload + camera | 2 |
| `apps/mobile-customer/src/components/MenuItemCard.tsx` | Photo display + placeholder | 3 |
| `apps/mobile-customer/src/screens/customer/RestaurantDetailScreen.tsx` | Bestsellers + price filter sections | 3 |
| `apps/web-krew/src/screens/admin/MenuPhotoUploadScreen.tsx` | Admin bulk upload tool | 5 |
| `scripts/bulk-upload-menu-photos.mjs` | CLI bulk upload script | 5 |
| `database/migrations/XXX_menu_item_photos.sql` | Multiple photos table | 6 |

---

## Git Conventions

- Branch: `claude/start-session-PQbrt` (or active session branch)
- Commit signing: `git -c gpg.format=ssh -c commit.gpgsign=false commit`
- Footer: `https://claude.ai/code/session_015YZrgkmRD4Kzqs7NFcbM5B`
- Push: `git push -u origin <branch-name>`
