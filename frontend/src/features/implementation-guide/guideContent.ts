export type GuideSection = {
  id: string
  title: string
  summary: string
  source: string
  body: string[]
  code?: string
  codeSource?: string
  caveat?: string
}

export const GUIDE_SECTIONS: GuideSection[] = [
  {
    id: 'getting-started',
    title: 'Getting started',
    summary: 'Siapkan host Linux/WSL2, lalu kendalikan lab lewat target Makefile.',
    source: 'docs/build-guide.md · Phase 0',
    body: [
      'Lab ini berjalan di Containerlab pada host Linux dengan Docker dan akses /dev/net/tun. Windows dapat digunakan melalui WSL2 yang menjalankan Docker Engine dan Containerlab.',
      'Perintah ini adalah alur repository. Deploy memerlukan Containerlab; dashboard tidak menjalankan command dari browser, semua aksi dikirim melalui API lokal allowlist.',
    ],
    code: 'make build\nmake up\nmake test\nmake down',
    codeSource: 'Makefile',
    caveat: 'Simulasi memakai documentation prefixes dan private ASNs; bukan konfigurasi siap produksi dan tidak terhubung ke Internet publik.',
  },
  {
    id: 'topology',
    title: 'Pahami topologi',
    summary: 'Empat AS dan sepuluh node membentuk jalur origin, transit, hijack, validator, serta layanan pendukung.',
    source: 'docs/topology-documentation.md · Sections 3–8',
    body: [
      'AS65000 adalah ISP transit tanpa route filtering, sengaja agar pengumuman /25 dapat diamati. AS65010 mengumumkan 203.0.113.0/24; AS65020 mengumumkan /25 yang tidak diotorisasi; AS65001 menjalankan router-validator dan klien.',
      'Empat sesi eBGP adalah ISP–Origin, ISP–Hijacker, ISP–Validator, dan peering langsung Validator–Origin. Koneksi Router Validator ke Routinator adalah RTR TCP 3323, bukan sesi BGP.',
      'Routinator merupakan supporting service, bukan router dan bukan Autonomous System. Router-validator yang menerima VRP dan menerapkan route-map ROV.',
    ],
    code: 'AS65000  ISP transit\nAS65010  Origin · 203.0.113.0/24\nAS65020  Hijacker · 203.0.113.0/25\nAS65001  Validator · ROV + DNS64/NAT64',
    codeSource: 'topology.clab.yml · docs/topology-documentation.md',
  },
  {
    id: 'bgp-hijack',
    title: 'Demonstrasi BGP hijack',
    summary: 'Prefix yang lebih spesifik dapat mengarahkan trafik ke jalur yang tidak diinginkan dalam lab ini.',
    source: 'docs/experiments.md · E1–E2',
    body: [
      'Origin mengumumkan 203.0.113.0/24, sedangkan router-hijacker menambahkan 203.0.113.0/25. ISP tidak memfilter route agar efek longest-prefix match dapat diuji.',
      'Dua web target memakai alamat 203.0.113.10 yang sama; response body membantu membedakan server origin dan decoy. Route /25 adalah batasan khusus simulasi ini, bukan rekomendasi jaringan Internet.',
    ],
    code: 'router bgp 65020\n address-family ipv4 unicast\n  network 203.0.113.0/25',
    codeSource: 'configs/router-hijacker/frr.conf · scripts/run_experiments.py',
    caveat: 'Dokumentasi menyebut hijack /25 sebagai quirk lab karena banyak jaringan Internet memfilter prefix IPv4 yang lebih panjang dari /24.',
  },
  {
    id: 'rpki-rov',
    title: 'RPKI dan Route Origin Validation',
    summary: 'Routinator memvalidasi dan menyajikan VRP; FRR pada router-validator yang menerima atau menolak route.',
    source: 'docs/implementation-notes.md · Pitfalls 4–7',
    body: [
      'SLURM lokal mengotorisasi AS65010 untuk 203.0.113.0/24 dengan maxPrefixLength 24. Announcement /25 dari AS65020 tidak cocok dengan otorisasi prefix dan origin tersebut.',
      'Toggle ROV mengganti route-map inbound FROM-ISP dan FROM-PEER. ROV off bukan berarti Routinator dimatikan. Kontrol service Routinator di dashboard terpisah dari policy router.',
    ],
    code: 'route-map FROM-ISP-ROV deny 10\n match rpki invalid\nroute-map FROM-ISP-ROV permit 20\n set local-preference 100',
    codeSource: 'configs/router-validator/frr.conf · configs/rpki-server/local.slurm',
    caveat: 'ROV memeriksa validitas origin prefix. Ia tidak membuktikan seluruh AS path aman dan tidak menghentikan hijack yang memalsukan origin authorized.',
  },
  {
    id: 'dns64-nat64',
    title: 'DNS64 dan NAT64',
    summary: 'DNS64 membuat AAAA sintetis; Tayga menerjemahkan trafik IPv6 ke server IPv4.',
    source: 'docs/build-guide.md · Phase 7',
    body: [
      'Client-v6 memakai resolver Unbound pada gateway. Unbound meminta record A dari authoritative NSD untuk web.lab.test, lalu DNS64 membuat alamat sintetis dalam prefix khusus lab.',
      'Tayga memakai TUN dan pool IPv4 192.0.2.192/26. Jika DNS64 aktif tetapi Tayga berhenti, alamat sintetis tetap bisa muncul tetapi koneksi berakhir timeout.',
    ],
    code: 'prefix 2001:db8:6501:64::/96\ndynamic-pool 192.0.2.192/26\n\nmodule-config: "dns64 validator iterator"\ndns64-prefix: 2001:db8:6501:64::/96',
    codeSource: 'configs/gateway-nat64/tayga.conf · configs/gateway-nat64/unbound.conf',
    caveat: 'Prefix ini menggunakan alamat dokumentasi dan hanya merepresentasikan environment lab. Validasi exact runtime memerlukan lab yang berjalan.',
  },
  {
    id: 'experiments',
    title: 'Pilih skenario eksperimen',
    summary: 'Setiap skenario menyiapkan kondisi yang terdokumentasi dan menyimpan hasil aktual serta evidence.',
    source: 'scripts/run_experiments.py · tests/test_results.py',
    body: [
      'Suite penuh mencakup baseline, hijack dengan ROV off/on, tiga kondisi DNS64/NAT64, dan skenario integrated melalui client-v6. Dashboard juga mengizinkan run satu skenario untuk eksplorasi dan mempertahankan state hingga Reset to baseline.',
      'Hasil expected adalah kriteria desain; observed outcome, run status, FIB next hop, curl exit code, dan AAAA hanya ditampilkan jika runner benar-benar mengumpulkannya. Run individual tidak otomatis membuktikan pytest suite lulus.',
    ],
    code: 'S0  baseline → origin\nS1  hijack, ROV off → decoy\nS2  hijack, ROV on → origin\nS3a DNS64 off, NAT64 off → unresolved\nS3b DNS64 on, NAT64 off → timeout\nS3c DNS64 on, NAT64 on → origin\nS4a integrated, ROV off → decoy\nS4b integrated, ROV on → origin',
    codeSource: 'scripts/run_experiments.py · tests/test_results.py',
  },
  {
    id: 'troubleshooting',
    title: 'Troubleshooting',
    summary: 'Mulai dari koneksi BGP, RTR, route-map, resolver DNS, dan interface TUN.',
    source: 'docs/implementation-notes.md · Pitfalls 1–11',
    body: [
      'Jika BGP Established tetapi prefix tidak bertukar, periksa ebgp-requires-policy dan route-map. Jika status RTR belum connected, pastikan Routinator berjalan, mendengarkan pada port 3323, dan router memuat VRP dari SLURM.',
      'Untuk NAT64, periksa /dev/net/tun, NET_ADMIN, forwarding IPv4/IPv6, serta route ke prefix NAT64 dan pool Tayga. Untuk DNS64, resolver memakai stub-zone ke NSD pada 127.0.0.1:5353.',
      'Dokumentasi menandai sejumlah perilaku sebagai belum diverifikasi. Pertahankan label tersebut sampai versi runtime dan hasil uji benar-benar tercatat.',
    ],
    code: 'docker exec clab-bgp-rov-lab-router-validator vtysh -c "show bgp summary"\ndocker exec clab-bgp-rov-lab-router-validator vtysh -c "show rpki cache-connection"\ndocker exec clab-bgp-rov-lab-gateway-nat64-dns64 ip -br link',
    codeSource: 'docs/experiments.md · docs/implementation-notes.md',
    caveat: 'Contoh pemeriksaan menggunakan nama container yang dibentuk Containerlab dari nama lab pada topology.clab.yml.',
  },
]
