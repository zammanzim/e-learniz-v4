import { supabase } from '@/lib/supabase';

export interface ClassAssignmentStats {
  studentIdSet: Set<number>;
  totalStudents: number;
  classDoneCounts: Record<number, number>;
}

/**
 * Menghitung jumlah siswa aktif yang telah menuntaskan setiap tugas pada daftar assignmentIds.
 * Menggunakan pagination per 1000 baris agar tetap akurat pada kelas besar / banyak tugas.
 */
export async function fetchClassAssignmentStats(
  classId: number,
  assignmentIds: number[],
): Promise<ClassAssignmentStats> {
  const { data: studentsData } = await supabase
    .from('users')
    .select('id')
    .eq('class_id', classId)
    .eq('role', 'student')
    .eq('is_active', true);

  const studentIdSet = new Set<number>(
    ((studentsData || []) as Array<{ id: number }>).map((s) => s.id),
  );
  const classDoneCounts: Record<number, number> = {};

  if (assignmentIds.length === 0 || studentIdSet.size === 0) {
    return { studentIdSet, totalStudents: studentIdSet.size, classDoneCounts };
  }

  const pageSize = 1000;
  let offset = 0;

  while (true) {
    const { data: batch } = await supabase
      .from('assignment_progress')
      .select('user_id, assignment_id')
      .in('assignment_id', assignmentIds)
      .eq('is_done', true)
      .range(offset, offset + pageSize - 1);

    const rows = (batch || []) as Array<{ user_id: number; assignment_id: number }>;
    for (const row of rows) {
      if (studentIdSet.has(row.user_id)) {
        classDoneCounts[row.assignment_id] = (classDoneCounts[row.assignment_id] || 0) + 1;
      }
    }

    if (rows.length < pageSize) break;
    offset += pageSize;
  }

  return {
    studentIdSet,
    totalStudents: studentIdSet.size,
    classDoneCounts,
  };
}
