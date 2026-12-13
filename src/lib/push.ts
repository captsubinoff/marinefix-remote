import { supabase } from './supabase';

const KEY = import.meta.env.VITE_VAPID_PUBLIC_KEY;

function b64ToBytes(b64: string) {
  const pad = '='.repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

/** Ask permission and register this device for push notifications. */
export async function enablePush(userId: string): Promise<string> {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) return 'This device or browser does not support push notifications. On iPhone and iPad, add the app to the home screen first.';
  if (!KEY) return 'Push notifications are not set up on the server yet.';
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') return 'Notifications were not allowed. You can allow them in the browser settings.';
  const reg = await navigator.serviceWorker.ready;
  const sub = (await reg.pushManager.getSubscription()) || (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(KEY) }));
  const j = sub.toJSON();
  const { error } = await supabase.from('push_subscriptions').upsert({ endpoint: j.endpoint, user_id: userId, p256dh: j.keys?.p256dh, auth: j.keys?.auth });
  return error ? error.message : 'Notifications are on for this device.';
}
