-- Execute depois de educonnect_schema.sql no SQL Editor do Supabase.
-- Concede leitura somente dos dados do proprio aluno; gravacoes devem vir de processo escolar confiavel.

DO $$
BEGIN
    IF to_regclass('public.tenants') IS NULL
       OR to_regclass('public.users') IS NULL
       OR to_regclass('public.tenant_users') IS NULL
       OR to_regtype('public.user_role') IS NULL THEN
        RAISE EXCEPTION 'Execute educonnect_schema.sql antes desta migracao.';
    END IF;
END;
$$;

INSERT INTO public.users (id, nome_completo, email, telefone_pessoal)
SELECT
    auth_user.id,
    COALESCE(
        NULLIF(auth_user.raw_user_meta_data ->> 'nome_completo', ''),
        NULLIF(auth_user.raw_user_meta_data ->> 'full_name', ''),
        NULLIF(auth_user.raw_user_meta_data ->> 'name', ''),
        'Usuário EduConnect'
    ),
    NULLIF(auth_user.email, ''),
    NULLIF(auth_user.phone, '')
FROM auth.users AS auth_user
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.school_classes (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    nome VARCHAR(120) NOT NULL,
    ano_letivo SMALLINT NOT NULL,
    ativo BOOLEAN NOT NULL DEFAULT TRUE,
    criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (tenant_id, id),
    UNIQUE (tenant_id, nome, ano_letivo)
);

CREATE TABLE IF NOT EXISTS public.student_enrollments (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    student_user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    class_id UUID NOT NULL,
    ativo BOOLEAN NOT NULL DEFAULT TRUE,
    criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (tenant_id, student_user_id, class_id),
    FOREIGN KEY (tenant_id, class_id)
        REFERENCES public.school_classes(tenant_id, id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS public.class_subjects (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    class_id UUID NOT NULL,
    nome VARCHAR(120) NOT NULL,
    ativo BOOLEAN NOT NULL DEFAULT TRUE,
    criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (tenant_id, id),
    UNIQUE (tenant_id, class_id, nome),
    FOREIGN KEY (tenant_id, class_id)
        REFERENCES public.school_classes(tenant_id, id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS public.assignments (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    class_subject_id UUID NOT NULL,
    titulo VARCHAR(180) NOT NULL,
    descricao TEXT,
    prazo_em TIMESTAMPTZ,
    ativo BOOLEAN NOT NULL DEFAULT TRUE,
    criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (tenant_id, id),
    FOREIGN KEY (tenant_id, class_subject_id)
        REFERENCES public.class_subjects(tenant_id, id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS public.student_assignment_results (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    student_user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    assignment_id UUID NOT NULL,
    status VARCHAR(16) NOT NULL CHECK (status IN ('ENTREGUE', 'ATRASADA')),
    nota NUMERIC(7, 2) CHECK (nota IS NULL OR nota >= 0),
    entregue_em TIMESTAMPTZ,
    criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (tenant_id, student_user_id, assignment_id),
    FOREIGN KEY (tenant_id, assignment_id)
        REFERENCES public.assignments(tenant_id, id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS public.class_sessions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    class_subject_id UUID NOT NULL,
    inicio_em TIMESTAMPTZ NOT NULL,
    criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (tenant_id, id),
    FOREIGN KEY (tenant_id, class_subject_id)
        REFERENCES public.class_subjects(tenant_id, id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS public.student_attendance_records (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    session_id UUID NOT NULL,
    student_user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    status VARCHAR(16) NOT NULL CHECK (status IN ('PRESENTE', 'FALTA', 'JUSTIFICADA')),
    criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (tenant_id, session_id, student_user_id),
    FOREIGN KEY (tenant_id, session_id)
        REFERENCES public.class_sessions(tenant_id, id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS student_enrollments_user_active_idx
    ON public.student_enrollments(student_user_id, ativo);
CREATE INDEX IF NOT EXISTS class_subjects_class_active_idx
    ON public.class_subjects(class_id, ativo);
CREATE INDEX IF NOT EXISTS assignments_subject_due_idx
    ON public.assignments(class_subject_id, prazo_em) WHERE ativo = TRUE;
CREATE INDEX IF NOT EXISTS student_assignment_results_user_idx
    ON public.student_assignment_results(student_user_id, assignment_id);
CREATE INDEX IF NOT EXISTS class_sessions_subject_start_idx
    ON public.class_sessions(class_subject_id, inicio_em);
CREATE INDEX IF NOT EXISTS student_attendance_user_idx
    ON public.student_attendance_records(student_user_id, session_id);

ALTER TABLE public.school_classes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_enrollments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.class_subjects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_assignment_results ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.class_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_attendance_records ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS student_enrollments_read_own ON public.student_enrollments;
CREATE POLICY student_enrollments_read_own
    ON public.student_enrollments FOR SELECT TO authenticated
    USING (
        student_user_id = (SELECT auth.uid())
        AND ativo = TRUE
        AND EXISTS (
            SELECT 1
            FROM public.tenant_users AS membership
            WHERE membership.tenant_id = student_enrollments.tenant_id
              AND membership.user_id = (SELECT auth.uid())
              AND membership.ativo = TRUE
              AND membership.role = 'ALUNO'::public.user_role
        )
    );

DROP POLICY IF EXISTS school_classes_read_enrolled ON public.school_classes;
CREATE POLICY school_classes_read_enrolled
    ON public.school_classes FOR SELECT TO authenticated
    USING (
        EXISTS (
            SELECT 1
            FROM public.student_enrollments AS enrollment
            WHERE enrollment.tenant_id = school_classes.tenant_id
              AND enrollment.class_id = school_classes.id
              AND enrollment.student_user_id = (SELECT auth.uid())
              AND enrollment.ativo = TRUE
        )
    );

DROP POLICY IF EXISTS class_subjects_read_enrolled ON public.class_subjects;
CREATE POLICY class_subjects_read_enrolled
    ON public.class_subjects FOR SELECT TO authenticated
    USING (
        EXISTS (
            SELECT 1
            FROM public.student_enrollments AS enrollment
            WHERE enrollment.tenant_id = class_subjects.tenant_id
              AND enrollment.class_id = class_subjects.class_id
              AND enrollment.student_user_id = (SELECT auth.uid())
              AND enrollment.ativo = TRUE
        )
    );

DROP POLICY IF EXISTS assignments_read_enrolled ON public.assignments;
CREATE POLICY assignments_read_enrolled
    ON public.assignments FOR SELECT TO authenticated
    USING (
        EXISTS (
            SELECT 1
            FROM public.class_subjects AS class_subject
            JOIN public.student_enrollments AS enrollment
              ON enrollment.tenant_id = class_subject.tenant_id
             AND enrollment.class_id = class_subject.class_id
            WHERE class_subject.tenant_id = assignments.tenant_id
              AND class_subject.id = assignments.class_subject_id
              AND enrollment.student_user_id = (SELECT auth.uid())
              AND enrollment.ativo = TRUE
        )
    );

DROP POLICY IF EXISTS student_assignment_results_read_own ON public.student_assignment_results;
CREATE POLICY student_assignment_results_read_own
    ON public.student_assignment_results FOR SELECT TO authenticated
    USING (
        student_user_id = (SELECT auth.uid())
        AND EXISTS (
            SELECT 1
            FROM public.tenant_users AS membership
            WHERE membership.tenant_id = student_assignment_results.tenant_id
              AND membership.user_id = (SELECT auth.uid())
              AND membership.ativo = TRUE
              AND membership.role = 'ALUNO'::public.user_role
        )
        AND EXISTS (
            SELECT 1
            FROM public.assignments AS assignment
            JOIN public.class_subjects AS class_subject
              ON class_subject.tenant_id = assignment.tenant_id
             AND class_subject.id = assignment.class_subject_id
            JOIN public.student_enrollments AS enrollment
              ON enrollment.tenant_id = class_subject.tenant_id
             AND enrollment.class_id = class_subject.class_id
            WHERE assignment.tenant_id = student_assignment_results.tenant_id
              AND assignment.id = student_assignment_results.assignment_id
              AND enrollment.student_user_id = (SELECT auth.uid())
              AND enrollment.ativo = TRUE
        )
    );

DROP POLICY IF EXISTS class_sessions_read_enrolled ON public.class_sessions;
CREATE POLICY class_sessions_read_enrolled
    ON public.class_sessions FOR SELECT TO authenticated
    USING (
        EXISTS (
            SELECT 1
            FROM public.class_subjects AS class_subject
            JOIN public.student_enrollments AS enrollment
              ON enrollment.tenant_id = class_subject.tenant_id
             AND enrollment.class_id = class_subject.class_id
            WHERE class_subject.tenant_id = class_sessions.tenant_id
              AND class_subject.id = class_sessions.class_subject_id
              AND enrollment.student_user_id = (SELECT auth.uid())
              AND enrollment.ativo = TRUE
        )
    );

DROP POLICY IF EXISTS student_attendance_records_read_own ON public.student_attendance_records;
CREATE POLICY student_attendance_records_read_own
    ON public.student_attendance_records FOR SELECT TO authenticated
    USING (
        student_user_id = (SELECT auth.uid())
        AND EXISTS (
            SELECT 1
            FROM public.tenant_users AS membership
            WHERE membership.tenant_id = student_attendance_records.tenant_id
              AND membership.user_id = (SELECT auth.uid())
              AND membership.ativo = TRUE
              AND membership.role = 'ALUNO'::public.user_role
        )
        AND EXISTS (
            SELECT 1
            FROM public.class_sessions AS class_session
            JOIN public.class_subjects AS class_subject
              ON class_subject.tenant_id = class_session.tenant_id
             AND class_subject.id = class_session.class_subject_id
            JOIN public.student_enrollments AS enrollment
              ON enrollment.tenant_id = class_subject.tenant_id
             AND enrollment.class_id = class_subject.class_id
            WHERE class_session.tenant_id = student_attendance_records.tenant_id
              AND class_session.id = student_attendance_records.session_id
              AND enrollment.student_user_id = (SELECT auth.uid())
              AND enrollment.ativo = TRUE
        )
    );

REVOKE ALL PRIVILEGES ON TABLE
    public.school_classes,
    public.student_enrollments,
    public.class_subjects,
    public.assignments,
    public.student_assignment_results,
    public.class_sessions,
    public.student_attendance_records
FROM PUBLIC, anon, authenticated;

GRANT SELECT ON TABLE
    public.school_classes,
    public.student_enrollments,
    public.class_subjects,
    public.assignments,
    public.student_assignment_results,
    public.class_sessions,
    public.student_attendance_records
TO authenticated;
