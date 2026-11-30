import { Star, ShieldCheck } from "@phosphor-icons/react";

export default function Reviews() {
  return (
    <div className="pb-24">
      <div className="bg-gradient-to-b from-slate-900 to-slate-950 text-white py-16">
        <div className="trx-container text-center max-w-3xl">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/20 text-amber-300 text-xs font-bold border border-amber-500/30 mb-3">
            <Star size={16} weight="fill" /> Ulasan & Pengalaman Penjelajah
          </div>
          <h1 className="text-3xl sm:text-5xl font-black">Ulasan Penjelajah TREXIO</h1>
          <p className="mt-3 text-sm text-slate-300">Ulasan hanya dapat diberikan oleh pengguna dengan booking yang telah selesai dan terverifikasi.</p>
        </div>
      </div>
      <div className="trx-container mt-10 max-w-3xl space-y-6">
        <div className="bg-emerald-500/10 border border-emerald-500/30 rounded-2xl p-5 flex items-start gap-3">
          <ShieldCheck size={28} weight="fill" className="text-emerald-500 shrink-0" />
          <div>
            <h2 className="font-extrabold text-sm text-foreground">Kebijakan Verified Finisher</h2>
            <p className="text-xs text-muted-foreground mt-1 leading-relaxed">Setiap ulasan harus berasal dari pemesan yang menyelesaikan perjalanan atau layanan terkait. Rating dan jumlah ulasan tidak ditampilkan apabila belum tersedia dari database.</p>
          </div>
        </div>
        <div className="bg-card border border-border rounded-2xl p-8 text-center">
          <h2 className="text-lg font-bold text-foreground">Belum ada ulasan publik yang tersedia</h2>
          <p className="text-sm text-muted-foreground mt-2">Ulasan akan ditampilkan setelah tersedia sebagai data terverifikasi yang dapat dipublikasikan.</p>
        </div>
      </div>
    </div>
  );
}
