import SidebarLayout from '../../components/SidebarLayout';
import { Receipt, UtensilsCrossed, Store, Bike, IndianRupee } from '../../components/icons';

const TABS = [
  { to: '/restaurant/orders',  icon: Receipt,         label: 'Orders'  },
  { to: '/restaurant/menu',    icon: UtensilsCrossed, label: 'Menu'    },
  { to: '/restaurant/drivers', icon: Bike,            label: 'Drivers' },
  { to: '/restaurant/finance', icon: IndianRupee,     label: 'Finance' },
  { to: '/restaurant/profile', icon: Store,           label: 'Profile' },
];

export default function RestaurantLayout() {
  return (
    <SidebarLayout
      brandSub="Restaurant"
      sections={[{ tabs: TABS }]}
      activeClass="bg-warning/10 text-warning"
      barClass="bg-warning"
      dotClass="bg-warning"
      roleLabel="Restaurant"
    />
  );
}
