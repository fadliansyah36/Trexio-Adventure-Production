import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Tag, Copy, Check, ArrowRight, Sparkle, Ticket } from "@phosphor-icons/react";
import { toast } from "sonner";
import { api, formatRupiah, formatApiError } from "@/lib/api";

function formatDiscount(promo) {
  const value = Number(promo.value);
  if (!Number.isFinite(value)) return "Rincian diskon belum tersedia";
  if (promo.type === "percent" || promo.type === "percentage") return `Diskon ${value}%`;
  if (promo.type === "fixed" || promo.type === "amount") return `Diskon ${formatRupiah(value)}`;
  return `${promo.type || "Promo"} · ${promo.value}`;
}

export default function Promos() {
  const [promos, setPromos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [copiedCode, setCopiedCode] = useState(null);

  useEffect(() => {
    let active = true;
    api.get("/coupons")
      .then(({ data }) => {
        if (!active) return;
        const rows = Array.isArray(data) ? data : Array.isArray(data?.coupons) ? data.coupons : [];
        setPromos(rows);
      })
      .catch((err) => {
        if (active) {
          setPromos([]);
          setError(formatApiError(err?.response?.data?.detail) || "Promo tidak dapat dimuat dari server.");
        }
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const handleCopy = async (code) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(code);
      toast.success("Kode promo berhasil disalin.");
      window.setTimeout(() => setCopiedCode(null), 2500);
    } catch {
      toast.error("Kode promo tidak dapat disalin pada perangkat ini.");
    }
  };

  return (
    <div className="pb-24">
      <div className="bg-gradient-to-b from-emerald-950 via-slate-900 to-background text-white py-16">
        <div className="trx-container text-center max-w-3xl">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/20 text-emerald-300 text-xs font-bold border border-emerald-500/30 mb-4">
            <Sparkle size={14} weight="fill" /> Promo & Kode Voucher
          </span>
          <h1 className="text-3xl sm:text-5xl font-black tracking-tight">Promo Petualangan TREXIO</h1>
          <p className="mt-4 text-sm sm:text-base text-slate-300">Promo aktif yang ditampilkan berasal dari data kupon pada server TREXIO.</p>
        </div>
      </div>

      <div className="trx-container -mt-8">
        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {[1, 2].map((item) => <div key={item} className="h-56 rounded-xl bg-card border border-border animate-pulse" />)}
          </div>
        ) : error ? (
          <div className="bg-card border border-rose-500/30 rounded-xl p-8 text-center">
            <h2 className="font-bold text-foreground">Promo tidak tersedia</h2>
            <p className="text-sm text-muted-foreground mt-2">{error}</p>
          </div>
        ) : promos.length === 0 ? (
          <div className="bg-card border border-border rounded-xl p-10 text-center">
            <Ticket size={32} className="mx-auto text-muted-foreground mb-3" />
            <h2 className="font-bold text-foreground">Belum ada promo aktif</h2>
            <p className="text-sm text-muted-foreground mt-2">Promo akan muncul di sini setelah tersedia dan diaktifkan di database TREXIO.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {promos.map((promo) => (
              <div key={promo.id || promo.code} data-testid="promo-card" className="bg-card border border-border rounded-xl p-6 shadow-sm flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between mb-3">
                    <span className="text-xs font-bold px-2.5 py-1 rounded-md bg-emerald-500/10 text-emerald-600 border border-emerald-500/20">{promo.badge || promo.category || "Promo aktif"}</span>
                    <span className="text-xs text-muted-foreground flex items-center gap-1"><Ticket size={14} /> {promo.category || "Kupon TREXIO"}</span>
                  </div>
                  <h3 className="text-xl font-bold">{promo.title || promo.name || promo.code}</h3>
                  <p className="mt-1 text-sm font-black text-emerald-600 dark:text-emerald-400">{formatDiscount(promo)}</p>
                  {promo.description && <p className="mt-2 text-xs text-muted-foreground leading-relaxed">{promo.description}</p>}
                  {(promo.min_spend != null || promo.valid_until || promo.expires_at) && (
                    <div className="mt-4 pt-3 border-t border-border flex items-center justify-between text-xs text-muted-foreground">
                      {promo.min_spend != null && <span>Min. transaksi: <strong className="text-foreground">{formatRupiah(promo.min_spend)}</strong></span>}
                      {(promo.valid_until || promo.expires_at) && <span>Berlaku hingga: <strong className="text-foreground">{new Date(promo.valid_until || promo.expires_at).toLocaleDateString("id-ID")}</strong></span>}
                    </div>
                  )}
                </div>
                <div className="mt-6 flex items-center gap-3">
                  <div className="flex-1 bg-muted px-3 py-2 rounded-lg border border-border font-mono font-bold text-sm text-center tracking-widest text-foreground">{promo.code}</div>
                  <button onClick={() => handleCopy(promo.code)} disabled={!promo.code} className="bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-semibold text-xs px-4 py-2.5 rounded-lg transition-colors flex items-center gap-1.5">
                    {copiedCode === promo.code ? <><Check size={16} weight="bold" /> Tersalin</> : <><Copy size={16} /> Salin Kode</>}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="mt-12 bg-gradient-to-r from-emerald-900 to-slate-900 text-white rounded-2xl p-8 text-center flex flex-col items-center justify-center">
          <Tag size={36} className="text-emerald-400 mb-2" />
          <h2 className="text-2xl font-bold">Siap Menggunakan Promomu?</h2>
          <p className="mt-2 text-sm text-slate-300 max-w-lg">Pilih trip atau rental favoritmu dan masukkan kode kupon yang masih aktif saat checkout.</p>
          <Link to="/explore" className="mt-6 inline-flex items-center gap-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-6 py-3 rounded-xl transition-all">Cari & Booking Trip Sekarang <ArrowRight size={18} weight="bold" /></Link>
        </div>
      </div>
    </div>
  );
}
