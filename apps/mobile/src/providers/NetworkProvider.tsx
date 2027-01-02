import NetInfo from '@react-native-community/netinfo';
import { onlineManager } from '@tanstack/react-query';
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { reconnectRealtime } from '@vacationist/api';
import { resolveOnline, getInitialOnlineStatus } from '../hooks/netInfoUtils';
import { subscribeTransientOffline } from '../utils/queryClient';
import { refreshAndResumeMutations } from '../utils/replayQueue';

const NetworkContext = createContext<boolean | null>(null);
const RECOVERY_PROBE_DELAYS_MS = [5_000, 15_000, 30_000] as const;

export function NetworkProvider({ children }: { children: ReactNode }) {
  const [isConnected, setIsConnected] = useState<boolean | null>(null);
  const wasOnlineRef = useRef<boolean | null>(null);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const recoveryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const recoveryAttemptRef = useRef(0);

  useEffect(() => {
    function clearRecoveryTimer() {
      if (recoveryTimerRef.current) {
        clearTimeout(recoveryTimerRef.current);
        recoveryTimerRef.current = null;
      }
      recoveryAttemptRef.current = 0;
    }

    function handleReconnect() {
      if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = setTimeout(() => {
        reconnectRealtime();
        void refreshAndResumeMutations('always');
      }, 1000);
    }

    function applyOnline(online: boolean) {
      const prev = wasOnlineRef.current;
      wasOnlineRef.current = online;
      setIsConnected(online);
      onlineManager.setOnline(online);
      if (online) {
        clearRecoveryTimer();
        if (prev === false) handleReconnect();
      }
    }

    function scheduleRecoveryProbe() {
      if (recoveryTimerRef.current) return;
      const attempt = recoveryAttemptRef.current;
      if (attempt >= RECOVERY_PROBE_DELAYS_MS.length) return;
      const delay = RECOVERY_PROBE_DELAYS_MS[attempt]!;
      recoveryAttemptRef.current = attempt + 1;
      recoveryTimerRef.current = setTimeout(() => {
        recoveryTimerRef.current = null;
        void NetInfo.fetch()
          .then((state) => {
            if (resolveOnline(state)) {
              applyOnline(true);
            } else {
              scheduleRecoveryProbe();
            }
          })
          .catch(() => {
            scheduleRecoveryProbe();
          });
      }, delay);
    }

    const unsubscribeTransient = subscribeTransientOffline(() => {
      // Flip edge detector so the next online NetInfo event (or recovery probe)
      // genuinely fires handleReconnect() instead of stalling offline forever.
      wasOnlineRef.current = false;
      setIsConnected(false);
      scheduleRecoveryProbe();
    });

    let listenerFired = false;

    getInitialOnlineStatus().then((online) => {
      if (!listenerFired) applyOnline(online);
    }).catch(() => {});

    const unsubscribe = NetInfo.addEventListener((state) => {
      listenerFired = true;
      applyOnline(resolveOnline(state));
    });

    return () => {
      unsubscribeTransient();
      unsubscribe();
      clearRecoveryTimer();
      if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
    };
  }, []);

  return <NetworkContext.Provider value={isConnected}>{children}</NetworkContext.Provider>;
}

export function useNetworkStatus(): { isConnected: boolean | null } {
  return { isConnected: useContext(NetworkContext) };
}
