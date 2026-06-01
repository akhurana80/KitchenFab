import { NavLink, Outlet } from 'react-router-dom';

const TABS = [
  { to: '/driver/orders',      icon: '🛵', label: 'Orders'     },
  { to: '/driver/earnings',    icon: '💰', label: 'Earnings'   },
  { to: '/driver/onboarding',  icon: '📋', label: 'Onboarding' },
  { to: '/driver/profile',     icon: '👤', label: 'Profile'    },
];

export default function DriverLayout() {
  return (
    <div className="flex h-screen bg-bg overflow-hidden">
      {/* Sidebar */}
      <aside className="w-56 bg-surface border-r border-border flex flex-col">
        <div className="p-5 border-b border-border">
          <div className="flex items-center gap-2">
            <span className="text-2xl">⚙️</span>
            <div>
              <p className="text-sm font-black text-text">KREW</p>
              <p className="text-xs text-muted">Driver</p>
            </div>
          </div>
        </div>
        <nav className="flex-1 p-3 space-y-1">
          {TABS.map(t => (
            <NavLink
              key={t.to}
              to={t.to}
              className={({ isActive }) =>
                `flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-semibold transition-all ${
                  isActive
                    ? 'bg-success/15 text-success'
                    : 'text-sub hover:bg-card hover:text-text'
                }`
              }
            >
              <span className="text-lg">{t.icon}</span>
              {t.label}
            </NavLink>
          ))}
        </nav>
      </aside>

      {/* Main content */}
      <main className="flex-1 overflow-y-auto">
        <Outlet />
      </main>
    </div>
  );
}
