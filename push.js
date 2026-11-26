// Erinnerungen: Benachrichtigungen auf diesem Gerät an- und abmelden
import { VAPID_PUBLIC_KEY } from './push-key.js';

let C;
export function setup(ctx) { C = ctx; }

const isIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
export const supported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

function keyToBytes(b64) {
  const pad = '='.repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

// 'on' | 'off' | 'denied' | 'unsupported' | 'ios-install'
export async function status() {
  if (!supported()) return isIOS() && !isStandalone() ? 'ios-install' : 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  const reg = await navigator.serviceWorker.ready;
  const sub = await reg.pushManager.getSubscription();
  return sub && Notification.permission === 'granted' ? 'on' : 'off';
}

export async function enable() {
  if (!supported()) {
    C.toast(isIOS() ? 'Auf dem iPhone erst „Zum Home-Bildschirm“ hinzufügen und die App von dort öffnen' : 'Dieses Gerät unterstützt keine Benachrichtigungen', 4500);
    return false;
  }
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') { C.toast('Benachrichtigungen wurden nicht erlaubt', 3500); return false; }
  const reg = await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyToBytes(VAPID_PUBLIC_KEY) });
  const j = sub.toJSON();
  const { error } = await C.sb.from('push_subscriptions').upsert({
    endpoint: j.endpoint,
    user_id: C.state.me.id,
    p256dh: j.keys.p256dh,
    auth: j.keys.auth,
    user_agent: navigator.userAgent.slice(0, 200),
  }, { onConflict: 'endpoint' });
  if (error) { C.fail(error); return false; }
  C.toast('Erinnerungen sind an 🔔');
  return true;
}

export async function disable() {
  if (!supported()) return;
  const reg = await navigator.serviceWorker.ready;
  const sub = await reg.pushManager.getSubscription();
  if (sub) {
    await C.sb.from('push_subscriptions').delete().eq('endpoint', sub.endpoint);
    await sub.unsubscribe();
  }
  C.toast('Erinnerungen auf diesem Gerät aus');
}

export async function test() {
  const reg = await navigator.serviceWorker.ready;
  await reg.showNotification('FamilienApp', { body: 'So sehen Erinnerungen aus 👋', icon: 'icons/icon-192.png', badge: 'icons/icon-192.png' });
}
