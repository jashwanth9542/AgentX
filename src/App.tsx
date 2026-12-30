import React from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { CommandActionOverlays } from './components/companion/CommandActionOverlays';
import { CompanionStage } from './components/companion/CompanionStage';
import { EasyModeBar } from './components/companion/EasyModeBar';
import { OnboardingFlow } from './components/auth/OnboardingFlow';
import { WelcomeScreen } from './components/auth/WelcomeScreen';
import { LeftSidebar } from './components/layout/LeftSidebar';
import { MobileHeader } from './components/layout/MobileHeader';
import { RightActivityPanel } from './components/layout/RightActivityPanel';
import { AgentXLiveView } from './components/live/AgentXLiveView';
import { CinematicIntro } from './components/common/CinematicIntro';
import { ErrorBoundary } from './components/common/ErrorBoundary';
import { DynamicWorldsBackground } from './components/live/DynamicWorldsBackground';
import { ReminderToast } from './components/room/ReminderToast';
import { VirtualHangoutRoom } from './components/room/VirtualHangoutRoom';
import { SecondarySectionView } from './components/views/SecondarySectionView';
import { AgentXProvider, useAgentX } from './state/AgentXContext';

const AgentXShell: React.FC = () => {
  const {
    activeNav,
    isLiveMode,
    homepageStyle,
    isStudioFullscreen,
    authSession,
    showOnboarding,
    handleAuthenticatedSession,
    handleContinueAsGuest,
    completeOnboarding,
  } = useAgentX();

  if (!authSession) {
    return (
      <WelcomeScreen
        onAuthenticated={handleAuthenticatedSession}
        onContinueAsGuest={handleContinueAsGuest}
      />
    );
  }

  if (showOnboarding) {
    return (
      <OnboardingFlow
        isGuest={authSession.mode === 'guest'}
        onComplete={completeOnboarding}
      />
    );
  }

  return (
    <div className="relative flex h-screen w-full flex-col overflow-hidden">
      <CinematicIntro />
      <ReminderToast />
      <CommandActionOverlays />
      <EasyModeBar />
      <DynamicWorldsBackground variant={isLiveMode ? 'live' : 'command-center'} />

      <AnimatePresence mode="wait">
        {isLiveMode ? (
          <ErrorBoundary key="live-eb" fallbackTitle="AgentX Live encountered an error">
            <AgentXLiveView key="agentx-live" />
          </ErrorBoundary>
        ) : (
          <motion.div
            key="agentx-dashboard"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.25 }}
            className={`relative z-10 flex h-full w-full flex-col lg:flex-row ${
              isStudioFullscreen ? 'gap-0 p-0' : 'gap-3 p-3 sm:p-4 lg:gap-4 lg:p-5'
            }`}
          >
            {!isStudioFullscreen && <MobileHeader />}

            {!isStudioFullscreen && <LeftSidebar />}

            <main
              className={`relative flex min-h-0 flex-1 flex-col overflow-hidden ${
                isStudioFullscreen
                  ? ''
                  : activeNav === 'command-center'
                  ? 'rounded-2xl'
                  : 'glass-panel rounded-2xl'
              }`}
            >
              <ErrorBoundary fallbackTitle="Workspace view encountered an error">
                {activeNav === 'command-center' ? (
                  homepageStyle === 'virtual-world' ? (
                    <VirtualHangoutRoom />
                  ) : (
                    <CompanionStage />
                  )
                ) : (
                  <SecondarySectionView />
                )}
              </ErrorBoundary>
            </main>

            <RightActivityPanel />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

export function App() {
  return (
    <AgentXProvider>
      <AgentXShell />
    </AgentXProvider>
  );
}

export default App;
