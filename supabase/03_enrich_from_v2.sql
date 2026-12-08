-- ============================================================================
-- E-Learniz v4 — Migrasi & Pengayaan Data Lengkap dari v2 (public) & v3
-- ============================================================================
-- Mencakup:
--   1. Konversi URL foto mentah menjadi objek MediaAttachment[] yang valid
--   2. Pengayaan v4.classes (Wali Kelas)
--   3. Pengayaan v4.users dari public.users + public.students (Guru RPL, Nomor
--      Absen, Jabatan Struktur Kelas, Bio, Quote, WA, IG, serta nonaktifkan akun bot/tes)
--   4. Pelengkapan nama guru yang kosong pada v4.subjects (Sejarah Indonesia & KIK)
--   5. Migrasi Materi & Modul bergambar dari public.subject_announcements (TA 2026/2027)
--      dan v3.cards ke v4.materials
--   6. Migrasi Tugas Mapel dari public.subject_announcements (TA 2026/2027) ke v4.assignments
--   7. Migrasi riwayat ketuntasan tugas siswa (v3.task_progress & public.user_progress)
--      ke v4.assignment_progress + kalkulasi poin awal total_points
--   8. Pembersihan pengumuman pribadi/testing & penambahan pengumuman sambutan v4
-- ============================================================================

begin;

-- Helper konversi array/string URL menjadi JSONB MediaAttachment[] standar v4
create or replace function pg_temp.raw_urls_to_attachments(p_raw text)
returns jsonb
language plpgsql
immutable
as $$
declare
    v_trimmed text := btrim(coalesce(p_raw, ''));
    v_urls text[] := array[]::text[];
    v_elem jsonb;
    v_url text;
    v_fname text;
    v_ext text;
    v_kind text;
    v_mime text;
    v_out jsonb := '[]'::jsonb;
    v_idx int := 0;
begin
    if v_trimmed = '' or v_trimmed = '[]' or v_trimmed = 'null' then
        return '[]'::jsonb;
    end if;

    if left(v_trimmed, 1) = '[' then
        begin
            for v_elem in select * from jsonb_array_elements(v_trimmed::jsonb)
            loop
                if jsonb_typeof(v_elem) = 'object' and (v_elem ? 'url') then
                    v_out := v_out || jsonb_build_array(v_elem);
                elsif jsonb_typeof(v_elem) = 'string' then
                    v_urls := array_append(v_urls, v_elem #>> '{}');
                end if;
            end loop;
            if jsonb_array_length(v_out) > 0 and array_length(v_urls, 1) is null then
                return v_out;
            end if;
        exception when others then
            v_urls := array[v_trimmed];
        end;
    else
        v_urls := array[v_trimmed];
    end if;

    foreach v_url in array v_urls
    loop
        v_url := btrim(coalesce(v_url, ''));
        if v_url = '' then
            continue;
        end if;
        v_idx := v_idx + 1;
        v_fname := regexp_replace(v_url, '^.*/', '');
        v_fname := coalesce(nullif(v_fname, ''), 'lampiran-' || v_idx);
        v_ext := lower(coalesce(substring(v_fname from '\.([A-Za-z0-9]+)$'), ''));

        if v_ext in ('jpg', 'jpeg', 'png', 'webp', 'gif', 'svg', 'avif') then
            v_kind := 'image';
            v_mime := 'image/' || case when v_ext = 'jpg' then 'jpeg' else v_ext end;
        elsif v_ext = 'pdf' then
            v_kind := 'pdf';
            v_mime := 'application/pdf';
        elsif v_ext in ('mp4', 'webm', 'mov') then
            v_kind := 'video';
            v_mime := 'video/' || v_ext;
        elsif v_ext in ('mp3', 'wav', 'ogg', 'm4a') then
            v_kind := 'audio';
            v_mime := 'audio/' || v_ext;
        else
            v_kind := 'file';
            v_mime := 'application/octet-stream';
        end if;

        v_out := v_out || jsonb_build_array(
            jsonb_build_object(
                'id', 'mig_' || v_idx || '_' || substr(md5(v_url), 1, 8),
                'url', v_url,
                'path', v_url,
                'name', v_fname,
                'mime', v_mime,
                'size', 0,
                'kind', v_kind
            )
        );
    end loop;

    return v_out;
end;
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 1. PERBAIKI FORMAT ATTACHMENTS PADA DATA v4 YANG SUDAH ADA
-- ────────────────────────────────────────────────────────────────────────────
update v4.assignments
   set attachments = pg_temp.raw_urls_to_attachments(attachments::text)
 where jsonb_typeof(attachments) = 'array'
   and jsonb_array_length(attachments) > 0
   and jsonb_typeof(attachments -> 0) = 'string';

update v4.announcements
   set attachments = pg_temp.raw_urls_to_attachments(attachments::text)
 where jsonb_typeof(attachments) = 'array'
   and jsonb_array_length(attachments) > 0
   and jsonb_typeof(attachments -> 0) = 'string';

-- ────────────────────────────────────────────────────────────────────────────
-- 2. LENGKAPI WALI KELAS PADA v4.classes
-- ────────────────────────────────────────────────────────────────────────────
update v4.classes
   set homeroom_teacher = 'Bu Windy Intan Wulandari, S.Pd',
       description = 'Rekayasa Perangkat Lunak — Kelas XI RPL 2'
 where id = 2 and homeroom_teacher = '';

-- ────────────────────────────────────────────────────────────────────────────
-- 3. LENGKAPI DATA USERS DARI public.users & public.students (v2)
-- ────────────────────────────────────────────────────────────────────────────

-- 3A. Masukkan akun Guru Produktif RPL dari public.users (id 373, 374, 375)
insert into v4.users (id, class_id, username, full_name, nickname, role, avatar_url, is_active)
select u.id,
       2,
       coalesce(nullif(btrim(u.username), ''), 'guru' || u.id),
       btrim(u.full_name),
       coalesce(nullif(btrim(u.nickname), ''), split_part(btrim(u.full_name), ' ', 1)),
       'teacher',
       coalesce(u.avatar_url, ''),
       true
from public.users u
where u.id in (373, 374, 375)
on conflict (id) do update set
    full_name = excluded.full_name,
    nickname  = excluded.nickname,
    role      = 'teacher',
    is_active = true;

-- 3B. Nonaktifkan baris bot / duplikat testing agar tidak mengotori daftar pilih nama siswa
update v4.users
   set is_active = false
 where id in (331, 371, 376, 380)
    or lower(full_name) in ('e-learniz bot', 'testing deadline');

-- 3C. Sinkronkan avatar_url, username, bio, quote, dan WA/IG dari public.users
update v4.users target
   set username   = coalesce(nullif(btrim(src.username), ''), target.username),
       avatar_url = case when target.avatar_url = '' then coalesce(src.avatar_url, '') else target.avatar_url end,
       bio        = case when target.bio = '' then coalesce(nullif(btrim(src.bio), ''), nullif(btrim(src.description), ''), '') else target.bio end,
       quote      = case when target.quote = '' then coalesce(nullif(btrim(src.quote), ''), '') else target.quote end,
       socials    = jsonb_strip_nulls(
           coalesce(target.socials, '{}'::jsonb) ||
           jsonb_build_object(
               'wa', nullif(btrim(coalesce(src.wa, '')), ''),
               'ig', nullif(btrim(coalesce(src.ig, '')), '')
           )
       )
  from public.users src
 where target.id = src.id;

-- 3D. Petakan Nomor Absen, Jabatan Organisasi Kelas, Quote, Bio, WA, & IG untuk XI - RPL 2 dari public.students
with ordered_rpl2 as (
    -- Urutan abjad resmi daftar hadir XI - RPL 2 (32 siswa reguler id <= 38 + Nizam id 1)
    select u.id as user_id,
           case u.id
               when 6  then 1   -- Alena Al Zahra
               when 7  then 2   -- Almira Tanisha Purnama
               when 8  then 3   -- Andika Prasetia
               when 9  then 4   -- Anisa
               when 10 then 5   -- Anna Silviana Ramdani
               when 11 then 6   -- Aufa Fatimatul Azka
               when 12 then 7   -- Bintang Alim Mustofa
               when 13 then 8   -- Debby Nur Anisa
               when 14 then 9   -- Dila Kirana Destiani
               when 15 then 10  -- Excel Adila Putra
               when 16 then 11  -- Faizar Reza Aditya
               when 17 then 12  -- Gista Nurpita
               when 18 then 13  -- Keyla Arumi Fatimah. A
               when 19 then 14  -- Latif Muhammad Fajar
               when 20 then 15  -- M. Gilang Saputra
               when 21 then 16  -- Moch Nazlan Rizqi Ramadhan
               when 22 then 17  -- Muhamad Fachri Syahreza
               when 23 then 18  -- Muhammad Wildan
               when 24 then 19  -- Muhammad Yusup Pratama
               when 25 then 20  -- Nabila Yulaika
               when 26 then 21  -- Nakisa Safa Hamida
               when 27 then 22  -- Neiyla Aprilia
               when 1  then 23  -- Nizam Fhamer Arafli
               when 28 then 24  -- Raffi Juliansyah
               when 29 then 25  -- Raka Pratama Sumitra
               when 30 then 26  -- Revan Hidayat
               when 31 then 27  -- Risha Salsabila Nadifa
               when 32 then 28  -- Rizky Khoerurrizal
               when 33 then 29  -- Sandra Puspita M
               when 34 then 30  -- Sendi Hermansyah
               when 35 then 31  -- Silva Rahmawati
               when 36 then 32  -- Siti Nurindah
               when 333 then 33 -- Alhamd Ismail
               when 38 then 34  -- Windi Maharani
           end as mapped_absen
    from v4.users u
    where u.class_id = 2 and u.is_active = true
)
update v4.users u
   set absence_no = o.mapped_absen,
       org_role   = case
           when st.position_title is not null and lower(btrim(st.position_title)) not in ('', 'siswa', 'student')
               then btrim(st.position_title)
           else u.org_role
       end,
       quote      = case when u.quote = '' then coalesce(nullif(btrim(st.quote), ''), '') else u.quote end,
       bio        = case when u.bio = '' then coalesce(nullif(btrim(st.description), ''), '') else u.bio end,
       socials    = jsonb_strip_nulls(
           coalesce(u.socials, '{}'::jsonb) ||
           jsonb_build_object(
               'wa', nullif(btrim(coalesce(st.wa, '')), ''),
               'ig', nullif(btrim(coalesce(st.ig, '')), '')
           )
       )
  from ordered_rpl2 o
  left join public.students st
    on st.class_id = 2 and st.absen_number = o.mapped_absen
 where u.id = o.user_id
   and o.mapped_absen is not null;

-- Isi nomor absen berurutan berdasarkan nama untuk kelas 1, 3, dan 4 bila masih kosong
with numbered_other as (
    select id,
           row_number() over (partition by class_id order by full_name) as rn
    from v4.users
    where class_id in (1, 3, 4)
      and role = 'student'
      and is_active = true
      and absence_no is null
)
update v4.users u
   set absence_no = n.rn::int
  from numbered_other n
 where u.id = n.id;

-- ────────────────────────────────────────────────────────────────────────────
-- 4. LENGKAPI NAMA GURU PENGAJAR YANG KOSONG DI v4.subjects
-- ────────────────────────────────────────────────────────────────────────────
update v4.subjects
   set teacher_name = 'Bu Ismi Sini Nurjanah, S.A.P'
 where slug = 'sindo' and btrim(teacher_name) = '';

update v4.subjects
   set teacher_name = 'Pak Muhammad Rifqi, S.A.B'
 where slug = 'kik' and btrim(teacher_name) = '';

-- ────────────────────────────────────────────────────────────────────────────
-- 5. MIGRASI MATERI BELAJAR (v2 subject_announcements + Modul v3.cards -> v4.materials)
-- ────────────────────────────────────────────────────────────────────────────

-- 5A. Salin Modul Belajar bergambar dari v3.cards (Modul PHP & Modul Kemasan Produk) ke v4.materials
insert into v4.materials (
    class_id, subject_id, author_id, chapter, title, summary,
    content_html, attachments, is_pinned, created_at, updated_at
)
select c.class_id,
       c.subject_id,
       1,
       coalesce(nullif(btrim(c.title), ''), 'Modul Praktikum'),
       btrim(c.big_title),
       left(btrim(coalesce(c.content, c.big_title)), 140),
       case
           when btrim(coalesce(c.content, '')) = '' then '<p>' || btrim(c.big_title) || '</p>'
           else '<p>' || replace(btrim(c.content), E'\n', '<br/>') || '</p>'
       end,
       pg_temp.raw_urls_to_attachments(c.media::text),
       coalesce(c.is_pinned, false),
       c.created_at,
       c.updated_at
from v3.cards c
where c.id in (18, 23)
  and c.subject_id is not null
  and not exists (
      select 1 from v4.materials m
      where m.class_id = c.class_id
        and m.subject_id = c.subject_id
        and m.title = btrim(c.big_title)
  );

-- 5B. Migrasi Materi / Catatan / PPT / Rangkuman dari public.subject_announcements (TA 2026/2027)
insert into v4.materials (
    class_id, subject_id, author_id, chapter, title, summary,
    content_html, attachments, is_pinned, created_at, updated_at
)
select sa.class_id,
       subj.id as subject_id,
       1,
       coalesce(nullif(btrim(sa.title), ''), 'Catatan & Materi'),
       case
           when btrim(coalesce(sa.big_title, '')) ~* '^tugas\s+' and btrim(coalesce(sa.title, '')) <> ''
               then regexp_replace(btrim(sa.big_title), '(?i)^tugas\s+', 'Materi ') || ' — ' || initcap(btrim(sa.title))
           when btrim(coalesce(sa.big_title, '')) <> '' and btrim(coalesce(sa.title, '')) <> ''
               then btrim(sa.big_title) || ' — ' || initcap(btrim(sa.title))
           else coalesce(nullif(btrim(sa.big_title), ''), nullif(btrim(sa.title), ''), 'Materi ' || subj.name)
       end as clean_title,
       left(regexp_replace(coalesce(sa.content, ''), '<[^>]+>', ' ', 'g'), 140),
       coalesce(nullif(btrim(sa.content), ''), '<p>Pelajari lampiran materi berikut.</p>'),
       pg_temp.raw_urls_to_attachments(sa.photo_url),
       coalesce(sa.is_pinned, false),
       coalesce(sa.created_at at time zone 'UTC', now()),
       coalesce(sa.created_at at time zone 'UTC', now())
from public.subject_announcements sa
join v4.subjects subj
  on subj.class_id = sa.class_id
 and subj.slug = lower(btrim(sa.subject_id))
where sa.academic_year = '2026/2027'
  and sa.is_lesson = true
  and sa.subject_id not in ('susulan', 'kisi-kisi', 'announcements')
  -- Pilih yang sifatnya materi/catatan/PPT/hafalan/rangkuman (bukan latihan soal murni)
  and (
      coalesce(sa.big_title, '') ~* '^materi'
      or coalesce(sa.title, '') ~* 'ppt|materi|catat|catet|nyatet|multiplication|ar-rahman|uud'
      or (coalesce(sa.content, '') ~* 'catat|catet|dirangkum|ppt|pahami' and coalesce(sa.content, '') !~* 'kerjakan|carilah|membuat video')
  )
  and not exists (
      select 1 from v4.materials m
      where m.class_id = sa.class_id
        and m.subject_id = subj.id
        and m.created_at = (sa.created_at at time zone 'UTC')
  );

-- ────────────────────────────────────────────────────────────────────────────
-- 6. MIGRASI TUGAS MAPEL DARI public.subject_announcements (TA 2026/2027) -> v4.assignments
-- ────────────────────────────────────────────────────────────────────────────
insert into v4.assignments (
    class_id, subject_id, author_id, task_type, title,
    content_html, submission_note, attachments, is_pinned, created_at, updated_at
)
select sa.class_id,
       subj.id as subject_id,
       1,
       case
           when coalesce(sa.content, '') ~* 'kelompok' then 'group'
           when coalesce(sa.content, '') ~* 'praktik|project|landing page' then 'practice'
           else 'individual'
       end,
       case
           when btrim(coalesce(sa.title, '')) <> '' and lower(btrim(sa.title)) not in ('kerjakan', 'tugas')
               then coalesce(nullif(btrim(sa.big_title), ''), 'Tugas ' || subj.name) || ' — ' || initcap(btrim(sa.title))
           else coalesce(nullif(btrim(sa.big_title), ''), 'Tugas ' || subj.name)
       end,
       coalesce(nullif(btrim(sa.content), ''), '<p>Kerjakan sesuai instruksi guru pengajar.</p>'),
       coalesce(nullif(btrim(sa.small), ''), ''),
       pg_temp.raw_urls_to_attachments(sa.photo_url),
       coalesce(sa.is_pinned, false),
       coalesce(sa.created_at at time zone 'UTC', now()),
       coalesce(sa.created_at at time zone 'UTC', now())
from public.subject_announcements sa
join v4.subjects subj
  on subj.class_id = sa.class_id
 and subj.slug = lower(btrim(sa.subject_id))
where sa.academic_year = '2026/2027'
  and sa.is_lesson = true
  and sa.subject_id not in ('susulan', 'kisi-kisi', 'announcements')
  -- Pilih yang benar-benar instruksi pengerjaan tugas / latihan / proyek
  and (
      coalesce(sa.is_task, false) = true
      or coalesce(sa.content, '') ~* 'kerjakan|carilah|membuat|tentuin|lkpd|jawab soal'
  )
  and not exists (
      select 1 from v4.assignments a
      where a.class_id = sa.class_id
        and a.subject_id = subj.id
        and a.created_at = (sa.created_at at time zone 'UTC')
  );

-- ────────────────────────────────────────────────────────────────────────────
-- 7. MIGRASI PROGRES KETUNTASAN TUGAS SISWA (v3.task_progress & public.user_progress)
-- ────────────────────────────────────────────────────────────────────────────

-- 7A. Dari v3.task_progress (77+ baris progres tugas terbaru)
insert into v4.assignment_progress (user_id, assignment_id, is_done, completed_at, updated_at)
select tp.user_id,
       a.id as assignment_id,
       tp.done,
       case when tp.done then tp.updated_at else null end,
       tp.updated_at
from v3.task_progress tp
join v3.cards c on c.id = tp.card_id
join v4.assignments a
  on a.class_id = c.class_id
 and a.subject_id = c.subject_id
 and a.created_at = c.created_at
join v4.users u on u.id = tp.user_id
on conflict (user_id, assignment_id) do update set
    is_done      = excluded.is_done,
    completed_at = excluded.completed_at,
    updated_at   = excluded.updated_at;

-- 7B. Dari public.user_progress (progres siswa pada tugas v2 yang ikut dimigrasi)
insert into v4.assignment_progress (user_id, assignment_id, is_done, completed_at, updated_at)
select (up.user_id)::bigint as user_id,
       a.id as assignment_id,
       true,
       up.created_at,
       up.created_at
from public.user_progress up
join public.subject_announcements sa on sa.id = up.announcement_id
join v4.subjects subj on subj.class_id = sa.class_id and subj.slug = lower(btrim(sa.subject_id))
join v4.assignments a
  on a.class_id = sa.class_id
 and a.subject_id = subj.id
 and a.created_at = (sa.created_at at time zone 'UTC')
join v4.users u on u.id = (up.user_id)::bigint
where up.user_id ~ '^[0-9]+$'
on conflict (user_id, assignment_id) do nothing;

-- 7C. Hitung poin awal bersih (10 poin per tugas selesai, bebas spam AFK v2)
update v4.users u
   set total_points = coalesce(
       (
           select count(*)::int * 10
           from v4.assignment_progress ap
           where ap.user_id = u.id and ap.is_done = true
       ),
       0
   );

-- ────────────────────────────────────────────────────────────────────────────
-- 8. RAPIKAN PENGUMUMAN AWAL DI v4.announcements
-- ────────────────────────────────────────────────────────────────────────────
update v4.announcements
   set title = 'Selamat Datang di E-Learniz v4!',
       category = 'important',
       is_pinned = true,
       summary = 'Portal kelas digital baru dengan sistem modular, materi kaya kode & rumus, dan klaim PIN mandiri.',
       content_html = '<p>Selamat datang di <strong>E-Learniz v4</strong>! Sistem sekarang jauh lebih cepat, rapi, dan terpisah jelas antara <strong>Jadwal Harian</strong>, <strong>Materi Pelajaran</strong>, dan <strong>Daftar Tugas</strong>.</p><ul><li>Pilih namamu saat masuk — bebas pasang <strong>PIN/Password</strong> sendiri atau masuk instan.</li><li>Cek tenggat waktu &amp; centang progres tugasmu langsung di halaman <strong>Daftar Tugas</strong>.</li></ul>'
 where id = 1;

update v4.announcements
   set title = 'Panduan Klaim Akun & Fitur Baru v4',
       category = 'info',
       is_pinned = false,
       summary = 'Cara mengaktifkan PIN/Password opsional, membaca modul materi, dan memantau progres tugas.',
       content_html = '<p>Beberapa pembaruan utama di <strong>E-Learniz v4</strong>:</p><ol><li><strong>PIN / Password Opsional:</strong> Kamu bebas mengunci akunmu dengan PIN sendiri lewat menu <em>Akun Saya</em>, atau tetap menggunakan mode masuk instan 1 klik.</li><li><strong>Materi &amp; Tugas Terpisah:</strong> Modul belajar, PPT, dan rangkuman kini tersusun rapi per mata pelajaran di menu <em>Materi</em>.</li><li><strong>Kustomisasi Tampilan:</strong> Atur mode Terang/Gelap, warna aksen, dan jenis huruf di menu <em>Tampilan</em>.</li></ol>'
 where id = 2;

-- Sinkronkan sequence
select setval(
    pg_get_serial_sequence('v4.users', 'id'),
    greatest(coalesce((select max(id) from v4.users), 0), 1),
    true
);
select setval(
    pg_get_serial_sequence('v4.materials', 'id'),
    greatest(coalesce((select max(id) from v4.materials), 0), 1),
    coalesce((select max(id) from v4.materials), 0) > 0
);
select setval(
    pg_get_serial_sequence('v4.assignments', 'id'),
    greatest(coalesce((select max(id) from v4.assignments), 0), 1),
    coalesce((select max(id) from v4.assignments), 0) > 0
);
select setval(
    pg_get_serial_sequence('v4.announcements', 'id'),
    greatest(coalesce((select max(id) from v4.announcements), 0), 1),
    coalesce((select max(id) from v4.announcements), 0) > 0
);

commit;
