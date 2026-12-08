import { Breadcrumbs, getBreadcrumbs } from './ui/Breadcrumbs';
import { IconButton } from '@/components/ui/IconButton';
import React, { useState, useEffect } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from './AuthContext';
import {
  LayoutDashboard,
  Package,
  Tags,
  PlusCircle,
  ChevronDown,
  ChevronRight,
  Store,
  Building2,
  Settings,
  LogOut,
  Menu,
  X,
  MonitorPlay,
  ChefHat,
  Users,
  Truck,
  Clock,
  User,
  DollarSign,
  Printer,
  CreditCard,
  Mail,
  Tag,
  ChevronLeft,
  MessageCircle,
  BarChart3,
  ShoppingBag,
  ClipboardList,
  LayoutGrid,
  Wallet,
  KeyRound
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { getSubscriptionStatus } from '../services/subscription';
import FeedbackBubble from './FeedbackBubble';
import StockNotifications from './StockNotifications';
import PrepTimeSelector from './ui/PrepTimeSelector';
import NewOrderAlert from './ui/NewOrderAlert';
import ConfirmModal from './ui/ConfirmModal';
import { getShiftSettings, getCurrentShift } from '../services/shiftService';

const Layout = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const isDashboard = location.pathname === '/';
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isProductsOpen, setIsProductsOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [confirmAction, setConfirmAction] = useState(null);
  const { isSuperAdmin, role, organization, subscription: subscriptionRecord } = useAuth();
  const subscription = getSubscriptionStatus(subscriptionRecord);
  const [inboxEnabled, setInboxEnabled] = useState(false);
  const [todayVisits, setTodayVisits] = useState(0);
  const [mobileShift, setMobileShift] = useState({ enabled: false, active: false });

  useEffect(() => {
    let cancelled = false;
    const loadMobileShift = async () => {
      if (!organization?.id) return;
      try {
        const settings = await getShiftSettings(organization.id);
        const shift = settings?.shifts_enabled ? await getCurrentShift(organization.id) : null;
        if (!cancelled) setMobileShift({ enabled: !!settings?.shifts_enabled, active: !!shift });
      } catch (error) {
        console.error('Error loading mobile shift status:', error);
      }
    };
    loadMobileShift();
    const interval = setInterval(loadMobileShift, 20000);
    return () => { cancelled = true; clearInterval(interval); };
  }, [organization?.id]);

  useEffect(() => {
    if (organization?.id) {
      const fetchVisits = async () => {
        const today = new Date().toISOString().split('T')[0];
        const { data } = await supabase
          .from('store_visits')
          .select('visit_count')
          .eq('organization_id', organization.id)
          .eq('date', today)
          .single();
        if (data) {
          setTodayVisits(data.visit_count);
        }
      };
      fetchVisits();
    }
  }, [organization?.id]);

  useEffect(() => {
    const checkInbox = async () => {
      try {
        const { data: { session } } = await supabase.auth.getSession();
        if (!session) return;
        const { data: staff } = await supabase
          .from('staff')
          .select('organization_id')
          .eq('id', session.user.id)
          .single();
        if (!staff) return;
        const { data: org } = await supabase
          .from('organizations')
          .select('whatsapp_inbox_enabled')
          .eq('id', staff.organization_id)
          .single();
        if (org?.whatsapp_inbox_enabled) setInboxEnabled(true);
      } catch (e) {
        // silently ignore
      }
    };
    checkInbox();
  }, []);

  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(
    localStorage.getItem('sidebar_collapsed') === 'true'
  );

  const toggleSidebar = () => {
    const newState = !isSidebarCollapsed;
    setIsSidebarCollapsed(newState);
    localStorage.setItem('sidebar_collapsed', newState.toString());
  };

  const handleLogout = async () => {
    await supabase.auth.signOut();
  };

  const runConfirmAction = async () => {
    const action = confirmAction;
    setConfirmAction(null);
    if (action === 'pin') navigate('/update-password');
    else if (action === 'logout') await handleLogout();
  };

  // Cerrar el menú móvil al cambiar de ruta (incluye atrás/adelante)
  useEffect(() => {
    setIsMobileMenuOpen(false);
  }, [location.pathname]);

  // Bloquear el scroll del contenido cuando el drawer móvil está abierto
  useEffect(() => {
    document.body.style.overflow = isMobileMenuOpen ? 'hidden' : '';
    return () => {
      document.body.style.overflow = '';
    };
  }, [isMobileMenuOpen]);

  return (
    <div className="flex h-screen overflow-hidden bg-gray-50" style={{ height: '100dvh' }}>
      <NewOrderAlert />

      {/* Mobile Menu Overlay */}
      {isMobileMenuOpen && (
        <div
          className="fixed inset-0 bg-black/50 z-40 lg:hidden"
          onClick={() => setIsMobileMenuOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside className={`
        fixed inset-y-0 left-0 z-50 w-64 bg-white border-r flex flex-col shadow-sm transition-transform duration-300 ease-in-out
        ${isMobileMenuOpen ? 'translate-x-0' : '-translate-x-full'}
        ${!isSidebarCollapsed ? 'lg:relative lg:translate-x-0' : 'lg:absolute lg:-translate-x-full'}
      `}>
        <div className="h-16 flex items-center justify-between px-6 border-b shrink-0">
          <div className="flex flex-col justify-center">
            <div className="flex items-center">
              <Store className="h-5 w-5 mr-2" />
              <span className="font-bold text-lg">{organization?.name || 'FoodHub'}</span>
            </div>
            <span className="text-[10.5px] text-gray-500 mt-0.5 ml-7 leading-none">Tuviste {todayVisits} Visitas hoy</span>
          </div>
          <div className="flex items-center gap-1">
            <IconButton onClick={toggleSidebar} className="hidden lg:flex hover:bg-gray-100 text-gray-500 transition-colors" label="Anterior" variant="ghost">
              <ChevronLeft className={`h-5 w-5 transition-transform ${isSidebarCollapsed ? "rotate-180" : ""}`}  aria-hidden="true" />
            </IconButton>
            <IconButton onClick={() => setIsMobileMenuOpen(false)} className="lg:hidden hover:bg-gray-100 text-gray-500 transition-colors" label="Cerrar" variant="ghost">
              <X className="h-6 w-6" aria-hidden="true" />
            </IconButton>
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto py-4">
          <ul className="space-y-1 px-3">
            <li>
              <NavLink
                to="/"
                onClick={() => setIsMobileMenuOpen(false)}
                className={({ isActive }) =>
                  `flex items-center gap-3 px-3 py-2.5 rounded-lg text-[13px] font-medium transition-colors ${isActive ? 'bg-gray-100 text-black' : 'text-gray-600 hover:bg-gray-50 hover:text-black'
                  }`
                }
              >
                <LayoutDashboard className="h-[18px] w-[18px]" />
                Dashboard
              </NavLink>
            </li>

            {isSuperAdmin && (
              <li>
                <NavLink
                  to="/superadmin"
                  onClick={() => setIsMobileMenuOpen(false)}
className={({ isActive }) =>
                    `flex items-center gap-3 px-3 py-2.5 rounded-lg text-[13px] font-medium transition-colors ${isActive ? 'bg-gray-100 text-black' : 'text-gray-600 hover:bg-gray-50 hover:text-black'
                    }`
                  }
                >
                  <Building2 className="h-[18px] w-[18px]" />
                  Super Admin
                </NavLink>
              </li>
            )}

            <li className="pt-2">
              <NavLink
                to="/subscription"
                onClick={() => setIsMobileMenuOpen(false)}
                className={({ isActive }) => `flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg text-[13px] font-medium transition-colors ${isActive ? 'bg-gray-100 text-black' : 'text-gray-600 hover:bg-gray-50 hover:text-black'}`}
              >
                <span className="flex items-center gap-3"><CreditCard className="h-[18px] w-[18px]" />Suscripción</span>
                <span className={`rounded-full px-2 py-1 text-[10px] font-bold ${subscription.isTrial ? 'bg-amber-100 text-amber-900' : subscription.isActive ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-800'}`}>
                  {subscription.isFree ? 'Plan de cortesía' : subscription.isTrial ? `${subscription.daysLeft} días` : subscription.isActive ? 'Activa' : 'Vencida'}
                </span>
              </NavLink>
            </li>

            <li className="pt-2">
              <button
                onClick={() => setIsProductsOpen(!isProductsOpen)}
                className="w-full flex items-center justify-between px-3 py-2.5 text-gray-600 hover:bg-gray-50 hover:text-black rounded-lg transition-colors"
              >
                <div className="flex items-center gap-3 text-[13px] font-medium">
                  <Package className="h-[18px] w-[18px]" />
                  Catálogo
                </div>
                {isProductsOpen ? <ChevronDown className="h-[18px] w-[18px]" /> : <ChevronRight className="h-[18px] w-[18px]" />}
              </button>

              {isProductsOpen && (
                <ul className="mt-1 ml-4 pl-4 border-l border-gray-200 space-y-1">
                  <li>
                    <NavLink
                      to="/categories"
                      onClick={() => setIsMobileMenuOpen(false)}
                      className={({ isActive }) =>
                        `flex items-center gap-3 px-3 py-2 rounded-lg text-[12px] font-medium transition-colors ${isActive ? 'bg-gray-100 text-black' : 'text-gray-500 hover:bg-gray-50 hover:text-black'
                        }`
                      }
                    >
                      <Tags className="h-[18px] w-[18px]" />
                      Categorías
                    </NavLink>
                  </li>
                  <li>
                    <NavLink
                      to="/ingredients"
                      onClick={() => setIsMobileMenuOpen(false)}
                      className={({ isActive }) =>
                        `flex items-center gap-3 px-3 py-2 rounded-lg text-[12px] font-medium transition-colors ${isActive ? 'bg-gray-100 text-black' : 'text-gray-500 hover:bg-gray-50 hover:text-black'
                        }`
                      }
                    >
                      <PlusCircle className="h-[18px] w-[18px]" />
                      Ingredientes
                    </NavLink>
                  </li>
                  <li>
                    <NavLink
                      to="/products"
                      onClick={() => setIsMobileMenuOpen(false)}
                      className={({ isActive }) =>
                        `flex items-center gap-3 px-3 py-2 rounded-lg text-[12px] font-medium transition-colors ${isActive ? 'bg-gray-100 text-black' : 'text-gray-500 hover:bg-gray-50 hover:text-black'
                        }`
                      }
                    >
                      <ShoppingBag className="h-[18px] w-[18px]" />
                      Productos
                    </NavLink>
                  </li>
                </ul>
              )}
            </li>

            <li className="pt-2">
              <NavLink
                to="/inventory"
                onClick={() => setIsMobileMenuOpen(false)}
                className={({ isActive }) =>
                  `flex items-center gap-3 px-3 py-2.5 rounded-lg text-[13px] font-medium transition-colors ${isActive ? 'bg-gray-100 text-black' : 'text-gray-600 hover:bg-gray-50 hover:text-black'
                  }`
                }
              >
                <ClipboardList className="h-[18px] w-[18px]" />
                Inventario
              </NavLink>
            </li>

            <li className="pt-2">
              <NavLink
                to="/customers"
                onClick={() => setIsMobileMenuOpen(false)}
                className={({ isActive }) =>
                  `flex items-center gap-3 px-3 py-2.5 rounded-lg text-[13px] font-medium transition-colors ${isActive ? 'bg-gray-100 text-black' : 'text-gray-600 hover:bg-gray-50 hover:text-black'
                  }`
                }
              >
                <Users className="h-[18px] w-[18px]" />
                Clientes
              </NavLink>
            </li>

            <li className="pt-2">
              <NavLink
                to="/expenses"
                onClick={() => setIsMobileMenuOpen(false)}
                className={({ isActive }) =>
                  `flex items-center gap-3 px-3 py-2.5 rounded-lg text-[13px] font-medium transition-colors ${isActive ? 'bg-gray-100 text-black' : 'text-gray-600 hover:bg-gray-50 hover:text-black'
                  }`
                }
              >
                <Wallet className="h-[18px] w-[18px]" />
                Gastos
              </NavLink>
            </li>

            <li className="pt-2">
              <NavLink
                to="/reports"
                onClick={() => setIsMobileMenuOpen(false)}
                className={({ isActive }) =>
                  `flex items-center gap-3 px-3 py-2.5 rounded-lg text-[13px] font-medium transition-colors ${isActive ? 'bg-gray-100 text-black' : 'text-gray-600 hover:bg-gray-50 hover:text-black'
                  }`
                }
              >
                <BarChart3 className="h-[18px] w-[18px]" />
                Reportes
              </NavLink>
            </li>

            {inboxEnabled && (
              <li className="pt-2">
                <NavLink
                  to="/conversations"
                  onClick={() => setIsMobileMenuOpen(false)}
                  className={({ isActive }) =>
                    `flex items-center gap-3 px-3 py-2.5 rounded-lg text-[13px] font-medium transition-colors ${isActive ? 'bg-green-50 text-green-800' : 'text-gray-600 hover:bg-gray-50 hover:text-black'
                    }`
                  }
                >
                  <MessageCircle className="h-[18px] w-[18px]" />
                  Conversaciones
                </NavLink>
              </li>
            )}

            <li className="pt-2">
              <NavLink
                to="/delivery"
                onClick={() => setIsMobileMenuOpen(false)}
                className={({ isActive }) =>
                  `flex items-center gap-3 px-3 py-2.5 rounded-lg text-[13px] font-medium transition-colors ${isActive ? 'bg-gray-100 text-black' : 'text-gray-600 hover:bg-gray-50 hover:text-black'
                  }`
                }
              >
                <Truck className="h-[18px] w-[18px]" />
                Delivery
              </NavLink>
            </li>

            <li className="pt-2">
              <button
                onClick={() => setIsSettingsOpen(!isSettingsOpen)}
                className="w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-[13px] font-medium text-gray-600 hover:bg-gray-50 hover:text-black transition-colors"
              >
                <div className="flex items-center gap-3">
                  <Settings className="h-[18px] w-[18px]" />
                  Configuración
                </div>
                <ChevronDown className={`h-4 w-4 transition-transform ${isSettingsOpen ? "rotate-180" : ""}`} />
              </button>

              {isSettingsOpen && (
                <ul className="mt-1 ml-4 pl-4 border-l border-gray-200 space-y-1">
                  <li>
                    <NavLink
                      to="/settings?tab=general"
                      onClick={() => setIsMobileMenuOpen(false)}
                      className={({ isActive, isPending }) => {
                        const isCurrentTab = window.location.search === '?tab=general' || window.location.search === '';
                        const isSettingsPath = window.location.pathname === '/settings';
                        const isMatch = isSettingsPath && isCurrentTab;
                        return `flex items-center gap-3 px-3 py-2 rounded-lg text-[12px] font-medium transition-colors ${isMatch ? 'bg-gray-100 text-black' : 'text-gray-500 hover:bg-gray-50 hover:text-black'
                          }`;
                      }}
                    >
                      <Store className="h-[18px] w-[18px]" />
                      General
                    </NavLink>
                  </li>
                  <li>
                    <NavLink
                      to="/settings?tab=hours"
                      onClick={() => setIsMobileMenuOpen(false)}
                      className={({ isActive }) => {
                        const isMatch = window.location.pathname === '/settings' && window.location.search === '?tab=hours';
                        return `flex items-center gap-3 px-3 py-2 rounded-lg text-[12px] font-medium transition-colors ${isMatch ? 'bg-gray-100 text-black' : 'text-gray-500 hover:bg-gray-50 hover:text-black'
                          }`;
                      }}
                    >
                      <Clock className="h-[18px] w-[18px]" />
                      Horarios
                    </NavLink>
                  </li>
                  <li>
                    <NavLink
                      to="/settings?tab=staff"
                      onClick={() => setIsMobileMenuOpen(false)}
                      className={({ isActive }) => {
                        const isMatch = window.location.pathname === '/settings' && window.location.search === '?tab=staff';
                        return `flex items-center gap-3 px-3 py-2 rounded-lg text-[12px] font-medium transition-colors ${isMatch ? 'bg-gray-100 text-black' : 'text-gray-500 hover:bg-gray-50 hover:text-black'
                          }`;
                      }}
                    >
                      <User className="h-[18px] w-[18px]" />
                      Equipo
                    </NavLink>
                  </li>
                  <li>
                    <NavLink
                      to="/settings?tab=printers"
                      onClick={() => setIsMobileMenuOpen(false)}
                      className={({ isActive }) => {
                        const isMatch = window.location.pathname === '/settings' && window.location.search === '?tab=printers';
                        return `flex items-center gap-3 px-3 py-2 rounded-lg text-[12px] font-medium transition-colors ${isMatch ? 'bg-gray-100 text-black' : 'text-gray-500 hover:bg-gray-50 hover:text-black'
                          }`;
                      }}
                    >
                      <Printer className="h-[18px] w-[18px]" />
                      Impresoras
                    </NavLink>
                  </li>
                  <li>
                    <NavLink
                      to="/settings?tab=payments"
                      onClick={() => setIsMobileMenuOpen(false)}
                      className={({ isActive }) => {
                        const isMatch = window.location.pathname === '/settings' && window.location.search === '?tab=payments';
                        return `flex items-center gap-3 px-3 py-2 rounded-lg text-[12px] font-medium transition-colors ${isMatch ? 'bg-gray-100 text-black' : 'text-gray-500 hover:bg-gray-50 hover:text-black'
                          }`;
                      }}
                    >
                      <CreditCard className="h-[18px] w-[18px]" />
                      Pasarelas de pago
                    </NavLink>
                  </li>
                  {['owner', 'admin', 'manager'].includes(role) && (
                    <li>
                      <NavLink
                        to="/settings?tab=emails"
                        onClick={() => setIsMobileMenuOpen(false)}
                        className={({ isActive }) => {
                          const isMatch = window.location.pathname === '/settings' && window.location.search === '?tab=emails';
                          return `flex items-center gap-3 px-3 py-2 rounded-lg text-[12px] font-medium transition-colors ${isMatch ? 'bg-gray-100 text-black' : 'text-gray-500 hover:bg-gray-50 hover:text-gray-900'}`;
                        }}
                      >
                        <Mail className="h-[18px] w-[18px]" />
                        Correos
                      </NavLink>
                    </li>
                  )}
                  <li>
                    <NavLink
                      to="/settings?tab=coupons"
                      onClick={() => setIsMobileMenuOpen(false)}
                      className={({ isActive }) => {
                        const isMatch = window.location.pathname === '/settings' && window.location.search === '?tab=coupons';
                        return `flex items-center gap-3 px-3 py-2 rounded-lg text-[12px] font-medium transition-colors ${isMatch ? 'bg-gray-100 text-black' : 'text-gray-500 hover:bg-gray-50 hover:text-black'
                          }`;
                      }}
                    >
                      <Tag className="h-[18px] w-[18px]" />
                      Cupones
                    </NavLink>
                  </li>
                  <li>
                    <NavLink
                      to="/shifts-settings"
                      onClick={() => setIsMobileMenuOpen(false)}
                      className={({ isActive }) =>
                        `flex items-center gap-3 px-3 py-2 rounded-lg text-[12px] font-medium transition-colors ${isActive ? 'bg-gray-100 text-black' : 'text-gray-500 hover:bg-gray-50 hover:text-black'
                        }`
                      }
                    >
                      <DollarSign className="h-[18px] w-[18px]" />
                      Caja y turnos
                    </NavLink>
                  </li>
                  {organization?.dine_in_enabled === true && (
                    <li>
                      <NavLink
                        to="/tables"
                        onClick={() => setIsMobileMenuOpen(false)}
                        className={({ isActive }) =>
                          `flex items-center gap-3 px-3 py-2 rounded-lg text-[12px] font-medium transition-colors ${isActive ? 'bg-gray-100 text-black' : 'text-gray-500 hover:bg-gray-50 hover:text-black'
                          }`
                        }
                      >
                        <LayoutGrid className="h-[18px] w-[18px]" />
                        Zonas y mesas
                      </NavLink>
                    </li>
                  )}
                </ul>
              )}
            </li>
          </ul>
        </nav>

        {/* Footer / Logout */}
        <div className="p-4 border-t shrink-0 flex flex-col gap-2">

          <div className="flex flex-col gap-2 mb-1">
            <NavLink
              to="/pos"
              className={({ isActive }) => `flex items-center gap-3 px-3 py-2.5 w-full rounded-lg text-[13px] font-bold transition-all border ${isActive ? 'bg-gray-100 text-black border-gray-900 shadow-sm' : 'bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100 hover:border-gray-300'
                }`}
            >
              <MonitorPlay className="h-[18px] w-[18px]" />
              Punto de Venta
            </NavLink>
            <NavLink
              to="/kitchen"
              className={({ isActive }) => `flex items-center gap-3 px-3 py-2.5 w-full rounded-lg text-[13px] font-bold transition-all border ${isActive ? 'bg-gray-100 text-black border-gray-900 shadow-sm' : 'bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100 hover:border-gray-300'
                }`}
            >
              <ChefHat className="h-[18px] w-[18px]" />
              Cocina
            </NavLink>
          </div>
          <button
            onClick={() => setConfirmAction('pin')}
            className="flex items-center gap-3 px-3 py-2.5 w-full rounded-lg text-[13px] font-medium text-gray-600 hover:bg-gray-100 transition-colors"
          >
            <KeyRound className="h-[18px] w-[18px]" />
            Cambiar mi PIN
          </button>
          <button
            onClick={() => setConfirmAction('logout')}
            className="flex items-center gap-3 px-3 py-2.5 w-full rounded-lg text-[13px] font-medium text-gray-600 hover:bg-red-50 hover:text-red-600 transition-colors mt-2"
          >
            <LogOut className="h-[18px] w-[18px]" />
            Cerrar Sesión
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 flex flex-col min-w-0 relative">
        {/* Mobile Header OR Desktop Header when sidebar is collapsed */}
        <header className={`${!isSidebarCollapsed ? 'lg:hidden' : 'lg:flex'} bg-white border-b h-16 flex items-center px-4 shrink-0 shadow-sm sticky top-0 z-40`}>
          <IconButton
            onClick={() => {
              if (window.innerWidth >= 1024) toggleSidebar();
              else setIsMobileMenuOpen(true);
            }}
            className="-ml-2 mr-2 text-gray-600 hover:bg-gray-100 transition-colors"
           label="Abrir menú" variant="ghost">
            <Menu className="h-6 w-6" aria-hidden="true" />
          </IconButton>
          <div className="flex flex-col lg:hidden">
            <span className="font-bold text-lg leading-tight">{organization?.name || 'FoodHub'}</span>
            <span className="text-[10px] text-gray-500 leading-none">Tuviste {todayVisits} Visitas hoy</span>
          </div>
          <div className="flex-1" />
          {isDashboard && (
            <div className="flex items-center gap-2 lg:hidden">
              <PrepTimeSelector compact iconOnly />
              <StockNotifications />
            </div>
          )}
        </header>

        {/* General scroll container — único scroll de la app */}
        <div
          className={`min-h-0 flex-1 overflow-y-auto overscroll-contain relative touch-pan-y [\\-webkit-overflow-scrolling:touch] ${isMobileMenuOpen ? 'overflow-hidden' : ''}`}
        >
          <Breadcrumbs
            items={getBreadcrumbs(location.pathname, location.search)}
            className="mx-auto w-full max-w-[1280px] px-6 pt-4 md:px-8"
          />
          <Outlet />
        </div>
      </main>
      {(isSuperAdmin || role === 'owner') && <FeedbackBubble />}

      <ConfirmModal
        isOpen={confirmAction === 'pin'}
        onClose={() => setConfirmAction(null)}
        onConfirm={runConfirmAction}
        icon={KeyRound}
        title="¿Cambiar tu PIN?"
        description="Serás redirigido para definir un nuevo PIN de acceso."
        confirmLabel="Cambiar PIN"
      />

      <ConfirmModal
        isOpen={confirmAction === 'logout'}
        onClose={() => setConfirmAction(null)}
        onConfirm={runConfirmAction}
        icon={LogOut}
        title="¿Cerrar sesión?"
        description="Tendrás que volver a ingresar con tu PIN."
        confirmLabel="Cerrar sesión"
        confirmVariant="destructive"
      />
    </div>
  );
};

export default Layout;
