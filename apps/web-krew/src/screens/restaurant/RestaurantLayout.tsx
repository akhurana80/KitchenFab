import { NavLink, Outlet } from 'react-router-dom';

const TABS = [
  { to: '/restaurant/orders',  icon: '📋', label: 'Orders'  },
  { to: '/restaurant/menu',    icon: '🍽️', label: 'Menu'    },
  { to: '/restaurant/profile', icon: '🏪', label: 'Profile' },
];

export default function RestaurantLayout() {
  return (
    <div className="flex h-screen bg-bg overflow-hidden">
      {/* Sidebar */}
      <aside className="w-56 bg-surface border-r border-border flex flex-col">
        <div className="p-5 border-b border-border">
          <div className="flex items-center gap-2">
            <span className="text-2xl">⚙️</span>
            <div>
              <p className="text-sm font-black text-text">KREW</p>
              <p className="text-xs text-muted">Restaurant</p>
            </div>
          </div>
        </div>
        <nav className="flex-1 p-3 space-y-1">
          {TABS.map(t => (
            <NavLink key={t.to} to={t.to}
              className={({ isActive }) =>
                `flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-semibold transition-all ${
                  isActive ? 'bg-warning/15 text-warning' : 'text-sub hover:bg-card hover:text-text'
                }`
              }>
              <span className="text-lg">{t.icon}</span> {t.label}
            </NavLink>
          ))}
        </nav>
      </aside>
      {/* Main */}
      <main className="flex-1 overflow-y-auto">
        <Outlet />
      </main>
    </div>
  );
}
