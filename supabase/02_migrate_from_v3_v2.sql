-- ============================================================================
-- E-Learniz v4 — Migrasi Data Aman dari Schema v3 / public (Non-Destruktif)
-- ============================================================================
-- Jalankan SETELAH 01_schema_v4.sql.
-- Script ini HANYA MEMBACA dari schema v3 (prioritas utama) atau public (fallback)
-- dan mengisi v4.classes, v4.users, v4.subjects, v4.schedule_days, v4.schedule_periods,
-- serta memisahkan kartu v3 (jika ada) ke announcements / materials / assignments.
-- Web v2, v3, dan exam TIDAK diubah sama sekali.
-- ============================================================================

begin;

-- Helper pembuat slug bersih (misal "XI - RPL 2" -> "xirpl2")
create or replace function pg_temp.clean_slug(p_text text)
returns text
language sql
immutable
as $$
    select coalesce(
        nullif(regexp_replace(lower(coalesce(p_text, '')), '[^a-z0-9]+', '', 'g'), ''),
        'kelas'
    );
$$;

-- Helper konversi nama ikon FontAwesome lama ke nama ikon Lucide modern
create or replace function pg_temp.fa_to_lucide(p_icon text)
returns text
language sql
immutable
as $$
    select case
        when p_icon ~* 'code|laptop' then 'code-2'
        when p_icon ~* 'calc|math|square-root' then 'calculator'
        when p_icon ~* 'language|globe|earth|torii' then 'languages'
        when p_icon ~* 'mosque|pray|moon|star-and-crescent|book-quran' then 'moon-star'
        when p_icon ~* 'landmark|scroll|monument|history' then 'landmark'
        when p_icon ~* 'scale|gavel|shield|flag' then 'shield-check'
        when p_icon ~* 'dumbbell|running|futbol|heart-pulse' then 'dumbbell'
        when p_icon ~* 'store|briefcase|chart|coins' then 'briefcase'
        when p_icon ~* 'palette|paintbrush|music' then 'palette'
        when p_icon ~* 'flask|atom|microscope' then 'flask-conical'
        when p_icon ~* 'database|server' then 'database'
        else 'book-open'
    end;
$$;

do $$
begin
    -- 1. MIGRASI KELAS + USERS + SUBJECTS + JADWAL DARI SCHEMA v3 (JIKA ADA)
    if exists (select 1 from information_schema.schemata where schema_name = 'v3') then

        -- 1A. Kelas
        insert into v4.classes (id, slug, name, academic_year, is_active, display_order)
        select c.id,
               pg_temp.clean_slug(c.name) || case when row_number() over (partition by pg_temp.clean_slug(c.name) order by c.id) > 1 then c.id::text else '' end,
               c.name,
               coalesce(c.academic_year, '2026/2027'),
               coalesce(c.is_active, true),
               c.id::int
        from v3.classes c
        order by c.id
        on conflict (id) do update set
            name = excluded.name,
            academic_year = excluded.academic_year,
            is_active = excluded.is_active;

        -- 1B. Users (Siswa mulai dalam mode belum diklaim / bebas pilih PIN; Staff mempertahankan auth_user_id)
        insert into v4.users (
            id, auth_user_id, class_id, username, full_name, nickname,
            role, is_claimed, has_secret, avatar_url
        )
        select u.id,
               u.auth_user_id,
               u.class_id,
               lower(regexp_replace(coalesce(nullif(btrim(u.nickname), ''), split_part(u.full_name, ' ', 1), 'user' || u.id), '[^a-zA-Z0-9._-]+', '', 'g')),
               coalesce(nullif(btrim(u.full_name), ''), nullif(btrim(u.nickname), ''), 'Siswa #' || u.id),
               coalesce(nullif(btrim(u.nickname), ''), split_part(coalesce(u.full_name, ''), ' ', 1), 'Siswa'),
               case when u.role in ('student', 'teacher', 'class_admin', 'super_admin') then u.role else 'student' end,
               (u.auth_user_id is not null and u.role <> 'student'),
               (u.auth_user_id is not null and u.role <> 'student'),
               coalesce(u.avatar_url, '')
        from v3.users u
        order by u.id
        on conflict (id) do update set
            class_id   = excluded.class_id,
            full_name  = excluded.full_name,
            nickname   = excluded.nickname,
            role       = case when v4.users.role <> 'student' then v4.users.role else excluded.role end,
            auth_user_id = coalesce(v4.users.auth_user_id, excluded.auth_user_id),
            avatar_url = case when v4.users.avatar_url <> '' then v4.users.avatar_url else excluded.avatar_url end;

        -- Perkaya bio/quote/socials dari public.users (v2) bila kolom tersedia
        if exists (
            select 1 from information_schema.columns
            where table_schema = 'public' and table_name = 'users' and column_name = 'quote'
        ) then
            update v4.users target
               set bio   = case when target.bio = '' then coalesce(src.bio, '') else target.bio end,
                   quote = case when target.quote = '' then coalesce(src.quote, '') else target.quote end
              from public.users src
             where target.id = src.id;
        end if;

        -- 1C. Mata Pelajaran
        insert into v4.subjects (
            id, class_id, slug, name, short_name, icon, color,
            teacher_name, teacher_whatsapp, display_order, is_locked
        )
        select s.id,
               s.class_id,
               s.slug,
               s.name,
               left(s.name, 20),
               pg_temp.fa_to_lucide(s.icon),
               coalesce(nullif(s.color, ''), '#2563eb'),
               coalesce(s.teacher_name, ''),
               coalesce(s.teacher_contact, ''),
               coalesce(s.urutan, 99),
               coalesce(s.locked, false)
        from v3.subjects s
        order by s.id
        on conflict (id) do update set
            name             = excluded.name,
            teacher_name     = excluded.teacher_name,
            teacher_whatsapp = excluded.teacher_whatsapp,
            color            = excluded.color,
            display_order    = excluded.display_order,
            is_locked        = excluded.is_locked;

        -- 1D. Jadwal Harian (schedule_days)
        insert into v4.schedule_days (class_id, weekday, is_school_day, uniform, picket_names, activity, notes)
        select sd.class_id,
               sd.weekday::smallint,
               sd.is_school,
               coalesce(sd.uniform, ''),
               case
                   when btrim(coalesce(sd.picket, '')) = '' then '[]'::jsonb
                   else to_jsonb(
                       array(
                           select btrim(x)
                           from regexp_split_to_table(sd.picket, '[,;\n]+') as x
                           where btrim(x) <> ''
                       )
                   )
               end,
               coalesce(sd.activity, ''),
               coalesce(sd.notes, '')
        from v3.schedule_days sd
        on conflict (class_id, weekday) do update set
            is_school_day = excluded.is_school_day,
            uniform       = excluded.uniform,
            picket_names  = excluded.picket_names,
            activity      = excluded.activity,
            notes         = excluded.notes;

        -- 1E. Jam Pelajaran (schedule_periods)
        insert into v4.schedule_periods (class_id, weekday, sort_order, time_start, time_end, kind, subject_id, custom_label)
        select sp.class_id,
               sp.weekday::smallint,
               sp.urutan,
               coalesce(sp.time_start, ''),
               coalesce(sp.time_end, ''),
               case sp.kind
                   when 'belajar' then 'lesson'
                   when 'istirahat' then 'break'
                   when 'kegiatan' then 'activity'
                   when 'pulang' then 'dismissal'
                   else 'lesson'
               end,
               sp.subject_id,
               coalesce(sp.label, '')
        from v3.schedule_periods sp
        on conflict (class_id, weekday, sort_order) do update set
            time_start   = excluded.time_start,
            time_end     = excluded.time_end,
            kind         = excluded.kind,
            subject_id   = excluded.subject_id,
            custom_label = excluded.custom_label;

        -- 1F. Pisahkan kartu v3 yang sudah sempat dibuat ke 3 tabel khusus (jika tabel tujuan masih kosong)
        if not exists (select 1 from v4.announcements limit 1) then
            insert into v4.announcements (class_id, category, title, summary, content_html, attachments, is_pinned, created_at, updated_at)
            select c.class_id,
                   'info',
                   coalesce(nullif(btrim(c.big_title), ''), nullif(btrim(c.title), ''), 'Pengumuman Kelas'),
                   coalesce(c.title, ''),
                   case
                       when btrim(coalesce(c.content, '')) = '' then ''
                       else '<p>' || replace(replace(replace(c.content, '&', '&amp;'), '<', '&lt;'), E'\n', '<br/>') || '</p>'
                   end,
                   coalesce(c.media, '[]'::jsonb),
                   coalesce(c.is_pinned, false),
                   c.created_at,
                   c.updated_at
            from v3.cards c
            where c.kind = 'pengumuman' or c.subject_id is null;
        end if;

        if not exists (select 1 from v4.materials limit 1) then
            insert into v4.materials (class_id, subject_id, chapter, title, content_html, attachments, is_pinned, display_order, created_at, updated_at)
            select c.class_id,
                   c.subject_id,
                   coalesce(c.title, ''),
                   coalesce(nullif(btrim(c.big_title), ''), nullif(btrim(c.title), ''), 'Materi Pembelajaran'),
                   case
                       when btrim(coalesce(c.content, '')) = '' then ''
                       else '<p>' || replace(replace(replace(c.content, '&', '&amp;'), '<', '&lt;'), E'\n', '<br/>') || '</p>'
                   end,
                   coalesce(c.media, '[]'::jsonb),
                   coalesce(c.is_pinned, false),
                   coalesce(c.urutan, 0),
                   c.created_at,
                   c.updated_at
            from v3.cards c
            where c.subject_id is not null
              and c.kind = 'materi'
              and coalesce(c.has_task, false) = false;
        end if;

        if not exists (select 1 from v4.assignments limit 1) then
            insert into v4.assignments (class_id, subject_id, task_type, title, content_html, submission_note, attachments, due_at, is_pinned, created_at, updated_at)
            select c.class_id,
                   c.subject_id,
                   'individual',
                   coalesce(nullif(btrim(c.big_title), ''), nullif(btrim(c.title), ''), 'Tugas Kelas'),
                   case
                       when btrim(coalesce(c.content, '')) = '' then ''
                       else '<p>' || replace(replace(replace(c.content, '&', '&amp;'), '<', '&lt;'), E'\n', '<br/>') || '</p>'
                   end,
                   coalesce(c.small, ''),
                   coalesce(c.media, '[]'::jsonb),
                   c.task_due,
                   coalesce(c.is_pinned, false),
                   c.created_at,
                   c.updated_at
            from v3.cards c
            where c.subject_id is not null
              and (c.kind = 'tugas' or coalesce(c.has_task, false) = true);
        end if;

    end if;

    -- 2. PASTIKAN MINIMAL ADA 1 KELAS DEFAULT BILA DATABASE BARU KOSONG
    if not exists (select 1 from v4.classes limit 1) then
        insert into v4.classes (id, slug, name, academic_year, is_active, display_order)
        values (2, 'xirpl2', 'XI - RPL 2', '2026/2027', true, 1);
    end if;
end;
$$;

-- Sinkronkan sequence identity setelah insert ID eksplisit
select setval(
    pg_get_serial_sequence('v4.classes', 'id'),
    greatest(coalesce((select max(id) from v4.classes), 0), 1),
    coalesce((select max(id) from v4.classes), 0) > 0
);

select setval(
    pg_get_serial_sequence('v4.users', 'id'),
    greatest(coalesce((select max(id) from v4.users), 0), 1),
    coalesce((select max(id) from v4.users), 0) > 0
);

select setval(
    pg_get_serial_sequence('v4.subjects', 'id'),
    greatest(coalesce((select max(id) from v4.subjects), 0), 1),
    coalesce((select max(id) from v4.subjects), 0) > 0
);

commit;
