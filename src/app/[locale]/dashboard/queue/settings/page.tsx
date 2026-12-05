'use client';
import dynamic from 'next/dynamic';
const QueueSettingsPage = dynamic(() =>
  import('@/features/queue/pages/QueueSettingsPage').then((m) => m.QueueSettingsPage)
);
export default function Page() {
  return <QueueSettingsPage />;
}
