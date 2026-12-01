import { Navigate, Route, Routes } from 'react-router-dom';
import { Spin } from 'antd';
import { AppLayout } from '../components/AppLayout';
import { useAuth } from '../features/auth/AuthProvider';
import { LoginPage } from '../features/auth/LoginPage';
import { ForbiddenPage } from '../features/auth/ForbiddenPage';
import { ProtectedRoute } from '../features/auth/ProtectedRoute';
import { PickListPage } from '../features/fulfillment/PickListPage';
import { PackPage } from '../features/fulfillment/PackPage';
import { CoordinatorOrdersPage } from '../features/orders/CoordinatorOrdersPage';
import { ManagerOverviewPage } from '../features/orders/ManagerOverviewPage';
import { DispatchListPage } from '../features/dispatch/DispatchListPage';
import { DispatchCreatePage } from '../features/dispatch/DispatchCreatePage';
import { DispatchDetailPage } from '../features/dispatch/DispatchDetailPage';
import { TrackingPage } from '../features/tracking/TrackingPage';
import { InventoryPage } from '../features/inventory/InventoryPage';
import { MasterDataPage } from '../features/masterdata/MasterDataPage';
import { LabelViewerPage } from '../features/labels/LabelViewerPage';
import { DataInspectorPage } from '../features/admin/DataInspectorPage';
import { AllowedUsersPage } from '../features/admin/AllowedUsersPage';
import { CustomerShipmentsPage } from '../features/customer/CustomerShipmentsPage';
import { CompanyOrdersPage } from '../features/company/CompanyOrdersPage';
import { CompanyInventoryPage } from '../features/company/CompanyInventoryPage';
import { CompanyUsersPage } from '../features/company/CompanyUsersPage';
import { roleHome } from '../lib/roles';

function HomeRedirect() {
  const { user, role, loading } = useAuth();
  if (loading) {
    return (
      <div style={{ display: 'grid', placeItems: 'center', minHeight: '60vh' }}>
        <Spin />
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace />;
  return <Navigate to={roleHome(role)} replace />;
}

export function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/403" element={<ForbiddenPage />} />

      <Route
        element={
          <ProtectedRoute>
            <AppLayout />
          </ProtectedRoute>
        }
      >
        <Route
          path="/packer/pick-lists"
          element={
            <ProtectedRoute roles={['PACKER']}>
              <PickListPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/packer/orders/:orderNo/pack"
          element={
            <ProtectedRoute roles={['PACKER']}>
              <PackPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/coordinator/orders"
          element={
            <ProtectedRoute roles={['LOGISTICS_COORDINATOR', 'WAREHOUSE_MANAGER']}>
              <CoordinatorOrdersPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/coordinator/dispatch-orders"
          element={
            <ProtectedRoute roles={['LOGISTICS_COORDINATOR', 'WAREHOUSE_MANAGER']}>
              <DispatchListPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/coordinator/dispatch-orders/new"
          element={
            <ProtectedRoute roles={['LOGISTICS_COORDINATOR']}>
              <DispatchCreatePage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/coordinator/dispatch-orders/:dispatchNo"
          element={
            <ProtectedRoute roles={['LOGISTICS_COORDINATOR', 'WAREHOUSE_MANAGER']}>
              <DispatchDetailPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/tracking"
          element={
            <ProtectedRoute
              roles={[
                'PACKER',
                'LOGISTICS_COORDINATOR',
                'WAREHOUSE_MANAGER',
                'WAREHOUSE_STAFF',
              ]}
            >
              <TrackingPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/customer/shipments"
          element={
            <ProtectedRoute roles={['CUSTOMER']}>
              <CustomerShipmentsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/company/orders"
          element={
            <ProtectedRoute roles={['COMPANY_ADMIN', 'COMPANY_STAFF']}>
              <CompanyOrdersPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/company/inventory"
          element={
            <ProtectedRoute roles={['COMPANY_ADMIN', 'COMPANY_STAFF']}>
              <CompanyInventoryPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/company/users"
          element={
            <ProtectedRoute roles={['COMPANY_ADMIN']}>
              <CompanyUsersPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/inventory"
          element={
            <ProtectedRoute roles={['WAREHOUSE_STAFF', 'WAREHOUSE_MANAGER']}>
              <InventoryPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/manager/overview"
          element={
            <ProtectedRoute roles={['WAREHOUSE_MANAGER']}>
              <ManagerOverviewPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/manager/master-data"
          element={
            <ProtectedRoute roles={['WAREHOUSE_MANAGER']}>
              <MasterDataPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/manager/allowed-users"
          element={
            <ProtectedRoute roles={['WAREHOUSE_MANAGER']}>
              <AllowedUsersPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/manager/labels"
          element={
            <ProtectedRoute roles={['WAREHOUSE_MANAGER']}>
              <LabelViewerPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/admin/data"
          element={
            <ProtectedRoute roles={['WAREHOUSE_MANAGER']}>
              <DataInspectorPage />
            </ProtectedRoute>
          }
        />
      </Route>

      <Route path="/" element={<HomeRedirect />} />
      <Route path="*" element={<HomeRedirect />} />
    </Routes>
  );
}
