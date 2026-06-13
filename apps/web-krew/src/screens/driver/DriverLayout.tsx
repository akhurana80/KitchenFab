import SidebarLayout from '../../components/SidebarLayout';
import { Bike, Wallet, FileText, User } from '../../components/icons';

const TABS = [
  { to: '/driver/orders',     icon: Bike,     label: 'Orders'     },
  { to: '/driver/earnings',   icon: Wallet,   label: 'Earnings'   },
  { to: '/driver/onboarding', icon: FileText, label: 'Onboarding' },
  { to: '/driver/profile',    icon: User,     label: 'Profile'    },
];

export default function DriverLayout() {
  return (
    <SidebarLayout
      brandSub="Driver"
      sections={[{ tabs: TABS }]}
      activeClass="bg-success/10 text-success"
      barClass="bg-success"
      dotClass="bg-success"
      roleLabel="Driver"
    />
  );
}
