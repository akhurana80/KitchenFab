import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { Menu, X, Settings, type IconProps } from './icons';

export type NavTab = {
  to: string;
  icon: React.ComponentType<IconProps>;
  label: string;
};

export type NavSection = {
  title?: string;
  tabs: NavTab[];
};

type Props = {
  /** Small label under the KREW brand (e.g. "Restaurant", "Driver", "Super Admin"). */
  brandSub: string;
  sections: NavSection[];
  /** Tinted bg + text for the active nav item, e.g. "bg-warning/10 text-warning". */
  activeClass: string;
  /** Accent color of the left indicator bar, e.g. "bg-warning". */
  barClass: string;
  /** Dot color in the role chip footer, e.g. "bg-warning". */
  dotClass: string;
  /** Label inside the role chip footer. */
  roleLabel: string;
};

function NavItem({
  tab,
  activeClass,
  barClass,
  onNavigate,
}: {
  tab: NavTab;
  activeClass: string;
  barClass: string;
  onNavigate?: () => void;
}) {
  const Icon = tab.icon;
  return (
    <NavLink
      to={tab.to}
      onClick={onNavigate}
      className={({ isActive }) =>
        `relative flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-semibold transition-all ${
          isActive ? activeClass : 'text-sub hover:bg-card hover:text-text'
        }`
      }
    >
      {({ isActive }) => (
        <>
          {isActive && (
            <span className={`absolute left-0 top-1/2 -translate-y-1/2 w-1 h-5 rounded-r-full ${barClass}`} />
          )}
          <Icon size={18} className={isActive ? '' : 'text-muted'} />
          {tab.label}
        </>
      )}
    </NavLink>
  );
}

function SidebarContent({
  brandSub,
  sections,
  activeClass,
  barClass,
  dotClass,
  roleLabel,
  onNavigate,
}: Props & { onNavigate?: () => void }) {
  return (
    <>
      {/* Brand */}
      <div className="p-5 border-b border-border">
        <div className="flex items-center gap-2.5">
          <span className="icon-chip w-9 h-9 rounded-xl bg-primary/15 text-primary">
            <Settings size={18} />
          </span>
          <div>
            <p className="text-sm font-black text-text tracking-widest">KREW</p>
            <p className="text-xs text-muted">{brandSub}</p>
          </div>
        </div>
      </div>

      {/* Nav */}
      <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
        {sections.map((section, si) => (
          <div key={si} className="space-y-1">
            {section.title && (
              <div className="pt-3 pb-1 px-3">
                <p className="text-[10px] font-bold text-muted uppercase tracking-widest">{section.title}</p>
              </div>
            )}
            {section.tabs.map(tab => (
              <NavItem
                key={tab.to}
                tab={tab}
                activeClass={activeClass}
                barClass={barClass}
                onNavigate={onNavigate}
              />
            ))}
          </div>
        ))}
      </nav>

      {/* Role chip footer */}
      <div className="p-4 border-t border-border">
        <div className="bg-card border border-border rounded-xl px-3 py-2.5 flex items-center gap-2.5 shadow-card">
          <span className={`w-2 h-2 rounded-full flex-shrink-0 pulse-dot ${dotClass}`} />
          <span className="text-xs font-semibold text-sub truncate">{roleLabel}</span>
        </div>
      </div>
    </>
  );
}

/**
 * Shared app shell: fixed sidebar on md+, top bar + slide-over drawer below md.
 */
export default function SidebarLayout(props: Props) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const location = useLocation();

  // Close drawer on route change
  useEffect(() => { setDrawerOpen(false); }, [location.pathname]);

  // Close on ESC
  useEffect(() => {
    if (!drawerOpen) return;
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') setDrawerOpen(false); };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [drawerOpen]);

  return (
    <div className="flex flex-col md:flex-row h-screen bg-bg overflow-hidden">
      {/* Mobile top bar */}
      <header className="md:hidden flex items-center justify-between px-4 h-14 bg-surface border-b border-border flex-shrink-0">
        <div className="flex items-center gap-2.5">
          <span className="icon-chip w-8 h-8 rounded-lg bg-primary/15 text-primary">
            <Settings size={16} />
          </span>
          <div className="leading-tight">
            <p className="text-sm font-black text-text tracking-widest">KREW</p>
            <p className="text-[10px] text-muted -mt-0.5">{props.brandSub}</p>
          </div>
        </div>
        <button
          onClick={() => setDrawerOpen(true)}
          aria-label="Open navigation menu"
          className="btn-ghost btn-sm !min-h-[36px] !px-2.5"
        >
          <Menu size={20} />
        </button>
      </header>

      {/* Desktop sidebar */}
      <aside className="hidden md:flex w-56 bg-surface border-r border-border flex-col flex-shrink-0">
        <SidebarContent {...props} />
      </aside>

      {/* Mobile slide-over drawer */}
      {drawerOpen && (
        <div className="md:hidden fixed inset-0 z-50">
          <div
            className="absolute inset-0 bg-black/70 backdrop-blur-sm"
            style={{ animation: 'overlayIn 0.18s ease-out both' }}
            onClick={() => setDrawerOpen(false)}
          />
          <div
            className="absolute inset-y-0 left-0 w-64 bg-surface border-r border-border flex flex-col shadow-2xl"
            style={{ animation: 'drawerIn 0.22s ease-out both' }}
            role="dialog"
            aria-modal="true"
            aria-label="Navigation"
          >
            <button
              onClick={() => setDrawerOpen(false)}
              aria-label="Close navigation menu"
              className="absolute top-4 right-3 btn-ghost btn-sm !min-h-[32px] !px-2 z-10"
            >
              <X size={18} />
            </button>
            <SidebarContent {...props} onNavigate={() => setDrawerOpen(false)} />
          </div>
          <style>{`@keyframes drawerIn { from { transform: translateX(-100%); } to { transform: translateX(0); } }`}</style>
        </div>
      )}

      {/* Main content */}
      <main className="flex-1 overflow-y-auto bg-bg">
        <Outlet />
      </main>
    </div>
  );
}
