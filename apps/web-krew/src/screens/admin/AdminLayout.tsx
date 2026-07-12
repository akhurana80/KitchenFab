import SidebarLayout, { type NavSection } from '../../components/SidebarLayout';
import { useAuth } from '../../context/AuthContext';
import {
  LayoutDashboard, Users, Receipt, Store, User, Settings, MapPin, FileText, IndianRupee, Wallet,
} from '../../components/icons';

// ─── Nav items ────────────────────────────────────────────────────────────────

const ADMIN_TABS = [
  { to: '/admin/dashboard',   icon: LayoutDashboard, label: 'Dashboard'   },
  { to: '/admin/users',       icon: Users,           label: 'Users'       },
  { to: '/admin/orders',      icon: Receipt,         label: 'Orders'      },
  { to: '/admin/restaurants', icon: Store,           label: 'Restaurants' },
  { to: '/admin/reports',     icon: FileText,        label: 'Reports'     },
  { to: '/admin/charges',     icon: IndianRupee,     label: 'Charges'     },
  { to: '/admin/refunds',     icon: Wallet,          label: 'Refunds'     },
  { to: '/admin/profile',     icon: User,            label: 'Profile'     },
];

const SUPER_ADMIN_EXTRA = [
  { to: '/admin/operations', icon: Settings, label: 'Operations' },
];

const DELIVERY_ADMIN_TABS = [
  { to: '/admin/fleet',   icon: MapPin, label: 'Fleet'   },
  { to: '/admin/profile', icon: User,   label: 'Profile' },
];

// ─── Helpers ──────────────────────────────────────────────────────────────────

function roleLabel(role: string): string {
  switch (role) {
    case 'super_admin':    return 'Super Admin';
    case 'delivery_admin': return 'Fleet Admin';
    default:               return 'Admin';
  }
}

// ─── AdminLayout ──────────────────────────────────────────────────────────────

export default function AdminLayout() {
  const { role } = useAuth();
  const isDeliveryAdmin = role === 'delivery_admin';
  const isSuperAdmin    = role === 'super_admin';

  const sections: NavSection[] = isDeliveryAdmin
    ? [{ tabs: DELIVERY_ADMIN_TABS }]
    : isSuperAdmin
    ? [{ tabs: ADMIN_TABS }, { title: 'Operations', tabs: SUPER_ADMIN_EXTRA }]
    : [{ tabs: ADMIN_TABS }];

  // Match KREW mobile roleAccent: admin/super-admin = purple, delivery-admin =
  // green (mobile FleetNavigator's teal ≈ web success). Full literal class
  // strings so Tailwind's JIT keeps them (it can't see interpolated names).
  const accent = isDeliveryAdmin
    ? { active: 'bg-success/10 text-success', bar: 'bg-success', dot: 'bg-success' }
    : { active: 'bg-purple/10 text-purple', bar: 'bg-purple', dot: 'bg-purple' };

  return (
    <SidebarLayout
      brandSub={roleLabel(role)}
      sections={sections}
      activeClass={accent.active}
      barClass={accent.bar}
      dotClass={accent.dot}
      roleLabel={roleLabel(role)}
    />
  );
}
