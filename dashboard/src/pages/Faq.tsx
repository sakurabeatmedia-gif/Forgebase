import { Card } from '../components/ui';

interface Qa {
  q: string;
  a: string;
}

interface Section {
  title: string;
  items: Qa[];
}

const SECTIONS: Section[] = [
  {
    title: 'Akun & Login',
    items: [
      {
        q: 'Bagaimana cara masuk ke console?',
        a: 'Masuk dengan email + kata sandi, atau lewat Google dan GitHub. Akun baru dibuat lewat Sign up di halaman login.',
      },
      {
        q: 'Kenapa tombol Google atau GitHub tidak aktif?',
        a: 'Login Google dan GitHub sudah tersedia di server ini. Bila tombol tetap tidak aktif, muat ulang halaman atau periksa status konfigurasi di halaman Settings.',
      },
      {
        q: 'Apakah akun baru bisa melihat proyek orang lain?',
        a: 'Tidak, akun baru hanya melihat dan mengelola proyeknya sendiri. Hanya pemilik instance yang melihat semua proyek.',
      },
      {
        q: 'Berapa lama sesi login berlaku?',
        a: 'Token akses berlaku 15 menit dan diperbarui otomatis oleh refresh token 7 hari. Keluar lewat tombol Log out di sidebar.',
      },
    ],
  },
  {
    title: 'Proyek',
    items: [
      {
        q: 'Apa itu proyek?',
        a: 'Proyek adalah satu aplikasi dengan skema Postgres, API key, dan anon key sendiri. Buat proyek baru dari halaman Projects.',
      },
      {
        q: 'Apa itu ref proyek?',
        a: 'Ref adalah pengenal unik proyek yang dipakai di URL API dan nama skema Postgres-nya (p_<ref>). Ref tidak bisa diubah setelah proyek dibuat.',
      },
      {
        q: 'Bagaimana cara menghapus proyek?',
        a: 'Tekan Delete di kartu proyek, lalu Confirm delete. Semua data proyek ikut terhapus dan tidak bisa dikembalikan.',
      },
    ],
  },
  {
    title: 'Database & Tabel',
    items: [
      {
        q: 'Bagaimana cara membuat tabel?',
        a: 'Buka Editor Tabel di proyek, lalu buat tabel dan kolomnya dari sana. Tabel juga bisa dibuat lewat SQL Editor.',
      },
      {
        q: 'Apa itu RLS (Row Level Security)?',
        a: 'RLS membatasi baris mana yang bisa dibaca atau diubah lewat anon key, lewat policy. Tanpa policy, anon key tidak bisa mengakses tabel yang RLS-nya aktif.',
      },
      {
        q: 'Di mana melihat skema dan relasi tabel?',
        a: 'Buka halaman Skema untuk melihat struktur tabel dan relasinya. Halaman GraphQL menampilkan API GraphQL dari skema yang sama.',
      },
    ],
  },
  {
    title: 'SQL Editor',
    items: [
      {
        q: 'Apa yang bisa dijalankan di SQL Editor?',
        a: 'Query SQL apa pun terhadap database proyek, termasuk SELECT, INSERT, UPDATE, DELETE, dan DDL. Query tulis (INSERT/UPDATE/DELETE/DDL) tercatat di Audit Logs.',
      },
      {
        q: 'Kenapa hasil query tidak muncul?',
        a: 'Periksa pesan error di bawah editor — biasanya karena nama tabel/kolom salah atau izin kurang. Editor tetap gelap supaya kode SQL mudah dibaca.',
      },
    ],
  },
  {
    title: 'Storage',
    items: [
      {
        q: 'Bagaimana cara menyimpan file?',
        a: 'Buat bucket di halaman Storage, lalu upload file ke bucket itu. File disimpan di disk server (STORAGE_DIR).',
      },
      {
        q: 'Apakah file hilang kalau server restart?',
        a: 'Di hosting gratis, disk bisa bersifat sementara — pasang volume permanen untuk penyimpanan file. Di server sendiri, file tetap ada selama disknya tetap ada.',
      },
    ],
  },
  {
    title: 'Functions',
    items: [
      {
        q: 'Apa itu Edge Functions?',
        a: 'Edge Functions adalah kode server yang dijalankan lewat HTTP, misalnya untuk logika yang tidak boleh ada di aplikasi. Deploy dan panggil dari halaman Edge Functions.',
      },
      {
        q: 'Di mana menyimpan secret untuk function?',
        a: 'Di halaman Secrets pada proyek yang sama. Secret tidak pernah ditampilkan lagi setelah disimpan.',
      },
    ],
  },
  {
    title: 'Realtime',
    items: [
      {
        q: 'Apa itu Realtime?',
        a: 'Realtime mengirim perubahan database ke aplikasi secara langsung lewat koneksi WebSocket. Aktifkan per tabel dari halaman Realtime.',
      },
      {
        q: 'Kenapa aplikasi tidak menerima update realtime?',
        a: 'Pastikan tabel sudah diaktifkan di Realtime dan aplikasi memakai anon key yang benar. Cek juga halaman Logs untuk error koneksi.',
      },
    ],
  },
  {
    title: 'Logs & Errors',
    items: [
      {
        q: 'Di mana melihat log server?',
        a: 'Buka halaman Log di dalam proyek untuk log aplikasi dan API. Audit Logs di sidebar utama mencatat semua aksi tulis dari console.',
      },
      {
        q: 'Error "not configured" artinya apa?',
        a: 'Fitur itu butuh konfigurasi di server yang belum diatur, misalnya OAuth atau SMTP. Lihat halaman Settings untuk status konfigurasi server.',
      },
    ],
  },
  {
    title: 'API Keys',
    items: [
      {
        q: 'Apa beda service key dan anon key?',
        a: 'Service key (API key) punya akses penuh dan hanya boleh dipakai di server — jangan taruh di aplikasi. Anon key aman dipakai di aplikasi karena dibatasi RLS.',
      },
      {
        q: 'Kenapa service key hanya ditampilkan sekali?',
        a: 'Service key hanya ditampilkan penuh sekali setelah proyek dibuat, lalu hanya tampil tersamar. Salin dan simpan di tempat aman saat pertama kali muncul.',
      },
      {
        q: 'Di mana melihat key yang sudah disimpan?',
        a: 'Key yang tersimpan di browser ini tampil di halaman API Keys proyek, dalam keadaan tersamar. Key juga bisa ditempel ulang di Pengaturan Proyek.',
      },
      {
        q: 'Apa itu Management API token?',
        a: 'Token pribadi (fbm_…) untuk mengakses Management API tanpa sesi login, misalnya dari CI. Buat dan cabut token dari halaman Settings; token hanya tampil sekali saat dibuat.',
      },
    ],
  },
  {
    title: 'Kuota',
    items: [
      {
        q: 'Apakah ada batas request?',
        a: 'Ya, bawaan server: 100 request/menit untuk route auth dan 300 request/menit global. Batas ini bisa diubah lewat variabel RATE_LIMIT_AUTH dan RATE_LIMIT_GLOBAL.',
      },
      {
        q: 'Apakah ada batas storage?',
        a: 'Tidak ada batas bawaan dari ForgeBase — batasnya adalah kapasitas disk server. Pantau pemakaian lewat halaman Penggunaan di proyek.',
      },
    ],
  },
];

export default function Faq() {
  return (
    <div className="space-y-6">
      {SECTIONS.map((section) => (
        <Card key={section.title}>
          <h2 className="mb-4 text-base font-semibold text-zinc-900">{section.title}</h2>
          <dl className="space-y-4">
            {section.items.map((item) => (
              <div key={item.q}>
                <dt className="text-sm font-medium text-zinc-800">{item.q}</dt>
                <dd className="mt-0.5 text-sm leading-relaxed text-zinc-600">{item.a}</dd>
              </div>
            ))}
          </dl>
        </Card>
      ))}
    </div>
  );
}
