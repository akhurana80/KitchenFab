import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './context/AuthContext';
import LoginScreen from './screens/auth/LoginScreen';
import RestaurantLayout from './screens/restaurant/RestaurantLayout';
import RestaurantOrdersScreen from './screens/restaurant/OrdersScreen';
import RestaurantMenuScreen from './screens/restaurant/MenuScreen';
import RestaurantDriversScreen from './screens/restaurant/DriversScreen';
import RestaurantFinanceScreen from './screens/restaurant/FinanceScreen';
import RestaurantProfileScreen from './screens/restaurant/ProfileScreen';
import DriverLayout from './screens/driver/DriverLayout';
import DriverOrdersScreen from './screens/driver/OrdersScreen';
import DriverEarningsScreen from './screens/driver/EarningsScreen';
import DriverOnboardingScreen from './screens/driver/OnboardingScreen';
import DriverProfileScreen from './screens/driver/ProfileScreen';
import AdminLayout from './screens/admin/AdminLayout';
import AdminDashboardScreen from './screens/admin/DashboardScreen';
import AdminUsersScreen from './screens/admin/UsersScreen';
import AdminOrdersScreen from './screens/admin/OrdersScreen';
import AdminRestaurantsScreen from './screens/admin/RestaurantsScreen';
import AdminFinancialsScreen from './screens/admin/FinancialsScreen';
import AdminReportsScreen from './screens/admin/ReportsScreen';
import AdminChargesScreen from './screens/admin/ChargesScreen';
import AdminPayoutsScreen from './screens/admin/PayoutsScreen';
import AdminProfileScreen from './screens/admin/ProfileScreen';
import OperationsScreen from './screens/admin/OperationsScreen';
import FleetScreen from './screens/delivery-admin/FleetScreen';
import OfflineBanner from './components/OfflineBanner';
import { Loader } from './components/icons';

function RoleRoot() {
  const { role } = useAuth();
  if (role === 'driver')                                          return <Navigate to="/driver/orders"      replace />;
  if (role === 'admin' || role === 'super_admin')                return <Navigate to="/admin/dashboard"    replace />;
  if (role === 'delivery_admin')                                  return <Navigate to="/admin/fleet"        replace />;
  return <Navigate to="/restaurant/orders" replace />;
}

export default function App() {
  const { token, isLoading } = useAuth();

  if (isLoading) {
    return (
      <div className="min-h-screen bg-bg flex items-center justify-center">
        <div className="flex flex-col items-center gap-4 animate-fade-in">
          <div className="icon-chip w-14 h-14 rounded-2xl bg-primary/10 border border-primary/20">
            <Loader size={28} className="animate-spin text-primary" />
          </div>
          <p className="text-xs font-semibold uppercase tracking-widest text-muted">Loading KREW…</p>
        </div>
      </div>
    );
  }

  if (!token) {
    return (
      <>
        <OfflineBanner />
        <Routes>
          <Route path="*" element={<LoginScreen />} />
        </Routes>
      </>
    );
  }

  return (
    <>
      <OfflineBanner />
      <Routes>
        <Route path="/" element={<RoleRoot />} />

        {/* Restaurant */}
        <Route path="/restaurant" element={<RestaurantLayout />}>
          <Route index element={<Navigate to="orders" replace />} />
          <Route path="orders"  element={<RestaurantOrdersScreen />} />
          <Route path="menu"    element={<RestaurantMenuScreen />} />
          <Route path="drivers" element={<RestaurantDriversScreen />} />
          <Route path="finance" element={<RestaurantFinanceScreen />} />
          <Route path="profile" element={<RestaurantProfileScreen />} />
        </Route>

        {/* Driver */}
        <Route path="/driver" element={<DriverLayout />}>
          <Route index element={<Navigate to="orders" replace />} />
          <Route path="orders"      element={<DriverOrdersScreen />} />
          <Route path="earnings"    element={<DriverEarningsScreen />} />
          <Route path="onboarding"  element={<DriverOnboardingScreen />} />
          <Route path="profile"     element={<DriverProfileScreen />} />
        </Route>

        {/* Admin / Super Admin */}
        <Route path="/admin" element={<AdminLayout />}>
          <Route index element={<Navigate to="dashboard" replace />} />
          <Route path="dashboard"   element={<AdminDashboardScreen />} />
          <Route path="users"       element={<AdminUsersScreen />} />
          <Route path="orders"      element={<AdminOrdersScreen />} />
          <Route path="restaurants" element={<AdminRestaurantsScreen />} />
          <Route path="financials"  element={<AdminFinancialsScreen />}>
            <Route index element={<Navigate to="reports" replace />} />
            <Route path="reports" element={<AdminReportsScreen />} />
            <Route path="charges" element={<AdminChargesScreen />} />
            <Route path="payouts" element={<AdminPayoutsScreen />} />
          </Route>
          {/* Old bookmarks: Reports and Charges now live under Financials;
              the standalone Refunds tab was folded into the Refund Statement report */}
          <Route path="reports"     element={<Navigate to="/admin/financials/reports" replace />} />
          <Route path="charges"     element={<Navigate to="/admin/financials/charges" replace />} />
          <Route path="refunds"     element={<Navigate to="/admin/financials/reports" replace />} />
          <Route path="operations"  element={<OperationsScreen />} />
          <Route path="fleet"       element={<FleetScreen />} />
          <Route path="profile"     element={<AdminProfileScreen />} />
        </Route>

        <Route path="*" element={<RoleRoot />} />
      </Routes>
    </>
  );
}
