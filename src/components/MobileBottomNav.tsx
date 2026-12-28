import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Home, Briefcase, Image as ImageIcon, Gift, User } from 'lucide-react';
import { useAuth, isAdminRoleValue } from '../context/AuthContext';

export const MobileBottomNav: React.FC = () => {
  const { currentUser, userProfile } = useAuth();
  const location = useLocation();
  const pathname = location.pathname;

  const isAdminUser = isAdminRoleValue(userProfile?.role);
  const accountRoute = currentUser
    ? isAdminUser
      ? '/admin/dashboard'
      : '/customer/dashboard'
    : '/login';

  const navItems = [
    {
      label: 'Home',
      path: '/',
      icon: Home,
      isActive: pathname === '/'
    },
    {
      label: 'Services',
      path: '/services',
      icon: Briefcase,
      isActive: pathname.startsWith('/services') || pathname.startsWith('/packages')
    },
    {
      label: 'Gallery',
      path: '/gallery',
      icon: ImageIcon,
      isActive: pathname.startsWith('/gallery') || pathname.startsWith('/portfolio')
    },
    {
      label: 'Frames & Gifts',
      path: '/store',
      icon: Gift,
      isActive:
        pathname.startsWith('/store') || pathname.startsWith('/photo-frames-gifts')
    },
    {
      label: 'Account',
      path: accountRoute,
      icon: User,
      isActive:
        pathname.startsWith('/login') ||
        pathname.startsWith('/register') ||
        pathname.startsWith('/customer') ||
        pathname.startsWith('/admin')
    }
  ];

  return (
    <nav
      aria-label="Mobile bottom navigation"
      className="fixed bottom-0 inset-x-0 z-40 md:hidden print:hidden bg-[#111111]/95 backdrop-blur-xl border-t border-white/10 shadow-[0_-8px_30px_rgba(0,0,0,0.65)] pb-[env(safe-area-inset-bottom)]"
    >
      <div className="grid grid-cols-5 h-[62px] max-w-lg mx-auto">
        {navItems.map((item) => {
          const Icon = item.icon;
          return (
            <Link
              key={item.label}
              to={item.path}
              aria-current={item.isActive ? 'page' : undefined}
              className={`relative flex flex-col items-center justify-center gap-1 px-0.5 transition-colors select-none ${
                item.isActive
                  ? 'text-[#D4AF37]'
                  : 'text-neutral-400 active:text-white hover:text-neutral-200'
              }`}
            >
              {item.isActive && (
                <span className="absolute top-0 left-1/2 -translate-x-1/2 w-8 h-[2px] rounded-full bg-[#D4AF37]" />
              )}
              <Icon className="h-[19px] w-[19px] shrink-0" />
              <span className="text-[9.5px] sm:text-[10px] leading-[1.1] font-medium tracking-tight text-center">
                {item.label}
              </span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
};
