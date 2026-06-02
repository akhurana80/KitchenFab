import { NavLink, Outlet } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';

// ─── Nav items ────────────────────────────────────────────────────────────────

const ADMIN_TABS = [
  { to: '/admin/dashboard',   icon: '📊', label: 'Dashboard'   },
  { to: '/admin/users',       icon: '👥', label: 'Users'       },
  { to: '/admin/orders',      icon: '📋', label: 'Orders'      },
  { to: '/admin/restaurants', icon: '🏪', label: 'Restaurants' },
  { to: '/admin/profile',     icon: '👤', label: 'Profile'     },
];

const SUPER_ADMIN_EXTRA = [
  { to: '/admin/operations', icon: '⚙️', label: 'Operations' },
];

const DELIVERY_ADMIN_TABS = [
  { to: '/admin/fleet',   icon: '📍', label: 'Fleet'   },
  { to: '/admin/profile', icon: '👤', label: 'Profile' },
];

// ─── Helpers ──────────────────────────────────────────────────────────────────

function roleLabel(role: string): string {
  switch (role) {
    case 'super_admin':    return 'Super Admin';
    case 'delivery_admin': return 'Fleet Admin';
    default:               return 'Admin';
  }
}

// ─── NavItem ──────────────────────────────────────────────────────────────────

function NavItem({ to, icon, label }: { to: string; icon: string; label: string }) {
  return (
    <NavLink
      to={to}
      className={({ isActive }: { isActive: boolean }) =>
        `flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-semibold transition-all ${
          isActive
            ? 'bg-info/15 text-info'
            : 'text-sub hover:bg-card hover:text-text'
        }`
      }
    >
      <span className="text-lg">{icon}</span>
      {label}
    </NavLink>
  );
}

// ─── AdminLayout ──────────────────────────────────────────────────────────────

export default function AdminLayout() {
  const { role } = useAuth();
  const isDeliveryAdmin = role === 'delivery_admin';
  const isSuperAdmin    = role === 'super_admin';

  return (
    <div className="flex h-screen bg-bg overflow-hidden">
      {/* Sidebar */}
      <aside className="w-56 bg-surface border-r border-border flex flex-col flex-shrink-0">
        {/* Logo */}
        <div className="p-5 border-b border-border">
          <div className="flex items-center gap-2">
            <span className="text-2xl">⚙️</span>
            <div>
              <p className="text-sm font-black text-text tracking-widest">KREW</p>
              <p className="text-xs text-muted">{roleLabel(role)}</p>
            </div>
          </div>
        </div>

        {/* Nav */}
        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {isDeliveryAdmin ? (
            DELIVERY_ADMIN_TABS.map(t => (
              <NavItem key={t.to} {...t} />
            ))
          ) : (
            <>
              {ADMIN_TABS.map(t => (
                <NavItem key={t.to} {...t} />
              ))}

              {isSuperAdmin && (
                <>
                  {/* Section divider */}
                  <div className="pt-3 pb-1 px-3">
                    <p className="text-[10px] font-bold text-muted uppercase tracking-widest">
                      Operations
                    </p>
                  </div>
                  {SUPER_ADMIN_EXTRA.map(t => (
                    <NavItem key={t.to} {...t} />
                  ))}
                </>
              )}
            </>
          )}
        </nav>

        {/* Bottom role pill */}
        <div className="p-4 border-t border-border">
          <div className="bg-card rounded-xl px-3 py-2 flex items-center gap-2">
            <span className={`w-2 h-2 rounded-full flex-shrink-0 ${
              isSuperAdmin    ? 'bg-purple'  :
              isDeliveryAdmin ? 'bg-orange'  :
                                'bg-info'
            }`} />
            <span className="text-xs font-semibold text-sub truncate">{roleLabel(role)}</span>
          </div>
        </div>
      </aside>

      {/* Main content */}
      <main className="flex-1 overflow-y-auto bg-bg">
        <Outlet />
      </main>
    </div>
  );
}
