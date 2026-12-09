import type { CrossTabEventType, CrossTabSyncMessage } from '@/types/drishti';

const CHANNEL_NAME = 'drishti_sync_channel';
const FALLBACK_STORAGE_KEY = 'drishti_sync_ping';

let cachedTabId: string | null = null;
function getTabId(): string {
  if (!cachedTabId) {
    cachedTabId =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `tab-${Math.random().toString(36).slice(2, 10)}`;
  }
  return cachedTabId;
}

type SyncListener = (msg: CrossTabSyncMessage) => void;
const localListeners = new Set<SyncListener>();

let sharedChannel: BroadcastChannel | null = null;
function getBroadcastChannel(): BroadcastChannel | null {
  if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') {
    return null;
  }
  if (!sharedChannel) {
    sharedChannel = new BroadcastChannel(CHANNEL_NAME);
  }
  return sharedChannel;
}

export function broadcastDrishtiEvent(
  type: CrossTabEventType,
  relatedId?: string,
  summary?: string
): CrossTabSyncMessage {
  const message: CrossTabSyncMessage = {
    type,
    sourceTabId: getTabId(),
    relatedId,
    summary,
    timestamp: new Date().toISOString(),
  };

  for (const listener of localListeners) {
    try {
      listener(message);
    } catch {
      // Ignore individual subscriber failure
    }
  }

  const channel = getBroadcastChannel();
  if (channel) {
    try {
      channel.postMessage(message);
    } catch {
      // Ignore closed channel
    }
  } else if (typeof window !== 'undefined') {
    // Fallback ping if BroadcastChannel is unavailable
    try {
      window.localStorage.setItem(FALLBACK_STORAGE_KEY, JSON.stringify(message));
    } catch {
      // Ignore storage error
    }
  }

  return message;
}

export function subscribeCrossTabEvents(
  onSyncEvent: (msg: CrossTabSyncMessage | null) => void
): () => void {
  if (typeof window === 'undefined') return () => {};

  const localWrapper: SyncListener = (msg) => onSyncEvent(msg);
  localListeners.add(localWrapper);

  const channel = getBroadcastChannel();
  const handleChannelMessage = (event: MessageEvent<CrossTabSyncMessage>) => {
    if (event.data && event.data.sourceTabId !== getTabId()) {
      onSyncEvent(event.data);
    }
  };
  if (channel) {
    channel.addEventListener('message', handleChannelMessage);
  }

  const handleStorage = (event: StorageEvent) => {
    if (event.key === FALLBACK_STORAGE_KEY && event.newValue) {
      try {
        const msg = JSON.parse(event.newValue) as CrossTabSyncMessage;
        if (msg.sourceTabId !== getTabId()) {
          onSyncEvent(msg);
        }
      } catch {
        onSyncEvent(null);
      }
    }
  };

  const handleFocusOrVisible = () => {
    if (document.visibilityState === 'visible') {
      onSyncEvent(null);
    }
  };

  window.addEventListener('storage', handleStorage);
  window.addEventListener('focus', handleFocusOrVisible);
  document.addEventListener('visibilitychange', handleFocusOrVisible);

  return () => {
    localListeners.delete(localWrapper);
    if (channel) {
      channel.removeEventListener('message', handleChannelMessage);
    }
    window.removeEventListener('storage', handleStorage);
    window.removeEventListener('focus', handleFocusOrVisible);
    document.removeEventListener('visibilitychange', handleFocusOrVisible);
  };
}
