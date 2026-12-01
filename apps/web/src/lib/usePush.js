import { useEffect, useState, useCallback } from "react";
import { api } from "@/lib/api";
import { toast } from "sonner";

// Convert base64 URL to Uint8Array.
function urlBase64ToUint8Array(base64String) {
  if (!base64String) return new Uint8Array();
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = window.atob(base64);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

export function usePush(user) {
  const [supported, setSupported] = useState(false);
  const [permission, setPermission] = useState(
    typeof Notification !== "undefined" ? Notification.permission : "default"
  );
  const [config, setConfig] = useState({ enabled: false, public_key: null });
  const [subscribed, setSubscribed] = useState(false);

  useEffect(() => {
    const hasNotification = typeof window !== "undefined" && "Notification" in window;
    const hasSW = typeof navigator !== "undefined" && "serviceWorker" in navigator;
    const hasPush = typeof window !== "undefined" && "PushManager" in window;
    setSupported(hasNotification && hasSW && hasPush);

    api.get("/push/config")
      .then((r) => setConfig(r.data || { enabled: false, public_key: null }))
      .catch(() => setConfig({ enabled: false, public_key: null }));

    if (hasSW && hasPush) {
      navigator.serviceWorker.ready
        .then((reg) => reg.pushManager.getSubscription())
        .then((sub) => setSubscribed(Boolean(sub)))
        .catch(() => setSubscribed(false));
    }
  }, []);

  const enable = useCallback(async () => {
    if (!user) {
      toast.error("Silakan login untuk mengaktifkan notifikasi push.");
      return;
    }
    if (!supported || !config?.enabled || !config?.public_key) {
      toast.error("Layanan push notification belum dikonfigurasi atau tidak didukung perangkat ini.");
      return;
    }

    try {
      const perm = await Notification.requestPermission();
      setPermission(perm);
      if (perm !== "granted") {
        toast.error("Izin notifikasi belum diberikan.");
        return;
      }

      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(config.public_key),
      });

      try {
        await api.post("/push/subscribe", sub.toJSON());
      } catch (error) {
        await sub.unsubscribe().catch(() => {});
        throw error;
      }

      setSubscribed(true);
      toast.success("Notifikasi push berhasil diaktifkan.");
    } catch (error) {
      toast.error(error?.response?.data?.detail || error?.message || "Gagal mengaktifkan notifikasi push.");
    }
  }, [user, permission, config, supported]);

  const disable = useCallback(async () => {
    try {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      if (sub) {
        await api.post("/push/unsubscribe", sub.toJSON());
        await sub.unsubscribe();
      }
      setSubscribed(false);
      toast.info("Notifikasi push dinonaktifkan.");
    } catch (error) {
      toast.error(error?.response?.data?.detail || error?.message || "Gagal menonaktifkan notifikasi push.");
    }
  }, []);

  const sendTest = useCallback(async () => {
    try {
      const response = await api.post("/push/test");
      toast.success(response.data?.message || "Notifikasi uji berhasil dikirim.");
    } catch (error) {
      toast.error(error?.response?.data?.detail || error?.message || "Notifikasi uji tidak dapat dikirim.");
    }
  }, []);

  return { supported, permission, enabled: config?.enabled === true, subscribed, enable, disable, sendTest };
}
