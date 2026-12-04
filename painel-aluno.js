const config = window.EDUCONNECT_SUPABASE_CONFIG || {};
const accessGate = document.getElementById('accessGate');
const accessMessage = document.getElementById('accessMessage');
const studentDashboard = document.getElementById('studentDashboard');
const logoutButton = document.getElementById('logoutButton');
let client = null;

function showAccessMessage(message, isError) {
  accessMessage.textContent = message;
  accessMessage.classList.toggle('error', Boolean(isError));
}

if (!config.url || !config.anonKey) {
  showAccessMessage('O acesso está indisponível: configure o Supabase em supabase-config.js.', true);
} else if (!window.supabase) {
  showAccessMessage('O serviço de autenticação não carregou. Verifique a internet e recarregue.', true);
} else {
  try {
    const projectUrl = new URL(config.url);
    if (projectUrl.protocol !== 'https:' || projectUrl.username || projectUrl.password || projectUrl.pathname !== '/' || projectUrl.search || projectUrl.hash) {
      throw new Error('URL HTTPS inválida.');
    }
    client = window.supabase.createClient(projectUrl.origin, config.anonKey.trim());
  } catch {
    showAccessMessage('Configuração inválida em supabase-config.js.', true);
  }
}

async function readRows(query, label) {
  const { data, error } = await query;
  if (error) {
    const queryError = new Error('Não foi possível carregar ' + label + ': ' + error.message);
    queryError.code = error.code;
    throw queryError;
  }
  if (!Array.isArray(data)) throw new Error('Resposta inválida ao carregar ' + label + '.');
  return data;
}

function showEmptyMessage(container, message) {
  const emptyMessage = document.createElement('p');
  emptyMessage.className = 'empty-state';
  emptyMessage.textContent = message;
  container.replaceChildren(emptyMessage);
}

function renderSubjects(subjects) {
  const container = document.getElementById('subjectsContent');
  const names = [...new Set(subjects.map(subject => subject.nome))];
  if (!names.length) {
    container.className = 'empty-state';
    container.textContent = 'Sua turma ainda não tem matérias publicadas.';
    return;
  }

  const list = document.createElement('ul');
  list.className = 'subject-list';
  for (const name of names) {
    const item = document.createElement('li');
    item.textContent = name;
    list.append(item);
  }
  container.className = '';
  container.replaceChildren(list);
}

function renderActivities(assignments, results) {
  const container = document.getElementById('activityList');
  if (!assignments.length) {
    showEmptyMessage(container, 'Sua escola ainda não publicou atividades para suas turmas.');
    return;
  }

  const resultByAssignment = new Map(results.map(result => [result.assignment_id, result]));
  const now = Date.now();
  const rows = assignments.map(assignment => {
    const row = document.createElement('div');
    row.className = 'activity';

    const name = document.createElement('span');
    name.className = 'activity-name';
    name.textContent = assignment.titulo;

    const badge = document.createElement('em');
    const result = resultByAssignment.get(assignment.id);
    if (result && result.status === 'ATRASADA') {
      badge.className = 'activity-status late';
      badge.textContent = 'Atrasada';
    } else if (result) {
      badge.className = 'activity-status delivered';
      badge.textContent = 'Entregue';
    } else if (assignment.prazo_em && new Date(assignment.prazo_em).getTime() > now) {
      badge.className = 'activity-status soon';
      badge.textContent = 'Em breve';
    } else {
      badge.className = 'activity-status';
      badge.textContent = 'Entregar';
    }

    row.append(name, badge);
    return row;
  });
  container.replaceChildren(...rows);
}

function renderMetrics(assignments, results, attendance) {
  const countedAttendance = attendance.filter(record => record.status === 'PRESENTE' || record.status === 'FALTA');
  const presentCount = countedAttendance.filter(record => record.status === 'PRESENTE').length;
  document.getElementById('attendanceValue').textContent = countedAttendance.length
    ? Math.round((presentCount / countedAttendance.length) * 100) + '%'
    : '—';

  const grades = results
    .map(result => result.nota === null ? NaN : Number(result.nota))
    .filter(Number.isFinite);
  const average = grades.length
    ? new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 2 })
      .format(grades.reduce((total, grade) => total + grade, 0) / grades.length)
    : '—';
  document.getElementById('averageValue').textContent = average;
  document.getElementById('gradeSummary').textContent = average;
  document.getElementById('activityCount').textContent = String(assignments.length);

  const submittedCount = results.filter(result => result.status === 'ENTREGUE' || result.status === 'ATRASADA').length;
  const progress = assignments.length ? Math.round((submittedCount / assignments.length) * 100) : null;
  document.getElementById('progressValue').textContent = progress === null ? '—' : progress + '%';
  document.getElementById('progressFill').style.width = (progress || 0) + '%';
  document.getElementById('progressTrack').setAttribute('aria-valuenow', String(progress || 0));
}

async function loadAcademicData(userId) {
  const enrollments = await readRows(
    client.from('student_enrollments')
      .select('class_id')
      .eq('student_user_id', userId)
      .eq('ativo', true),
    'suas turmas'
  );
  const classIds = [...new Set(enrollments.map(enrollment => enrollment.class_id))];
  let subjects = [];
  if (classIds.length) {
    subjects = await readRows(
      client.from('class_subjects')
        .select('id,nome,class_id')
        .in('class_id', classIds)
        .eq('ativo', true)
        .order('nome'),
      'suas matérias'
    );
  }

  const subjectIds = [...new Set(subjects.map(subject => subject.id))];
  let assignments = [];
  let sessions = [];
  if (subjectIds.length) {
    assignments = await readRows(
      client.from('assignments')
        .select('id,titulo,prazo_em,class_subject_id')
        .in('class_subject_id', subjectIds)
        .eq('ativo', true)
        .order('prazo_em', { ascending: true }),
      'suas atividades'
    );
    sessions = await readRows(
      client.from('class_sessions')
        .select('id')
        .in('class_subject_id', subjectIds),
      'suas aulas'
    );
  }

  const assignmentIds = assignments.map(assignment => assignment.id);
  const sessionIds = sessions.map(session => session.id);
  const results = assignmentIds.length
    ? await readRows(
      client.from('student_assignment_results')
        .select('assignment_id,status,nota')
        .eq('student_user_id', userId)
        .in('assignment_id', assignmentIds),
      'suas entregas e notas'
    )
    : [];
  const attendance = sessionIds.length
    ? await readRows(
      client.from('student_attendance_records')
        .select('status')
        .eq('student_user_id', userId)
        .in('session_id', sessionIds),
      'sua frequência'
    )
    : [];

  renderSubjects(subjects);
  renderActivities(assignments, results);
  renderMetrics(assignments, results, attendance);
}

async function initializeStudentDashboard() {
  const { data: sessionData, error: sessionError } = await client.auth.getSession();
  if (sessionError) throw sessionError;
  if (!sessionData.session) {
    window.location.replace('./entrar.html');
    return;
  }

  const { data: memberships, error: membershipError } = await client.from('tenant_users')
    .select('role')
    .eq('user_id', sessionData.session.user.id)
    .eq('ativo', true);
  if (membershipError) throw membershipError;
  if (!Array.isArray(memberships)) throw new Error('Resposta inválida ao verificar seu perfil.');
  if (!memberships.some(membership => membership.role === 'ALUNO')) {
    showAccessMessage('Este painel está disponível apenas para contas com vínculo ativo de aluno. Confirme seu perfil com a escola.', true);
    return;
  }

  const metadata = sessionData.session.user.user_metadata || {};
  const displayName = metadata.full_name || metadata.name;
  if (typeof displayName === 'string' && displayName.trim()) {
    document.getElementById('studentName').textContent = displayName.trim().split(/\s+/)[0];
  }
  await loadAcademicData(sessionData.session.user.id);
  accessGate.hidden = true;
  studentDashboard.hidden = false;
  logoutButton.disabled = false;
}

logoutButton.addEventListener('click', async () => {
  if (!client) return;
  logoutButton.disabled = true;
  try {
    const { error } = await client.auth.signOut();
    if (error) throw error;
    window.location.replace('./entrar.html');
  } catch (error) {
    showAccessMessage('Não foi possível encerrar a sessão: ' + (error.message || 'erro de conexão.'), true);
    accessGate.hidden = false;
    studentDashboard.hidden = true;
    logoutButton.disabled = false;
  }
});

if (client) {
  initializeStudentDashboard().catch(error => {
    const detail = error.message || 'erro de conexão.';
    const missingTables = error.code === 'PGRST205' || /could not find the table|does not exist/i.test(detail);
    showAccessMessage(missingTables
      ? 'As tabelas escolares ainda não foram configuradas. Execute educonnect_schema.sql e depois educonnect_student_dashboard_migration.sql no SQL Editor do Supabase.'
      : 'Não foi possível carregar o painel: ' + detail, true);
  });
}
