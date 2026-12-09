import { getDb, getPortalParticipantId } from '@/lib/storage/db';
import { broadcastDrishtiEvent } from '@/lib/sync/cross-tab';
import type {
  NotificationEventType,
  NotificationRecord,
  PortalType,
} from '@/types/drishti';

export interface CreateNotificationInput {
  dedupeKey: string;
  recipientPortal: PortalType;
  eventType: NotificationEventType;
  title: string;
  message: string;
  relatedId: string;
}

export async function createNotificationIfUnique(
  input: CreateNotificationInput
): Promise<{ created: boolean; notification: NotificationRecord }> {
  const db = getDb();
  const existing = await db.notifications
    .where('dedupeKey')
    .equals(input.dedupeKey)
    .first();

  if (existing) {
    return { created: false, notification: existing };
  }

  const record: NotificationRecord = {
    id: `notif-${crypto.randomUUID()}`,
    dedupeKey: input.dedupeKey,
    recipientPortal: input.recipientPortal,
    recipientParticipantId: getPortalParticipantId(input.recipientPortal),
    eventType: input.eventType,
    title: input.title,
    message: input.message,
    relatedId: input.relatedId,
    read: false,
    createdAt: new Date().toISOString(),
  };

  await db.notifications.add(record);
  broadcastDrishtiEvent('NOTIFICATION_CREATED', record.id, record.title);
  return { created: true, notification: record };
}

export async function markNotificationAsRead(id: string): Promise<void> {
  const db = getDb();
  await db.notifications.update(id, { read: true });
}

export async function markAllNotificationsAsReadForPortal(
  portal: PortalType
): Promise<void> {
  const db = getDb();
  const unread = await db.notifications
    .filter((n) => n.recipientPortal === portal && !n.read)
    .toArray();
  await db.transaction('rw', db.notifications, async () => {
    for (const item of unread) {
      await db.notifications.update(item.id, { read: true });
    }
  });
}
