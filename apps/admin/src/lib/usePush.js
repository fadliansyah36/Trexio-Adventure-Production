import { useEffect, useState, useCallback } from "react";
import { api } from "@/lib/api";
import { toast } from "sonner";

function urlBase64ToUint8Array(base64String) {
  if (!base64String) throw new Error("Kunci VAPID belum dikonfigurasi.");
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
    const hasPush = typeof window !== "undefined"
      && "serviceWorker" in navigator
      && "PushManager" in window;
    setSupported(hasNotification && hasPush);

    let active = true;
    api.get("/push/config")
      .then((response) => {
        if (active && response.data) setConfig(response.data);
      })
      .catch((error) => {
        if (active) setConfig({ enabled: false, public_key: null });
        console.error("[Push] Server configuration unavailable:", error);
      });

    if (hasPush) {
      navigator.serviceWorker.ready
        .then((registration) => registration.pushManager.getSubscription())
        .then((subscription) => {
          if (active) setSubscribed(Boolean(subscription));
        })
        .catch((error) => console.error("[Push] Subscription status unavailable:", error));
    }

    return () => { active = false; };
  }, []);

  const enable = useCallback(async () => {
    if (!user) {
      toast.error("Silakan login untuk mengaktifkan notifikasi push.");
      return;
    }
    if (!supported || !config?.enabled || !config?.public_key) {
      toast.error("Push notification belum dikonfigurasi oleh server.");
      return;
    }

    let createdSubscription = null;
    try {
      let nextPermission = permission;
      if (typeof Notification !== "undefined" && nextPermission !== "granted") {
        nextPermission = await Notification.requestPermission();
        setPermission(nextPermission);
      }
      if (nextPermission !== "granted") {
        throw new Error("Izin notifikasi belum diberikan.");
      }

      const registration = await navigator.serviceWorker.ready;
      let subscription = await registration.pushManager.getSubscription();
      if (!subscription) {
        subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(config.public_key),
        });
        createdSubscription = subscription;
      }

      await api.post("/push/subscribe", subscription.toJSON());
      setSubscribed(true);
      toast.success("Notifikasi push berhasil diaktifkan.");
    } catch (error) {
      if (createdSubscription) {
        await createdSubscription.unsubscribe().catch(() => {});
      }
      setSubscribed(false);
      toast.error(error.response?.data?.detail || error.message || "Gagal mengaktifkan notifikasi push.");
    }
  }, [user, supported, config, permission]);

  const disable = useCallback(async () => {
    try {
      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.getSubscription();
      if (subscription) {
        await api.post("/push/unsubscribe", subscription.toJSON());
        await subscription.unsubscribe();
      }
      setSubscribed(false);
      toast.info("Notifikasi push dinonaktifkan.");
    } catch (error) {
      toast.error(error.response?.data?.detail || error.message || "Gagal menonaktifkan notifikasi push.");
    }
  }, []);

  const sendTest = useCallback(async () => {
    if (!subscribed) {
      toast.error("Aktifkan notifikasi push sebelum mengirim pengujian.");
      return;
    }
    try {
      const response = await api.post("/push/test");
      toast.success(response.data?.message || "Permintaan test push berhasil dikirim ke server.");
    } catch (error) {
      toast.error(error.response?.data?.detail || error.message || "Server gagal mengirim test push.");
    }
  }, [subscribed]);

  return {
    supported,
    permission,
    enabled: Boolean(config?.enabled && config?.public_key),
    subscribed,
    enable,
    disable,
    sendTest,
  };
}
