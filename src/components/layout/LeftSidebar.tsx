import React from 'react';
import { motion } from 'framer-motion';
import {
  BrainCircuit,
  CalendarCheck,
  ChevronLeft,
  ChevronRight,
  Compass,
  Cpu,
  Eye,
  History,
  Layers,
  Pill,
  Radio,
  Settings,
  Shield,
  X,
} from 'lucide-react';
import { NAV_ITEMS } from '../../config/mockData';
import { AgentXLogo } from '../common/AgentXLogo';
import { useAgentX } from '../../state/AgentXContext';
import type { NavSectionId } from '../../types/agentx';

const NAV_ICONS: Record<NavSectionId, React.ReactNode> = {
  'command-center': <Compass className="h-[18px] w-[18px]" />,
  'daily-assistant': <CalendarCheck className="h-[18px] w-[18px]" />,
  'student-autopilot': <Cpu className="h-[18px] w-[18px]" />,
  'agent-workspace': <Layers className="h-[18px] w-[18px]" />,
  vision: <Eye className="h-[18px] w-[18px]" />,
  'medi-lens': <Pill className="h-[18px] w-[18px]" />,
  'scam-guard': <Shield className="h-[18px] w-[18px]" />,
  'task-history': <History className="h-[18px] w-[18px]" />,
  memory: <BrainCircuit className="h-[18px] w-[18px]" />,
  settings: <Settings className="h-[18px] w-[18px]" />,
};

interface SidebarContentProps {
  collapsed: boolean;
  onCloseMobile?: () => void;
}

const SidebarContent: React.FC<SidebarContentProps> = ({ collapsed, onCloseMobile }) => {
  const {
    authSession,
    activeNav,
    setActiveNav,
    scamGuardOpen,
    setScamGuardOpen,
    openScamGuard,
    visionOpen,
    setVisionOpen,
    openVisionWorkspace,
    dailyAssistantOpen,
    setDailyAssistantOpen,
    openDailyAssistant,
    mediLensOpen,
    setMediLensOpen,
    openMediLens,
    toggleSidebar,
    enterLiveMode,
    theme,
  } = useAgentX();

  const handleNavClick = (id: NavSectionId) => {
    if (id === 'scam-guard') {
      openScamGuard();
    } else if (id === 'vision') {
      openVisionWorkspace(null);
    } else if (id === 'daily-assistant') {
      openDailyAssistant();
    } else if (id === 'medi-lens') {
      openMediLens('overview');
    } else {
      setScamGuardOpen(false);
      setVisionOpen(false);
      setDailyAssistantOpen(false);
      setMediLensOpen(false);
      setActiveNav(id);
    }
    if (onCloseMobile) onCloseMobile();
  };

  const handleLaunchLive = () => {
    if (onCloseMobile) onCloseMobile();
    enterLiveMode();
  };

  return (
    <div className="flex h-full flex-col justify-between p-3.5">
      <div>
        {/* Brand Header */}
        <div className="mb-6 flex items-center justify-between gap-2 px-1.5 pt-1">
          <div className="flex items-center gap-3 overflow-hidden">
            <AgentXLogo size="sm" showWordmark={!collapsed} />
          </div>

          {/* Desktop collapse button / Mobile close */}
          {onCloseMobile ? (
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="Close navigation"
              className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          ) : (
            <button
              type="button"
              onClick={toggleSidebar}
              aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              className="hidden rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-white/10 hover:text-white lg:inline-flex"
            >
              {collapsed ? (
                <ChevronRight className="h-4 w-4" />
              ) : (
                <ChevronLeft className="h-4 w-4" />
              )}
            </button>
          )}
        </div>

        {/* Prominent AgentX Live Launch Button */}
        <button
          type="button"
          onClick={handleLaunchLive}
          title={collapsed ? 'AgentX Live' : undefined}
          className="mb-4 flex w-full items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-semibold text-white transition-all hover:brightness-110"
          style={{
            background: `linear-gradient(135deg, rgba(${theme.accentRgb}, 0.35), rgba(${theme.secondaryRgb}, 0.25))`,
            borderColor: `rgba(${theme.accentRgb}, 0.55)`,
            boxShadow: `0 0 22px -6px rgba(${theme.accentRgb}, 0.55)`,
          }}
        >
          <Radio className="h-4 w-4 shrink-0" style={{ color: theme.secondaryHex }} />
          {!collapsed && <span>AgentX Live</span>}
        </button>

        {/* Navigation Links */}
        <nav className="space-y-1.5" aria-label="Main Navigation">
          {NAV_ITEMS.map((item) => {
            const isActive =
              item.id === 'scam-guard'
                ? scamGuardOpen && activeNav === 'command-center'
                : item.id === 'vision'
                ? visionOpen && activeNav === 'command-center'
                : item.id === 'daily-assistant'
                ? dailyAssistantOpen && activeNav === 'command-center'
                : item.id === 'medi-lens'
                ? mediLensOpen && activeNav === 'command-center'
                : activeNav === item.id &&
                  !(
                    item.id === 'command-center' &&
                    (scamGuardOpen || visionOpen || dailyAssistantOpen || mediLensOpen)
                  );
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavClick(item.id)}
                title={collapsed ? item.label : undefined}
                className={`group relative flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-medium transition-all ${
                  isActive ? 'text-white' : 'text-slate-400 hover:bg-white/[0.04] hover:text-slate-200'
                }`}
              >
                {isActive && (
                  <motion.span
                    layoutId="sidebar-active-indicator"
                    transition={{ type: 'spring', stiffness: 380, damping: 32 }}
                    className="absolute inset-0 rounded-xl border"
                    style={{
                      background: `linear-gradient(90deg, rgba(${theme.accentRgb}, 0.2), rgba(${theme.secondaryRgb}, 0.08))`,
                      borderColor: `rgba(${theme.accentRgb}, 0.38)`,
                    }}
                  />
                )}

                <span
                  className="relative z-10 shrink-0 transition-colors"
                  style={{ color: isActive ? theme.secondaryHex : undefined }}
                >
                  {NAV_ICONS[item.id]}
                </span>

                {!collapsed && (
                  <span className="relative z-10 truncate">{item.label}</span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Footer Demo Mode Pill */}
      <div className="pt-4">
        <div
          className={`rounded-xl border border-white/[0.07] bg-white/[0.025] p-2.5 ${
            collapsed ? 'flex justify-center' : ''
          }`}
        >
          {collapsed ? (
            <span
              title="Demo Mode Active"
              className="h-2.5 w-2.5 rounded-full"
              style={{
                backgroundColor: theme.secondaryHex,
                boxShadow: `0 0 8px ${theme.secondaryHex}`,
              }}
            />
          ) : (
            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <span className="font-mono-tech text-[10px] font-medium tracking-wider text-slate-300 uppercase">
                  {authSession?.mode === 'authenticated'
                    ? 'Live Cloud Connected'
                    : 'Guest Mode (Offline)'}
                </span>
                <span
                  className="h-2 w-2 rounded-full"
                  style={{
                    backgroundColor: theme.secondaryHex,
                    boxShadow: `0 0 8px ${theme.secondaryHex}`,
                  }}
                />
              </div>
              <p className="text-[11px] leading-snug text-slate-500">
                {authSession?.mode === 'authenticated'
                  ? 'Synced with AgentX Supabase Edge Functions.'
                  : 'Limited offline preview. Sign in for live AI & sync.'}
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export const LeftSidebar: React.FC = () => {
  const {
    isSidebarCollapsed,
    isMobileNavOpen,
    setMobileNavOpen,
    activeNav,
    homepageStyle,
  } = useAgentX();

  const inStudio = activeNav === 'command-center' && homepageStyle === 'virtual-world';

  return (
    <>
      {/* Desktop Compact Navigation Rail (expandable) */}
      <motion.aside
        animate={{ width: isSidebarCollapsed ? 68 : 236 }}
        transition={{ type: 'spring', stiffness: 320, damping: 32 }}
        className={`relative z-20 hidden h-full shrink-0 flex-col rounded-2xl border backdrop-blur-xl transition-colors duration-500 lg:flex ${
          inStudio
            ? 'border-white/[0.08] bg-[#0e0b16]/72 shadow-[0_20px_50px_rgba(0,0,0,0.55)]'
            : 'glass-panel'
        }`}
      >
        <SidebarContent collapsed={isSidebarCollapsed} />
      </motion.aside>

      {/* Mobile Drawer */}
      {isMobileNavOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-sm"
            onClick={() => setMobileNavOpen(false)}
          />
          <motion.aside
            initial={{ x: -280 }}
            animate={{ x: 0 }}
            exit={{ x: -280 }}
            transition={{ type: 'spring', stiffness: 360, damping: 34 }}
            className="glass-panel relative z-10 h-full w-72 rounded-r-2xl"
          >
            <SidebarContent
              collapsed={false}
              onCloseMobile={() => setMobileNavOpen(false)}
            />
          </motion.aside>
        </div>
      )}
    </>
  );
};
