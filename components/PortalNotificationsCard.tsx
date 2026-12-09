'use client';

import React from 'react';
import { Bell } from 'lucide-react';
import {
  markAllNotificationsAsReadForPortal,
  markNotificationAsRead,
} from '@/lib/workflows/notifications';
import type { NotificationRecord, PortalType } from '@/types/drishti';

interface PortalNotificationsCardProps {
  portal: PortalType;
  title: string;
  emptyText: string;
  notifications: NotificationRecord[];
  onRefresh: () => Promise<void>;
}

/**
 * Shared notification inbox card for both User 1 (Owner) and User 2 (Finder) portals.
 */
export function PortalNotificationsCard({
  portal,
  title,
  emptyText,
  notifications,
  onRefresh,
}: PortalNotificationsCardProps) {
  const unreadCount = notifications.filter((n) => !n.read).length;

  return (
    <section
      id="portal-notifications"
      className="rounded-2xl border border-[#D8CFC0] bg-white p-5 shadow-xs space-y-3"
    >
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Bell className="h-4 w-4 text-[#111111]" aria-hidden={true} />
          <h2 className="text-base font-bold text-[#111111]">{title}</h2>
        </div>
        {unreadCount > 0 && (
          <button
            type="button"
            onClick={async () => {
              await markAllNotificationsAsReadForPortal(portal);
              await onRefresh();
            }}
            className="text-xs font-semibold text-[#111111] hover:underline"
          >
            Mark all read
          </button>
        )}
      </div>

      {notifications.length === 0 ? (
        <p className="text-xs text-[#4A453C]">{emptyText}</p>
      ) : (
        <ul className="space-y-2">
          {notifications.map((n) => (
            <li
              key={n.id}
              className={`rounded-xl border p-3 text-xs flex items-start justify-between gap-2 ${
                n.read ? 'border-[#D8CFC0] bg-[#FAF7F0]' : 'border-[#C9BFA9] bg-[#FAF7F0]'
              }`}
            >
              <div className="space-y-0.5">
                <p className="font-bold text-[#111111]">{n.title}</p>
                <p className="text-[#4A453C]">{n.message}</p>
              </div>
              {!n.read && (
                <button
                  type="button"
                  onClick={async () => {
                    await markNotificationAsRead(n.id);
                    await onRefresh();
                  }}
                  className="text-[11px] font-semibold text-[#111111] hover:underline shrink-0"
                >
                  Mark read
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
