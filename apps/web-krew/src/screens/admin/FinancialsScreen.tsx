import { NavLink, Outlet } from 'react-router-dom';
import { FileText, IndianRupee, Banknote } from '../../components/icons';

// Financials groups Reports, Charges, and Payouts under a single admin nav entry.
// Each sub-option keeps its own route (/admin/financials/reports|charges|payouts)
// so deep links and bookmarks keep working.

const SUB_TABS = [
  { to: 'reports', icon: FileText,    label: 'Reports' },
  { to: 'charges', icon: IndianRupee, label: 'Charges' },
  { to: 'payouts', icon: Banknote,    label: 'Payouts' },
];

export default function FinancialsScreen() {
  return (
    <div>
      <div className="px-4 pt-5 no-print">
        <div className="inline-flex items-center gap-1 p-1 bg-surface border border-border rounded-xl">
          {SUB_TABS.map(t => {
            const Icon = t.icon;
            return (
              <NavLink
                key={t.to}
                to={t.to}
                className={({ isActive }) =>
                  `inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-sm font-semibold transition-colors ${
                    isActive ? 'bg-purple/10 text-purple' : 'text-sub hover:text-text'
                  }`
                }
              >
                <Icon size={15} /> {t.label}
              </NavLink>
            );
          })}
        </div>
      </div>
      <Outlet />
    </div>
  );
}
